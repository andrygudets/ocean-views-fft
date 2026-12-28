/* Spectrum on the CPU: wave height, Jacobian spread, inverse normal distribution function. */
function omegaJS(k, h){ return Math.sqrt(G * k * Math.tanh(Math.min(k * h, 20))); }
function dwdkJS(k, h){
  const kh = k * h, t = Math.tanh(Math.min(kh, 20));
  return G * (t + Math.min(kh, 1e4) * (1 - t * t)) / (2 * Math.max(omegaJS(k, h), 1e-6));
}
function peakOmega(U, F){ return Math.max(22 * Math.cbrt(G * G / (U * F)), 0.877 * G / U); }
/* Depth the floor is drawn at and the waves are computed for, m: the depth of the sea, lowered at high waves so that troughs do
   not reach the sand (margin 9 m). One depth for both: with the waves computed for the 8 m of the Caribbean and Hs 16 m
   they were too short and steep, and the surface folded over itself. */
function floorDepthAt(U, F, swell, depth){ return Math.max(depth, 1.3 * Math.hypot(hsAt(U, F), swell) + 9); }
/* The highest place the ground of a floor with a map of heights may have, m from the mean level of the water: its banks stand above that depth, and the troughs must not lay them bare either (margin 2 m) */
function floorTopAt(U, F, swell){ return -(1.3 * Math.hypot(hsAt(U, F), swell) + 2); }
/* Hs from the integral of the JONSWAP spectrum over frequency, m: it does not depend on the depth (within 1 % of the grid at a
   fetch of 100 km, 6 % lower at 800 km and 100 m/s). */
function hsAt(U, F){
  const wp = peakOmega(U, F), alpha = 0.076 * Math.pow(U * U / (F * G), 0.22);
  let m0 = 0;
  for (let w = 0.4 * wp; w < 12 * wp; w *= 1.02){
    const sg = w <= wp ? 0.07 : 0.09;
    m0 += alpha * G * G / Math.pow(w, 5) * Math.exp(-1.25 * Math.pow(wp / w, 4))
        * Math.pow(3.3, Math.exp(-(w - wp) * (w - wp) / (2 * sg * sg * wp * wp))) * w * 0.02;
  }
  return 4 * Math.sqrt(m0);
}
function spectrumJS(kx, kz, U, F, wang, kmin, kmax, h){
  const k = Math.hypot(kx, kz);
  if (k < Math.max(kmin, 1e-6) || k >= kmax) return 0;
  const w = omegaJS(k, h), wp = peakOmega(U, F);
  const alpha = 0.076 * Math.pow(U * U / (F * G), 0.22);
  let S = alpha * G * G / Math.pow(w, 5) * Math.exp(-1.25 * Math.pow(wp / w, 4));
  const sg = w <= wp ? 0.07 : 0.09;
  S *= Math.pow(3.3, Math.exp(-(w - wp) * (w - wp) / (2 * sg * sg * wp * wp)));
  const c = Math.cos(Math.atan2(kz, kx) - wang);
  /* the same angular distribution as in simulation/init.frag: 90 % cos² and 10 % exactly within the half-plane ±90°
     from the wind (0,1/π); there is no energy against the wind */
  const D = c > 0 ? 0.1 / Math.PI + 0.9 * (2 / Math.PI) * c * c : 0;
  return S * D * dwdkJS(k, h) / k;
}
/* Swell: long waves from distant storms, independent of the local wind. A narrow spectrum around the peak period: a Gaussian over the frequency
   (10 % of the peak) times a bell over the direction (~14°). sw — { a, w, dx, dz }: gain, peak frequency, direction of travel; the same
   formula is in simulation/init.frag */
const SWELL_DW = 0.1, SWELL_DIR = 16.8;   /* 16.8 = 1/(14° in rad)² */
function swellJS(kx, kz, sw, kmin, kmax, h){
  const k = Math.hypot(kx, kz);
  if (sw.a <= 0 || k < Math.max(kmin, 1e-6) || k >= kmax) return 0;
  const x = (omegaJS(k, h) - sw.w) / (SWELL_DW * sw.w), c = (kx * sw.dx + kz * sw.dz) / k;
  return sw.a * Math.exp(-0.5 * x * x + (c - 1) * SWELL_DIR) * dwdkJS(k, h) / k;
}
/* Swell of height H, m (significant), peak period T, s, direction of travel dir, rad. Only a few waves of the 1 km tile fall into the narrow
   spectrum, so the gain comes from the sum over the grid and not from an integral: the height is exactly the one on the slider */
