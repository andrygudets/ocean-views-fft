/* Ripples: the static fields (scene/ripfield.frag, once at load) and their sum per frame (scene/ripmap.frag), read by the water (rippleG).
   Eight levels of length from 40 cm to 1.5 cm, step 1.6, in two bands of four; a level is two fields running at ±RIP_DIR to the wind: they cross,
   and the pattern changes all the time and does not slide as one film. A layer (band, direction) is a square tile along its direction of travel. The sides
   differ by 1.13 between the directions, so the two repeats never coincide. Memory: 2 × RGB10_A2 256² × 4, 2.4 MB. */
const RIP_SIDE = 256, RIP_CELLS = 8, RIP_DIR = 35 * Math.PI / 180;
const RIP_TILE = [3.2, 3.63, 3.2 / 6.5536, 3.63 / 6.5536];   /* sides of the tiles, m. In 3.2 m level 0 has 8 cells of 40 cm: the finest level keeps 8 texels per cell, with 4 the ripples were blurred */
/* lattices of the levels: stretch 1.6 along the travel (crests across it), a rotation of its own per level, rounded to integers to close over the tile */
const ripN = [0, 1, 2, 3].flatMap(j => {
  const s = RIP_CELLS * Math.pow(1.6, j), r = 0.6435 + 0.9 * j, c = Math.cos(r), n = Math.sin(r);
  return [1.6 * s * c, -s * n, 1.6 * s * n, s * c].map(Math.round);
});
const progRipMap = program('ripmap', FS_VS, RIPMAP_FS);
const ripFieldTex = gpuTexArray(RIP_SIDE, 4, false), ripTex = gpuTexArray(RIP_SIDE, 4, true);
const ripFB = gpuTargetLayers(ripTex, RIP_SIDE, 4);
gpuPass({ prog: program('ripfield', FS_VS, RIPFIELD_FS), target: gpuTargetLayers(ripFieldTex, RIP_SIDE, 4),
  uni: { uRipN: GPU.v4a(new Float32Array(ripN)), uRipSide: RIP_SIDE, uRipCells: RIP_CELLS } });
const ripS = new Float32Array(32), ripL = new Float32Array(16);
/* Shift of a field: drift D by the current, m, and its capillary-gravity phase speed c over the wind time W turned to its direction. In double and modulo the
   tile: the pattern does not age in a long session. ripL — the layers for the water: direction of travel (x, z), 1/side */
function rippleFrame(wind, D, W){
  for (let l = 0; l < 4; l++){
    const turn = l & 1 ? RIP_DIR : -RIP_DIR, P = RIP_TILE[l], wx = Math.cos(wind + turn), wz = Math.sin(wind + turn), ct = Math.cos(turn), st = Math.sin(turn);
    ripL.set([wx, wz, 1 / P, 0], 4 * l);
    for (let j = 0; j < 4; j++){
      const kw = 2 * Math.PI * RIP_CELLS * Math.pow(1.6, j) / P, c = Math.sqrt(9.81 / kw + 7.4e-5 * kw);
      const ex = D[0] + c * (ct * W[0] - st * W[1]), ez = D[1] + c * (st * W[0] + ct * W[1]);
      const u = [0.37 * l + 0.21 * j - (ex * wx + ez * wz) / P, 0.61 * l + 0.43 * j - (ez * wx - ex * wz) / P];
      for (let i = 0; i < 2; i++) ripS[2 * (4 * l + j) + i] = u[i] - Math.floor(u[i]);
    }
  }
  gpuPass({ prog: progRipMap, target: ripFB, tex: { uRipT: ripFieldTex }, uni: { uRipS: GPU.v2a(ripS), uRipSide: RIP_SIDE } });
  gpuMips(ripTex);
}
