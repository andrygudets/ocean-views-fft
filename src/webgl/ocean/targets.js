/* Simulation targets (ocean layer): textures of the three FFT cascades, the Jacobian, accumulated foam, the spray
   field, the plumes. */
/* The target formats are chosen by the GPU self-test (probe.js), not by extension strings:
   displacement — RGBA32F, only if such a format really renders, filters and gives mip levels;
   otherwise RGBA16F. Plumes — RG16F, falling back to RGBA16F/RGBA32F, and in the last resort an encoded
   RGBA8 with manual bilinear sampling, if the format does not filter. */
const dispKey = pickFmt(['rgba32f', 'rgba16f'], true, true);
const mipRGBAKey = pickFmt(['rgba16f', 'rgba32f'], true, true);
const foamKey = pickFmt(['rg16f', 'rgba16f', 'rgba32f'], true, true);   /* R — foam, G — bubbles */
const sprayKey = pickFmt(['r8', 'rgba8'], false, true);
const plumeKey = pickFmt(['rg16f', 'rgba16f', 'rgba32f', 'rgba8'], false, true);
const plumeEnc = plumeKey === 'rgba8';
const plumeManual = !gpu.formats[plumeKey].linear;
const plumeManualU = plumeManual ? 1 : 0, plumeEncU = plumeEnc ? 1 : 0;
const jacNrmU = gpu.formats[mipRGBAKey].mip ? 1 : 0;
const jacDispU = gpu.formats[dispKey].mip ? 1 : 0;
const simKey = gpu.formats.rgba32f.render ? 'rgba32f' : 'rgba16f';
gpu.usage = 'выбрано: дисп=' + dispKey + ', норм=' + mipRGBAKey + ', пена=' + foamKey +
            ', брызги=' + sprayKey + ', шлейф=' + plumeKey +
            (plumeManual ? '/ручн' : '/лин') + (plumeEnc ? '/8бит' : '');

/* The cascades by layers, N x N with mip levels: slopes with λJxx, λJzz (RGBA16F, 2.1 MB) and λJxz with the height again (RG16F, 1 MB: the displacement is RGBA32F, and a filtered fetch of it is several times dearer).
   Two arrays take two samplers of a shader in place of six. Not one array: its layers have one format, and a fetch of the heights would read twice as much */
const waveTex = gpuTexLayers(mipRGBAKey, N, 3), heightTex = gpuTexLayers(foamKey, N, 3);
const cascades = [
  /* wLow — smoothing width of the Jacobian for foam, m: 0 — in full, Infinity — takes no part; comp — see init.frag */
  { kmin: 0,       kmax: KCUT[0], seed: 11, wLow: 0, comp: 0 },
  { kmin: KCUT[0], kmax: KCUT[1], seed: 22, wLow: TILE_M[1] / N * Math.pow(2, FOAM_LOD), comp: 1 },
  { kmin: KCUT[1], kmax: KMAX3,   seed: 33, wLow: Infinity, comp: 0 },
].map((c, k) => {
  c.tile = TILES[k]; c.L = TILE_M[k];
  /* fine cascade: displacements ±(centimetres to a metre) — 16 bits give ≤ 0.5 mm; the other two keep
     the dispKey format */
  c.disp = gpuTex(k === 2 ? mipRGBAKey : dispKey, { mips: true });
  c.k2sum = 0; c.k2low = 0; c.var = 0; c.sigma = 0;
  return c;
});

/* Simulation atlas 3N x N: the cascades side by side (coarse, middle, fine, N columns each), so that each FFT pass
   computes all at once. The initial spectrum and two ping-pong buffers (two textures each: 8 fields in 4
   complex ones). */
const simTex32 = () => gpuTex(simKey, { filter: 'nearest', size: [3 * N, N] });   /* FFT: precision */
/* B (slopes and Jacobian) — 16 bits: slope ≤ 4·10⁻⁴, Jacobian ≤ 6·10⁻⁴ (numpy); A (displacements) — 32 bits:
   with 16 bits the surface near the camera would jitter by 3–13 mm. */
