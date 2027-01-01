/* Spectrum on the CPU: wave height, Jacobian spread, inverse normal distribution function. */
function omegaJS(k, h){ return Math.sqrt(G * k * Math.tanh(Math.min(k * h, 20))); }
function dwdkJS(k, h){
  const kh = k * h, t = Math.tanh(Math.min(kh, 20));
  return G * (t + Math.min(kh, 1e4) * (1 - t * t)) / (2 * Math.max(omegaJS(k, h), 1e-6));
}
function peakOmega(U, F){ return Math.max(22 * Math.cbrt(G * G / (U * F)), 0.877 * G / U); }
/* Shape of the ripples (webgl/scene/ripples.js), set by photographs of the sea from a platform. The water is shifted toward the crests, so they are sharp and stand in peaks where waves from a wide fan meet: how many
   times more than in a small wave. rms — slope of the tile l: the shift is held at a compression of 0.32 rms, or the water folds over itself, and the crests jump from texel to texel (research/models/ripple_grid.py). In calm air none */
function rippleSharp(U, rms, l){ return 1 + Math.max(Math.min(l < 2 ? 5 : 3, 0.32 / Math.max(rms, 1e-3)) - 1, 0) * Math.min(Math.max((U - 1.5) / 2, 0), 1); }
/* How much a crest one spread high adds to the finer ripples (ln): nothing below 2 m/s, most at 12, from 16 m/s on less */
function rippleRide(U){ return 0.16 * Math.min(Math.max((U - 2) / 7, 0), 1.4) * Math.min(Math.max(1 - (U - 16) / 14, 0.43), 1); }
/* The waves between 3.2 and 2 m pass from the FFT of the sea to that of the ripples (webgl/scene/ripples.js), for the light only: share of the variance that the ripples have; the same in simulation/fft_first.frag */
function shortShare(k){ const t = Math.min(Math.max((k - 1.9635) / 1.1781, 0), 1); return t * t * (3 - 2 * t); }
/* Slope variance of the wind waves per unit of ln k in the tail of the spectrum: the level, and the peak frequency that cuts it */
function tailOf(U, F){ return [0.038 * Math.pow(U * U / (F * G), 0.22), peakOmega(U, F)]; }
/* What a sea kh deep, in wave numbers, leaves of the energy of a wind wave: 1 over deep water, less where the wave feels the ground (the spectrum TMA, Bouws et al. 1985, by Kitaigorodskii). Copies: simulation/init.frag, simulation/init.wgsl */
function shallowKeep(kh){ const x = Math.min(kh, 20), t = Math.tanh(x); return t * t / (1 + 2 * x / Math.sinh(2 * x)); }
/* Hs from the integral of the spectrum over frequency, m, in a sea h metres deep (within 1 % of the grid at a fetch of 100 km, 6 % lower at 800 km and 100 m/s over deep water) */
function hsAt(U, F, h){
  const wp = peakOmega(U, F), alpha = 0.076 * Math.pow(U * U / (F * G), 0.22);
  let m0 = 0;
  for (let w = 0.4 * wp; w < 12 * wp; w *= 1.02){
    const sg = w <= wp ? 0.07 : 0.09;
    m0 += alpha * G * G / Math.pow(w, 5) * Math.exp(-1.25 * Math.pow(wp / w, 4))
        * Math.pow(3.3, Math.exp(-(w - wp) * (w - wp) / (2 * sg * sg * wp * wp))) * w * 0.02 * shallowKeep(w * w * h / G / Math.sqrt(Math.tanh(w * w * h / G)));   /* kh by Eckart, within 5 % */
  }
  return 4 * Math.sqrt(m0);
}
/* How high waves get in a shallow sea, in shares of its depth: [those of the wind, together with the swell]. SHALLOW — with something that grows up from the floor, as corals: no trough may bare it; BARE — over the ground alone, as high as waves get there at all before they break. Higher ones lose at the ground what the wind gives them, and break. By Young and Verhagen 1996 a lake 10 m deep has 0.25 at 25 m/s and 0.35 at 40 */
const SHALLOW = [0.28, 0.3], BARE = [0.47, 0.5];
/* The fetch, m, from which on the waves of the wind U do not grow any more in a sea h metres deep, where they get no higher than most, m; F where they still do. The last answer is kept: it is asked for in every frame */
const fetchLast = { key: '', F: 0 };
function fetchOn(U, F, h, most){
  const key = [U, F, h, most].join();
  if (key !== fetchLast.key){
    let lo = Math.min(1e4, F), hi = F;
    if (hsAt(U, hi, h) > most){ for (let i = 0; i < 12; i++){ const m = Math.sqrt(lo * hi); if (hsAt(U, m, h) > most) hi = m; else lo = m; } hi = lo; }
    Object.assign(fetchLast, { key, F: hi });
  }
  return fetchLast.F;
}
function spectrumJS(kx, kz, U, F, wang, kmin, kmax, h){
  const k = Math.hypot(kx, kz);
  if (k < Math.max(kmin, 1e-6) || k >= kmax) return 0;
  const w = omegaJS(k, h), wp = peakOmega(U, F);
  const alpha = 0.076 * Math.pow(U * U / (F * G), 0.22);
  let S = alpha * G * G / Math.pow(w, 5) * Math.exp(-1.25 * Math.pow(wp / w, 4));
  const sg = w <= wp ? 0.07 : 0.09;
  S *= Math.pow(3.3, Math.exp(-(w - wp) * (w - wp) / (2 * sg * sg * wp * wp))) * shallowKeep(k * h);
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
/* How far the water goes under a wave of the wave number k, 1/m, in a sea h metres deep, as a share of the height of the wave: across — cosh(k(h − d))/sinh(kh), up and down — sinh(k(h − d))/sinh(kh), linear waves. Its speed
   falls with the depth d in the same way. Long waves reach the floor, short ones die out at the surface. Its copies are SWAY_MAIN (src/objects/corals/build.js), for the soft corals, and orbitAt (webgl/shaders/scene/snow.vert), for the particles: change them together */
function orbitShare(k, d, h){
  const a = Math.exp(-k * d), b = Math.exp(-k * Math.max(2 * h - d, h)), c = 1 - Math.exp(-2 * k * h);
  return [(a + b) / c, (a - b) / c];
}
const ORBIT_D = 6;   /* m: here the one wave that stands for a cascade (orbit) moves the water exactly as far as all its waves together, in the rms */
/* Height variance and Σk²S for each cascade (depends on the spectrum only); orbit — one wave in place of all of the cascade for the water under the surface: { k — by which its motion falls with the depth, x, z — its mean wave vector there, 1/m,
   w — its frequency, 1/s } */
function spectrumStats(U, F, wang, depth, sw){
  const hist = new Float64Array(LOST_N + 1);
  let sLight = 0;
  for (const c of cascades){
    const dk = 2 * Math.PI / c.L, [ta, tb] = c.tile, u = 2 * Math.PI / L1;
    const dO = Math.min(ORBIT_D, 0.6 * depth);
    let s0 = 0, s2 = 0, s2l = 0, sO = 0, ox = 0, oz = 0;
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
          if (c !== cascades[2]){ const e = S * orbitShare(Math.hypot(kx, kz), dO, depth)[0] ** 2; sO += e; ox += e * kx; oz += e * kz; }
          /* the wave is lost when fp_m > π/k: the first such m goes into the histogram bucket */
          const k2 = kx * kx + kz * kz, lt = c === cascades[2] ? 1 - shortShare(Math.sqrt(k2)) : 1;
          sLight += k2 * S * lt * dk * dk;
          const b = Math.max(0, Math.floor(Math.log2(Math.PI / (Math.sqrt(k2) * LOST_FP0))) + 1);
          if (b <= LOST_N) hist[Math.min(b, LOST_N)] += k2 * S * lt * dk * dk;
          /* the same for the smoothed field: a box filter of width wLow along the tile axes */
          if (c.wLow === Infinity) continue;
          const ax = 0.5 * mi * dk * c.wLow, az = 0.5 * mj * dk * c.wLow;
          const fx = ax === 0 ? 1 : Math.sin(ax) / ax, fz = az === 0 ? 1 : Math.sin(az) / az;
          s2l += (kx * kx + kz * kz) * S * fx * fx * fz * fz;
        }
      }
    }
    c.var = s0 * dk * dk;
    let lo = 1e-3, hi = 10;
    if (sO > 0) for (let i = 0; i < 40; i++){ const m = Math.sqrt(lo * hi); if (orbitShare(m, dO, depth)[0] ** 2 * s0 > sO) lo = m; else hi = m; }
    c.orbit = sO > 0 ? { k: lo, x: ox / sO, z: oz / sO, w: omegaJS(Math.hypot(ox, oz) / sO, depth) } : { k: 1, x: 0, z: 0, w: 1 };
    c.k2sum = Math.sqrt(s2) * dk;
    c.k2low = Math.sqrt(s2l) * dk;
  }
  slopeVarFFT = sLight;
  let acc = 0;
  for (let m = 0; m < LOST_N; m++){ acc += hist[m]; lostVarTab[m] = acc; }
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
