const RIP_SIDE = 256, RIP_TILE = [60.0, 14.0, 1.9], RIP_TILT = [0.30, -0.49, 0.75], RIP_CUT = [3.2, 0.62, 0.14, 0.019];   /* sides, m; angles to the wind; lengths where the bands begin and end, m */
/* Slope variance per unit of ln k, 10⁻³, at the lengths 0.8 m / 1.6^j and the wind RIP_U, m/s: the spectrum of short waves of Bringer, Chapron, Mouche and Guérin 2014, for 5–15 m/s. In light wind a ripple grows only
   when the wind gives it more than viscosity takes (Plant 1982), the shorter it is the later: those of 1 cm from 3.5 m/s on, of 2 cm from 2.8, of 5 cm from 2. How much there is in all below 5 m/s — by the photographs of
   Yurovskaya et al. 2013 and the sun glitter of Cox and Munk 1954; below 1 m/s none */
const RIP_U = [1, 1.5, 2, 3, 4, 5, 7, 10, 14, 16], RIP_V = [
  [0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01],
  [0.79, 0.61, 0.42, 0.25, 0.11, 0.04, 0.01, 0, 0, 0],
  [2.11, 1.87, 1.56, 1.22, 0.86, 0.58, 0.33, 0.1, 0.01, 0],
  [2.99, 2.79, 2.53, 2.23, 1.88, 1.69, 1.52, 1.22, 0.53, 0.01],
  [4.09, 3.89, 3.6, 3.26, 2.87, 2.74, 2.7, 2.58, 1.69, 0.08],
  [4.82, 4.6, 4.3, 3.93, 3.51, 3.42, 3.48, 3.52, 2.61, 0.16],
  [4.49, 4.21, 3.82, 4.07, 4.6, 5.05, 5.39, 5.6, 4.19, 0.25],
  [3.47, 3.15, 3.09, 4.54, 6.21, 7.89, 9.33, 10.26, 7.59, 0.36],
  [2.13, 2.06, 3.71, 6.09, 9.1, 12.39, 15.37, 17.37, 13.2, 0.76],
  [1.86, 2.27, 4.08, 6.68, 9.97, 13.57, 16.82, 18.99, 14.12, 0.66]];
/* What of it is shown as waves. Counted on photographs, from a platform at 7.5–13 m/s and from a ship at 1–12 m/s: up to 8 m/s the ripples of the spectrum come out 1.35 times too strong on the picture, from 11 m/s on they
   are right. The rest stays in the roughness of the water, so the slopes in all keep to Cox and Munk */
const ripSeen = U => { const t = Math.min(Math.max((U - 8) / 3, 0), 1); return 0.55 + 0.45 * t * t * (3 - 2 * t); };
function ripLevels(U){
  let i = 0;
  while (i < RIP_U.length - 2 && U > RIP_U[i + 1]) i++;
  const f = Math.min(Math.max((U - RIP_U[i]) / (RIP_U[i + 1] - RIP_U[i]), 0), 1);
  return RIP_V[i].map((v, j) => 1e-3 * (v + (RIP_V[i + 1][j] - v) * f));
}
/* Variance of the waves with lengths from a down to b, m */
function ripPart(E, a, b){
  if (a > 0.8){   /* above 0.8 m: the tail of the wind waves */
    const n = 24, lo = Math.max(b, 0.8), h = Math.log(a / lo) / n;
    let s = b < 0.8 ? ripPart(E, 0.8, b) : 0;
    for (let i = 0; i < n; i++){ const k = 2 * Math.PI / a * Math.exp(h * (i + 0.5)); s += h * shortShare(k) * E.tail[0] * Math.exp(-1.25 * Math.pow(E.tail[1], 4) / (G * G * k * k)); }
    return s;
  }
  const n = 40, h = Math.log(a / b) / n;
  let s = 0;
  for (let i = 0; i < n; i++){ const x = Math.min(Math.max(Math.log(0.8 / a * Math.exp(h * (i + 0.5))) / Math.log(1.6), 0), 8.999), j = Math.floor(x); s += (E[j] + (E[j + 1] - E[j]) * (x - j)) * h; }
  return s;
}
/* What the ripples show, and the waves shorter than they have, down to 6 mm: those are only roughness */
const ripAll = (U, F) => { const s = ripSeen(U), t = tailOf(U, F); return Object.assign(ripLevels(U).map(v => v * s), { tail: [t[0] * s, t[1]] }); };
/* In strong wind the ripples below 14 cm are shown weaker: between the foam the photographs of a rough sea have waves of decimetres and hardly any grain. Their slope goes down from 0.14 at 11 m/s to that of 8 m/s, 0.08, at 20 m/s
   (by eye). The rest stays in the roughness. The answer — share of their variance */
const ripStorm = (U, E) => { const t = Math.min(Math.max((U - 11) / 9, 0), 1), s = 0.14 - 0.06 * t * t * (3 - 2 * t); return U > 11 ? Math.min(1, s * s / ripPart(E, RIP_CUT[2], RIP_CUT[3])) : 1; };
/* Variance of the three bands as they are shown */
const ripBands = (E, storm) => [0, 1, 2].map(b => ripPart(E, RIP_CUT[b], RIP_CUT[b + 1]) * (b === 2 ? storm : 1));
const ripSum = (U, F) => { const E = ripAll(U, F); return ripBands(E, ripStorm(U, E)).reduce((a, v) => a + v, 0); }, ripFine = U => ripPart(ripLevels(U), RIP_CUT[3], 0.0116) + 0.475 * ripLevels(U)[9];