const simTex16 = () => gpuTex(gpu.formats.rgba16f.render ? 'rgba16f' : simKey, { filter: 'nearest', size: [3 * N, N] });
const simA = [simTex32(), simTex32()], simB = [simTex16(), simTex16()];
/* The initial spectrum: 16 bits make each wave 0.02 % higher or lower, the same in every frame: nothing trembles */
const simH0 = simTex16(), simFBH0 = gpuTarget([simH0], 3 * N, N);
/* Rows of the atlas that hold waves: a cascade has none with |m| above kmax·L/2π (init.frag), so the X passes compute only the two bands around m = 0
   of each cascade — about half of the atlas. */
const simRows = (() => {
  const v = [], tri = [];
  cascades.forEach((c, k) => {
    const M = Math.min(Math.ceil(c.kmax * c.L / (2 * Math.PI)), N / 2 - 1);
    for (const [y0, y1] of [[0, M + 1], [N - M, N]]){
      const i = v.length / 2, X = j => 2 * j / cascades.length - 1, Y = y => 2 * y / N - 1;
      v.push(X(k), Y(y0), X(k + 1), Y(y0), X(k), Y(y1), X(k + 1), Y(y1));
      tri.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
    }
  });
  return gpuMesh(new Float32Array(v), 2, new Uint32Array(tri), new Uint32Array(0));
})();
const simFBAB = [gpuTarget([simA[0], simB[0]], 3 * N, N), gpuTarget([simA[1], simB[1]], 3 * N, N)];
/* The last pass runs once per cascade and writes 3 targets N x N: disp (RGBA32F or RGBA16F), a layer of waveTex and one of heightTex.
   Each target is checked for completeness (checkFramebufferStatus); if the driver does not accept it — a message in #err. */
const simFBOut = cascades.map((c, k) => gpuTarget([c.disp, gpuLayer(waveTex, k), gpuLayer(heightTex, k)], N, N));

/* Components of the smoothed Jacobian (A, B, C, 0) on the coarse cascade tile, N x N, with mip levels:
   read by foam (foam.frag), breaking (water.frag) and the lip (water.vert) — one sample instead of four. */
const jacTex = gpuTex(mipRGBAKey, { mips: true });
const jacFB = gpuTarget([jacTex], N, N);
/* Breaking mask (R8, N x N with mip levels, 64 KiB + mips): its level BRK_LOD is the smooth breaking field of
   common/breakfield.glsl; 8 bits are enough for a 0..1 mask averaged over boxes of ~23 m. */

/* Accumulated foam and bubbles (RG16F: R — foam density, G — bubbles in the water) and the spray field (R8): two 1024x1024 textures each in turn (read the previous one, write the new one).
   One pass and one mip chain serve foam and bubbles. 16 bits: slow decay (~0.4 % per frame) gets stuck in 8.
   The GPU is integrated, every texture lives in shared memory. One index foamCur swaps both pairs.
   Foam has mip levels (far water reads the smoothed level); the spray field has none: it is read only
   from level 0 (foam.frag, plume.frag), so mip levels would be wasted memory and a pass. */
const FOAM_N = 1024;
if (FOAM_N & (FOAM_N - 1)) fail(L('Foam texture side FOAM_N = ' + FOAM_N + ' is not a power of 2: foam advection (foam.frag) requires it.',
                                  'Сторона текстуры пены FOAM_N = ' + FOAM_N + ' не степень двойки: снос пены (foam.frag) её требует.'));
const foamTex = [0, 1].map(() => gpuTex(foamKey, { mips: true, size: FOAM_N }));
const sprayTex = [0, 1].map(() => gpuTex(sprayKey, { size: FOAM_N }));
const foamFB = [0, 1].map(k => gpuTarget([foamTex[k], sprayTex[k]], FOAM_N, FOAM_N));
let foamCur = 0, foamLive = false;   /* foamLive: the foam targets hold something (clear when foam and spray are switched off) */

/* Sea spray plumes: two 512x512 textures in turn (R — density, G — age, s) on the coarse cascade tile,
   repeat, no mip levels: RG16F is 2 x 1 MiB. */
const PLUME_N = 512;
const plumeTex = [0, 1].map(() => gpuTex(plumeKey, { filter: plumeManual ? 'nearest' : 'linear', size: PLUME_N }));
const plumeFB = plumeTex.map(t => gpuTarget([t], PLUME_N, PLUME_N));
let plumeCur = 0, plumeLive = false;   /* plumeLive: the field is not empty (clear it when spray is switched off) */
