/* Ripples: waves from 3.2 m to 1.9 cm. Those below 0.8 m the FFT of the sea does not have; those of 0.8–3.2 m it has, but too smooth and too much one way: they stay in the shape of the water, and the light takes
   them from here (shortShare, js/ocean/spectrum.js). Random waves of the measured spectrum, each with its own speed, by an FFT of their own: three tiles of 256², each for its own
   lengths, about twenty of its longest waves to a side: with five the repeats stood in rows on the way of the sun. A fourth picture beside them holds the phase of the waves of 3.5–9 cm of the third tile: by it the water draws the trains of capillaries that run before their crests. The tiles are turned against each other, and the water bends the
   pattern (rippleG), so the repeats do not line up */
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
const ripSum = (U, F) => ripPart(ripAll(U, F), RIP_CUT[0], RIP_CUT[3]), ripFine = U => ripPart(ripLevels(U), RIP_CUT[3], 0.0116) + 0.475 * ripLevels(U)[9];
const progRipInit = program('ripinit', FS_VS, RIPINIT_FS), progRipFirst = program('ripfirst', FS_VS, RIPFIRST_FS), progRipFft = program('ripfft', FS_VS, RIPFFT_FS), progRipMap = program('ripmap', FS_VS, RIPMAP_FS);
const ripTexF = (key, n) => gpuTex(key, { filter: 'nearest', size: [n * RIP_SIDE, RIP_SIDE] }), ripKey = gpu.formats.rgba16f.render ? 'rgba16f' : simKey;
const ripH0 = ripTexF(simKey, 3), ripH0FB = gpuTarget([ripH0], 3 * RIP_SIDE, RIP_SIDE), ripBuf = [ripTexF(ripKey, 4), ripTexF(ripKey, 4)], ripBufFB = ripBuf.map(t => gpuTarget([t], 4 * RIP_SIDE, RIP_SIDE));
const ripTex = gpuTexArray(2 * RIP_SIDE, 4, true), ripFB = gpuTargetLayers(ripTex, 2 * RIP_SIDE, 4);
const ripL = new Float32Array(16), ripB = new Float32Array(12), ripRms = [1, 1, 1];
let ripWasU = -1, ripWasF = -1;
/* wind — its direction; D — drift by the current, m; U — wind, m/s, F — fetch, m. ripL — the layers for the water: x axis of the tile, 1/side; ripB — the bands: weight,
   shares of the variance in their longer and shorter half */
function rippleFrame(wind, D, U, time, F){
  if (U !== ripWasU || F !== ripWasF){
    ripWasU = U; ripWasF = F;
    const E = ripAll(U, F), sum = ripPart(E, RIP_CUT[0], RIP_CUT[3]);
    for (let b = 0; b < 3; b++){
      const v = ripPart(E, RIP_CUT[b], RIP_CUT[b + 1]), a = ripPart(E, RIP_CUT[b], Math.sqrt(RIP_CUT[b] * RIP_CUT[b + 1])) / v;
      ripB.set([Math.sqrt(8 * v / sum), a, 1 - a, 0], 4 * b);
      ripRms[b] = Math.sqrt(v);
    }
    gpuPass({ prog: progRipInit, target: ripH0FB, uni: { uRipT: RIP_TILE, uRipLo: [0, 1, 2].map(i => 2 * Math.PI / RIP_CUT[i]), uRipHi: [1, 2, 3].map(i => 2 * Math.PI / RIP_CUT[i]), uRipTurn: RIP_TILT, uRipE: GPU.fv(new Float32Array(E)), uRipTail: [E.tail[0], 1.25 * Math.pow(E.tail[1], 4) / (G * G)] } });
  }
  const d = new Float32Array(6), sh = new Float32Array(12), sharp = ripRms.map((v, l) => rippleSharp(U, v, l));
  for (let l = 0; l < 3; l++){
    const P = RIP_TILE[l], wx = Math.cos(wind + RIP_TILT[l]), wz = Math.sin(wind + RIP_TILT[l]), u = [(D[0] * wx + D[1] * wz) / P, (D[1] * wx - D[0] * wz) / P];
    ripL.set([wx, wz, 1 / P, 0], 4 * l);
    sh.set([0, 0, sharp[l], 0], 4 * l);   /* no lean along the wind */
    d.set(u.map(x => x - Math.floor(x)), 2 * l);
  }
  ripL.copyWithin(12, 8, 12);
  let src = 0;
  gpuPass({ prog: progRipFirst, target: ripBufFB[0], tex: { uH0: ripH0 }, uni: { uRipT: RIP_TILE, uRipShape: GPU.v4a(sh), uRipW: [Math.cos(RIP_TILT[2]), -Math.sin(RIP_TILT[2])], uRipD: GPU.v2a(d), uTimeQ: GPU.ui(Math.floor(time * 4096) % 16777216) } });
  for (const [h, s] of [[1, 16], [1, 64], [1, 256], [0, 4], [0, 16], [0, 64], [0, 256]]){
    gpuPass({ prog: progRipFft, target: ripBufFB[1 - src], tex: { uIn0: ripBuf[src] }, uni: { uHoriz: GPU.i(h), uSub: GPU.i(s) } });
    src = 1 - src;
  }
  gpuPass({ prog: progRipMap, target: ripFB, tex: { uIn0: ripBuf[src] }, uni: { uRipT: RIP_TILE, uRipS: ripRms, uRipC: ripRms.map((v, l) => v * sharp[l]) } });
  gpuMips(ripTex);
}
