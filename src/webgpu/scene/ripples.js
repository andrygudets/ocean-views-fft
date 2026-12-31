/* The passes of the ripples (common/scene/ripples.js): the FFT of the three tiles and of the carrier of the capillaries, a layer each, then the picture of the ripples with sharp crests */
const ripH0 = gpuTexture('ripple spectrum', 'rgba32float', { size: [3 * RIP_SIDE, RIP_SIDE], use: 'sample store' }), ripLine = gpuBuffer('lineR', 4 * RIP_SIDE * RIP_SIDE * 16, 'storage');
const ripField = gpuTexture('ripple fields', 'rgba16float', { size: RIP_SIDE, layers: 4, use: 'sample store' }), ripTex = gpuTexture('ripples', STORES.RIP_STORE, { size: 2 * RIP_SIDE, layers: 4, mips: true, use: 'sample store' });
gpuMipsFor(ripTex.format);
gpuThings.ripMT = ripTex;
/* The lines with waves, those of the carrier last: it is counted only where the water is near */
const ripRows = [], ripRowsOf = n => { for (let c = ripRows.length ? 3 : 0; c < n; c++){ const t = Math.min(c, 2), M = Math.min(Math.ceil(RIP_TILE[t] / RIP_CUT[t + 1]), RIP_SIDE / 2 - 1); for (let y = 0; y < RIP_SIDE; y++) if (y <= M || y >= RIP_SIDE - M) ripRows.push(c, y); } return ripRows.length / 2; };
const ripRows3 = ripRowsOf(3), ripRows4 = ripRowsOf(4), ripRowsBuf = gpuBuffer('ripple rows', new Uint32Array(ripRows), 'storage');
const progRipInit = gpuCompute('ripple spectrum', NUMBERS + RANDOM + RIPINIT_CS), progRipX = gpuCompute('ripples x', NUMBERS + COMPLEX + FFT + RIPX_CS), progRipZ = gpuCompute('ripples z', NUMBERS + COMPLEX + FFT + RIPZ_CS), progRipMap = gpuCompute('ripple map', NUMBERS + RIPMAP_CS);
/* by the number of the tiles with waves, 3 or 4 */
const ripSteps = Object.fromEntries([[3, ripRows3], [4, ripRows4]].map(([n, rows]) => [n, [
  { prog: progRipX, bind: { h0T: ripH0, rows: ripRowsBuf, lineR: ripLine }, size: [rows, 1, 1] },
  { prog: progRipZ, bind: { lineR: ripLine, fieldOut: ripField }, size: [RIP_SIDE, n, 1] }]]));
const ripPicture = [{ prog: progRipMap, bind: { in0T: ripField, ripOut: ripTex }, size: [RIP_SIDE / 4, RIP_SIDE / 4, 1] }], ripMips = gpuMipSteps(ripTex);
/* Only the water shows them, so only while it may be in the frame (surfaceMaySee, scene/seen.js). Also on pause: the camera may have turned to it since */
/* The spectrum is counted when the wind changes, whether the water is seen or not */
const rippleSpectrum = () => gpuRun('ripple spectrum', [{ prog: progRipInit, bind: { h0Out: ripH0 }, size: [3 * RIP_SIDE / 8, RIP_SIDE / 8, 1] }]);
function rippleRun({ spectrum }){
  if (spectrum) rippleSpectrum();
  gpuRun('ripples', [...ripSteps[ripCap ? 4 : 3], ...ripPicture]);
  gpuRun('mips', ripMips);
}
