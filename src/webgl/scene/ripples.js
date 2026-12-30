/* The passes of the ripples: an FFT of their own over an atlas, then the picture with sharp crests. What the ripples are and their numbers of a frame: common/scene/ripples.js */
const progRipInit = program('ripinit', FS_VS, RIPINIT_FS), progRipFirst = program('ripfirst', FS_VS, RIPFIRST_FS), progRipFft = program('ripfft', FS_VS, RIPFFT_FS), progRipMap = program('ripmap', FS_VS, RIPMAP_FS);
const ripTexF = (key, n) => gpuTex(key, { filter: 'nearest', size: [n * RIP_SIDE, RIP_SIDE] }), ripKey = gpu.formats.rgba16f.render ? 'rgba16f' : simKey;
const ripH0 = ripTexF(simKey, 3), ripH0FB = gpuTarget([ripH0], 3 * RIP_SIDE, RIP_SIDE), ripBuf = [ripTexF(ripKey, 4), ripTexF(ripKey, 4)], ripBufFB = ripBuf.map(t => gpuTarget([t], 4 * RIP_SIDE, RIP_SIDE));
/* The finished fields, a layer per tile (2 MB): each repeats at its own edges, so the map reads them by the linear filter, 82 fetches at a point in place of 184 */
const ripField = gpuTexLayers(ripKey, RIP_SIDE, 4, false), ripFieldFB = [0, 1, 2, 3].map(l => gpuTarget([gpuLayer(ripField, l)], RIP_SIDE, RIP_SIDE));
/* The fifth layer is a copy of the noise tile (scene/noisetile.frag), of the same side and format: the water over the screen reads it here and saves a sampler */
const ripTex = gpuTexArray(2 * RIP_SIDE, 5, true), ripFB = gpuTargetLayers(ripTex, 2 * RIP_SIDE, 4);
gpuPass({ prog: progNoise, target: gpuTarget([gpuLayer(ripTex, 4)], 2 * RIP_SIDE, 2 * RIP_SIDE) });
/* Rows of the first passes, along X, that hold waves: a tile has none shorter than its RIP_CUT, so about a fifth of the rows is empty. By the number of pictures: 4 — with that of the capillaries, 3 — without it */
const ripRows = Object.fromEntries([3, 4].map(n => {
  const v = [], tri = [];
  for (let c = 0; c < n; c++){
    const t = Math.min(c, 2), M = Math.min(Math.ceil(RIP_TILE[t] / RIP_CUT[t + 1]), RIP_SIDE / 2 - 1), X = j => j / 2 - 1, Y = y => 2 * y / RIP_SIDE - 1;
    for (const [y0, y1] of [[0, M + 1], [RIP_SIDE - M, RIP_SIDE]]){
      const i = v.length / 2;
      v.push(X(c), Y(y0), X(c + 1), Y(y0), X(c), Y(y1), X(c + 1), Y(y1));
      tri.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
    }
  }
  return [n, gpuMesh(new Float32Array(v), 2, new Uint32Array(tri), new Uint32Array(0))];
}));
let ripNow = { ripCap: 0, ripL: Array(16).fill(0), ripB };   /* the numbers of the last frame with water in it */
/* As rippleNumbers */
function rippleFrame(wind, D, U, time, F, near){
  const { spectrum, map, numbers: q } = rippleNumbers(wind, D, U, time, F, near), v4 = a => GPU.v4a(new Float32Array(a));
  ripNow = q;
  if (!map) return;
  if (spectrum) gpuPass({ prog: progRipInit, target: ripH0FB, uni: { uRipT: q.ripT, uRipLo: q.ripLo, uRipHi: q.ripHi, uRipTurn: q.ripTurn, uRipStorm: q.ripStorm, uRipE: GPU.fv(new Float32Array(ripE)), uRipTail: q.ripTail } });
  let src = 0;
  gpuPass({ prog: progRipFirst, target: ripBufFB[0], mesh: ripRows[near ? 4 : 3], tex: { uH0: ripH0 }, uni: { uRipT: q.ripT, uRipTurn: q.ripTurn, uRipShape: v4(q.ripShape), uRipW: q.ripW, uRipD: GPU.v2a(new Float32Array(q.ripD.filter((_, i) => i % 4 < 2))), uTimeQ: GPU.ui(ticksOf(time)) } });
  for (const [h, s] of [[1, 16], [1, 64], [1, 256], [0, 4], [0, 16], [0, 64]]){
    if (h && s === RIP_SIDE) gpuClear(ripBufFB[1 - src], [0, 0, 0, 0]);   /* the passes along Y read all the rows */
    gpuPass({ prog: progRipFft, target: ripBufFB[1 - src], tex: { uIn0: ripBuf[src] }, uni: { uHoriz: GPU.i(h), uSub: GPU.i(s), uTile: GPU.i(0) }, ...(h ? { mesh: ripRows[near ? 4 : 3] } : { viewport: [0, 0, (near ? 4 : 3) * RIP_SIDE, RIP_SIDE] }) });
    src = 1 - src;
  }
  for (let l = 0; l < (near ? 4 : 3); l++) gpuPass({ prog: progRipFft, target: ripFieldFB[l], tex: { uIn0: ripBuf[src] }, uni: { uHoriz: GPU.i(0), uSub: GPU.i(RIP_SIDE), uTile: GPU.i(l) } });
  gpuPass({ prog: progRipMap, target: ripFB, tex: { uIn0: ripField }, uni: { uRipT: q.ripT, uRipS: q.ripS, uRipC: q.ripC } });
  gpuMips(ripTex);
}