/* The passes: the FFT of the three tiles and of the carrier of the capillaries, a layer each, then the picture of the ripples with sharp crests */
const ripH0 = gpuTexture('ripple spectrum', 'rgba32float', { size: [3 * RIP_SIDE, RIP_SIDE], use: 'sample store' }), ripLine = gpuBuffer('lineR', 4 * RIP_SIDE * RIP_SIDE * 16, 'storage');
const ripField = gpuTexture('ripple fields', 'rgba16float', { size: RIP_SIDE, layers: 4, use: 'sample store' }), ripTex = gpuTexture('ripples', STORES.RIP_STORE, { size: 2 * RIP_SIDE, layers: 4, mips: true, use: 'sample store' });
gpuMipsFor(ripTex.format);
gpuThings.ripMT = ripTex;
/* The lines with waves, those of the carrier last: it is counted only where the water is near */
const ripRows = [], ripRowsOf = n => { for (let c = ripRows.length ? 3 : 0; c < n; c++){ const t = Math.min(c, 2), M = Math.min(Math.ceil(RIP_TILE[t] / RIP_CUT[t + 1]), RIP_SIDE / 2 - 1); for (let y = 0; y < RIP_SIDE; y++) if (y <= M || y >= RIP_SIDE - M) ripRows.push(c, y); } return ripRows.length / 2; };
const ripRows3 = ripRowsOf(3), ripRows4 = ripRowsOf(4), ripRowsBuf = gpuBuffer('ripple rows', new Uint32Array(ripRows), 'storage');
const progRipInit = gpuCompute('ripple spectrum', NUMBERS + RANDOM + RIPINIT_CS), progRipX = gpuCompute('ripples x', NUMBERS + COMPLEX + FFT + RIPX_CS), progRipZ = gpuCompute('ripples z', NUMBERS + COMPLEX + FFT + RIPZ_CS), progRipMap = gpuCompute('ripple map', NUMBERS + RIPMAP_CS);
let ripWasU = -1, ripWasF = -1, ripWas = '', ripCap = false, ripFineK = 1, ripE = null, ripStormK = 1;
const ripB = new Float32Array(12), ripRms = [1, 1, 1];
/* wind — angle; D — path of the current, m; near — some water is so near that its capillaries are seen. Returns { numbers, spectrum, map — what has to be counted } */
function rippleNumbers(wind, D, U, time, F, near){
  const now = [wind, ...D, U, time, F].join(), map = now !== ripWas || (near && !ripCap), spectrum = U !== ripWasU || F !== ripWasF;
  ripWas = now;
  if (map) ripCap = near;
  if (spectrum){
    ripWasU = U; ripWasF = F; ripE = ripAll(U, F); ripStormK = ripStorm(U, ripE); ripFineK = Math.sqrt(ripStormK);
    const bands = ripBands(ripE, ripStormK), sum = bands.reduce((a, v) => a + v, 0);
    for (let b = 0; b < 3; b++){
      const v = bands[b], a = ripPart(ripE, RIP_CUT[b], Math.sqrt(RIP_CUT[b] * RIP_CUT[b + 1])) * (b === 2 ? ripStormK : 1) / v;
      ripB.set([Math.sqrt(8 * v / sum), a, 1 - a, b === 2 ? 1 / ripFineK : 1], 4 * b);
      ripRms[b] = Math.sqrt(v);
    }
  }
  const sharp = ripRms.map((v, l) => rippleSharp(U, v, l)), L = [], drift = [], shape = [];
  for (let l = 0; l < 3; l++){
    const P = RIP_TILE[l], wx = Math.cos(wind + RIP_TILT[l]), wz = Math.sin(wind + RIP_TILT[l]);
    L.push(wx, wz, 1 / P, 0); shape.push(0, 0, sharp[l], 0);
    drift.push(...[(D[0] * wx + D[1] * wz) / P, (D[1] * wx - D[0] * wz) / P].map(x => x - Math.floor(x)), 0, 0);
  }
  return { spectrum, map, numbers: {
    ripT: RIP_TILE, ripLo: [0, 1, 2].map(i => 2 * Math.PI / RIP_CUT[i]), ripHi: [1, 2, 3].map(i => 2 * Math.PI / RIP_CUT[i]), ripTurn: RIP_TILT, ripStorm: ripStormK, ripE: [...ripE, 0, 0], ripTail: [ripE.tail[0], 1.25 * Math.pow(ripE.tail[1], 4) / (G * G)],
    ripShape: shape, ripW: [Math.cos(RIP_TILT[2]), -Math.sin(RIP_TILT[2])], ripD: drift, ripS: ripRms, ripC: ripRms.map((v, l) => v * sharp[l]), ripL: [...L, ...L.slice(8)], ripB, ripCap: ripCap ? ripFineK : 0,
  } };
}
function rippleRun({ spectrum, map }){
  if (spectrum) gpuRun('ripple spectrum', [{ prog: progRipInit, bind: { h0Out: ripH0 }, size: [3 * RIP_SIDE / 8, RIP_SIDE / 8, 1] }]);
  if (!map) return;
  gpuRun('ripples', [
    { prog: progRipX, bind: { h0T: ripH0, rows: ripRowsBuf, lineR: ripLine }, size: [ripCap ? ripRows4 : ripRows3, 1, 1] },
    { prog: progRipZ, bind: { lineR: ripLine, fieldOut: ripField }, size: [RIP_SIDE, ripCap ? 4 : 3, 1] },
    { prog: progRipMap, bind: { in0T: ripField, ripOut: ripTex }, size: [RIP_SIDE / 4, RIP_SIDE / 4, 1] }]);
  gpuMips(ripTex);
}
