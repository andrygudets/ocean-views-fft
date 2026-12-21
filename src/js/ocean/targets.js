/* Simulation targets (ocean layer): textures of the two FFT cascades, the Jacobian, accumulated foam, the spray
   field, the plumes. */
/* The target formats are chosen by the GPU self-test (probe.js), not by extension strings:
   displacement — RGBA32F, only if such a format really renders, filters and gives mip levels;
   otherwise RGBA16F. Plumes — RG16F, falling back to RGBA16F/RGBA32F, and in the last resort an encoded
   RGBA8 with manual bilinear sampling, if the format does not filter. */
const dispKey = pickFmt(['rgba32f', 'rgba16f'], true, true);
const mipRGBAKey = pickFmt(['rgba16f', 'rgba32f'], true, true);
const foamKey = pickFmt(['r16f', 'rgba16f', 'rgba32f'], true, true);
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

const cascades = [
  { L: L1, kmin: 0,    kmax: KCUT,  seed: 11, wLow: 0 },
  { L: L2, kmin: KCUT, kmax: KMAX2, seed: 22, wLow: L2 / N * Math.pow(2, FOAM_LOD) },   /* smoothing width in metres */
].map((c, k) => {
  /* fine cascade: displacements ±(centimetres to a metre) — 16 bits give ≤ 0.5 mm; the coarse one keeps
     the dispKey format */
  c.disp = gpuTex(k === 1 ? mipRGBAKey : dispKey, { mips: true });
  c.nrm = gpuTex(mipRGBAKey, { mips: true });
  c.k2sum = 0; c.k2low = 0; c.var = 0; c.sigma = 0;
  return c;
});

/* Simulation atlas 2N x N: both cascades side by side (coarse — x < N, fine — x >= N), so that each FFT pass
   computes both at once. The initial spectrum and two ping-pong buffers (two textures each: 8 fields in 4
   complex ones). */
const simTex32 = () => gpuTex(simKey, { filter: 'nearest', size: [2 * N, N] });   /* FFT: precision */
const simH0 = simTex32();
const simFBH0 = gpuTarget([simH0], 2 * N, N);
/* B (slopes and Jacobian) — 16 bits: slope ≤ 4·10⁻⁴, Jacobian ≤ 6·10⁻⁴ (numpy); A (displacements) — 32 bits:
   with 16 bits the surface near the camera would jitter by 3–13 mm. */
const simTex16 = () => gpuTex(gpu.formats.rgba16f.render ? 'rgba16f' : simKey, { filter: 'nearest', size: [2 * N, N] });
const simA = [simTex32(), simTex32()], simB = [simTex16(), simTex16()];
const simFBAB = [gpuTarget([simA[0], simB[0]], 2 * N, N), gpuTarget([simA[1], simB[1]], 2 * N, N)];
/* The last pass writes 4 targets of different formats at once (disp RGBA32F or RGBA16F, nrm RGBA16F), all N x N.
   The target is checked for completeness (checkFramebufferStatus); if the driver does not accept it — a message in #err. */
const simFBOut = gpuTarget([cascades[0].disp, cascades[0].nrm, cascades[1].disp, cascades[1].nrm], N, N);

/* Components of the smoothed Jacobian (A, B, C, 0) on the coarse cascade tile, N x N, with mip levels:
   read by foam (foam.frag), breaking (water.frag) and the lip (water.vert) — one sample instead of four. */
const jacTex = gpuTex(mipRGBAKey, { mips: true });
const jacFB = gpuTarget([jacTex], N, N);
/* Breaking mask (R8, N x N with mip levels, 64 KiB + mips): its level BRK_LOD is the smooth breaking field of
   common/breakfield.glsl; 8 bits are enough for a 0..1 mask averaged over boxes of ~23 m. */
const breakTex = gpuTexTile('r8', N);
const breakFB = gpuTarget([breakTex], N, N);

/* Accumulated foam (R16F) and the spray field (R8): two 1024x1024 textures each in turn (read the previous one, write the new one).
   One channel: the GPU is integrated, every texture lives in shared memory. One index foamCur swaps both pairs.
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