function swellOf(H, T, dir, h){
  const sw = { a: H > 0 ? 1 : 0, w: 2 * Math.PI / T, dx: Math.cos(dir), dz: Math.sin(dir) };
  if (H <= 0) return sw;
  const c = cascades[0], dk = 2 * Math.PI / c.L, n = Math.min(Math.ceil(c.kmax / dk), N / 2 - 1);
  let s = 0;
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) s += swellJS(i * dk, j * dk, sw, c.kmin, c.kmax, h);
  sw.a = H * H / 16 / (s * dk * dk);
  return sw;
}
/* Slope variance of FFT waves that a pixel of size fp does not show (averaged by mip levels):
   waves with k > π/fp. Table over fp = LOST_FP0·2^m, m = 0..LOST_N−1; sun glint roughness (watersurface.glsl). */
const LOST_N = 16, LOST_FP0 = 0.05;
const lostVarTab = new Float32Array(LOST_N);
let slopeVarFFT = 0;   /* total slope variance of all cascades */
/* Slope variance of the same spectrum in the ripple band (watersurface.glsl, rippleG: lengths 40 cm … 1.5 cm, k from 2π/0.4
   to 2π/0.0149 rad/m; the FFT waves end at ~0.8 m, the bands do not overlap). The lower bound of the ripple share: when
   the FFT waves alone exceed the Cox–Munk total (floor on, strongest wind: 0.13 against 0.075), the remainder was zero and
   the ripples vanished with their slider. JONSWAP in its gravity form (no capillary correction): ∫ k²·S(ω)·dω/dk dk,
   the directional spreading integrates to 1. */
let slopeVarRip = 0;
function rippleBandVar(U, F, depth){
  const k1 = 2 * Math.PI / 0.4, k2 = 2 * Math.PI / 0.0149, n = 64, q = Math.pow(k2 / k1, 1 / n);
  const wp = peakOmega(U, F), alpha = 0.076 * Math.pow(U * U / (F * G), 0.22);
  let v = 0;
  for (let i = 0; i < n; i++){
    const k = k1 * Math.pow(q, i + 0.5), dk = k1 * Math.pow(q, i) * (q - 1);
    const w = omegaJS(k, depth), sg = w <= wp ? 0.07 : 0.09;
    const S = alpha * G * G / Math.pow(w, 5) * Math.exp(-1.25 * Math.pow(wp / w, 4))
            * Math.pow(3.3, Math.exp(-(w - wp) * (w - wp) / (2 * sg * sg * wp * wp)));
    v += k * k * S * dwdkJS(k, depth) * dk;
  }
  return v;
}
/* Height variance and Σk²S for each cascade (depends on the spectrum only) */
function spectrumStats(U, F, wang, depth, sw){
  const hist = new Float64Array(LOST_N + 1);
  slopeVarFFT = 0;
  for (const c of cascades){
    const dk = 2 * Math.PI / c.L, [ta, tb] = c.tile, u = 2 * Math.PI / L1;
    let s0 = 0, s2 = 0, s2l = 0;
    for (let j = 0; j < N; j++){
      if (j === N / 2) continue;
      const mj = j < N / 2 ? j : j - N;
      for (let i = 0; i < N; i++){
        if (i === N / 2) continue;
        const mi = i < N / 2 ? i : i - N;
        const kx = (ta * mi - tb * mj) * u, kz = (tb * mi + ta * mj) * u;   /* world wave vector (common/spectrum.glsl, kvecT) */
        const S = spectrumJS(kx, kz, U, F, wang, c.kmin, c.kmax, depth) + (c === cascades[0] ? swellJS(kx, kz, sw, c.kmin, c.kmax, depth) : 0);
        if (S > 0){
          s0 += S; s2 += (kx * kx + kz * kz) * S;
          /* the wave is lost when fp_m > π/k: the first such m goes into the histogram bucket */
          const k2 = kx * kx + kz * kz;
          const b = Math.max(0, Math.floor(Math.log2(Math.PI / (Math.sqrt(k2) * LOST_FP0))) + 1);
          if (b <= LOST_N) hist[Math.min(b, LOST_N)] += k2 * S * dk * dk;
          /* the same for the smoothed field: a box filter of width wLow along the tile axes */
          if (c.wLow === Infinity) continue;
          const ax = 0.5 * mi * dk * c.wLow, az = 0.5 * mj * dk * c.wLow;
          const fx = ax === 0 ? 1 : Math.sin(ax) / ax, fz = az === 0 ? 1 : Math.sin(az) / az;
          s2l += (kx * kx + kz * kz) * S * fx * fx * fz * fz;
        }
      }
    }
    c.var = s0 * dk * dk;
    c.k2sum = Math.sqrt(s2) * dk;
    c.k2low = Math.sqrt(s2l) * dk;
    slopeVarFFT += s2 * dk * dk;
  }
  let acc = 0;
  for (let m = 0; m < LOST_N; m++){ acc += hist[m]; lostVarTab[m] = acc; }
  slopeVarRip = rippleBandVar(U, F, depth);
}
/* Inverse normal distribution function (Acklam) */
function invNorm(p){
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
  const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
  const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
  const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
  const pl = 0.02425;
  if (p < pl){ const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  if (p > 1 - pl){ const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  const q = p - 0.5, r = q * q;
  return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q / (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1);
}
