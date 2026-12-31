/* What the simulation keeps on the card. The three cascades are layers of the same textures; the fields of foam and of plumes stand in pairs, the last step and the one before it */
const cascades = [
  { kmin: 0,       kmax: KCUT[0], wLow: 0 },                                           /* wLow — width, m, over which foam and breaking see the cascade smoothed */
  { kmin: KCUT[0], kmax: KCUT[1], wLow: TILE_M[1] / N * Math.pow(2, FOAM_LOD) },
  { kmin: KCUT[1], kmax: KMAX3,   wLow: Infinity },
].map((c, k) => ({ ...c, tile: TILES[k], L: TILE_M[k], k2sum: 0, k2low: 0, var: 0, sigma: 0 }));
const FOAM_N = 1024, PLUME_N = 512;
const simH0 = gpuTexture('spectrum', 'rgba16float', { size: [3 * N, N], use: 'sample store' });   /* 16 bits make each wave 0.02 % higher or lower, the same in every frame: nothing trembles */
/* Between the two halves of the FFT: the displacement in whole numbers of 16 bits, each line by its own span (lineS), or the surface near the camera would jitter by millimetres; the slopes and the Jacobian in halves */
const simLines = ['lineA', 'lineB'].map(n => gpuBuffer(n, 3 * N * N * 8, 'storage')), simSpans = gpuBuffer('lineS', 3 * N * 4, 'storage');
/* The lines with waves: the shorter the band, the fewer. The others are never written and stay at zero */
const simRows = (() => {
  const rows = [];
  cascades.forEach((c, k) => { const M = Math.min(Math.ceil(c.kmax * c.L / (2 * Math.PI)), N / 2 - 1); for (let y = 0; y < N; y++) if (y <= M || y >= N - M) rows.push(k, y); });
  return gpuBuffer('rows', new Uint32Array(rows), 'storage');
})();
const dispTex = gpuTexture('displacement', STORES.DISP_STORE, { size: N, layers: 3, mips: true, use: 'sample store' }), waveTex = gpuTexture('slopes', 'rgba16float', { size: N, layers: 3, mips: true, use: 'sample store' }),
      heightTex = gpuTexture('heights', STORES.FOAM_STORE, { size: N, layers: 3, mips: true, use: 'sample store' }), jacTex = gpuTexture('jacobian', 'rgba16float', { size: N, mips: true, use: 'sample store' });
const foamTex = [0, 1].map(k => gpuTexture('foam ' + k, STORES.FOAM_STORE, { size: FOAM_N, mips: true, use: 'sample store target' })), sprayTex = [0, 1].map(k => gpuTexture('spray ' + k, STORES.SPRAY_STORE, { size: FOAM_N, use: 'sample store target' }));
const plumeTex = [0, 1].map(k => gpuTexture('plume ' + k, STORES.FOAM_STORE, { size: PLUME_N, use: 'sample store target' }));
for (const t of [dispTex, waveTex, heightTex, foamTex[0]]) gpuMipsFor(t.format);
Object.assign(gpuThings, { disp1T: gpuLayer(dispTex, 0), disp2T: gpuLayer(dispTex, 1), disp3T: gpuLayer(dispTex, 2), wavesT: waveTex, heightsT: heightTex, jacT: jacTex, foamT: foamTex[0], sprayT: sprayTex[0], plumeT: plumeTex[0] });

const progInit = gpuCompute('spectrum', NUMBERS + RANDOM + SPECTRUM + INIT_CS), progWavesX = gpuCompute('waves x', NUMBERS + COMPLEX + SPECTRUM + FFT + WAVESX_CS), progWavesZ = gpuCompute('waves z', NUMBERS + COMPLEX + FFT + WAVESZ_CS);
const progJac = gpuCompute('jacobian', NUMBERS + JAC_CS), progFoam = gpuCompute('foam', NUMBERS + NOISE + FOAM_CS), progPlume = gpuCompute('plume', NUMBERS + PLUME_COMMON + PLUME_CS);
