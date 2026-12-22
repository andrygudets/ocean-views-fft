/* Floor tile (scene/floortex.frag): one repeating FT_N x FT_N texture per FT_T m period (js/config.js).
   Drawn once — when the floor is enabled and when the floor type changes, then mip levels; moving the camera costs it nothing.
   With the floor off, the textures are freed. Memory: FT_N² · 8 bytes · 4/3 (mip) — 2.8 MB at 512². */
if ((FT_N & (FT_N - 1)) !== 0) fail(L('FT_N must be a power of 2: ', 'FT_N должно быть степенью двойки: ') + FT_N);
const progFloorTex = program('floortex', FS_VS, FLOORTEX_FS);
const ftNone = gpuTex('rgba8', { size: 1 });   /* floor off: substituted for the tile, shaders do not read it */
let ftFB = null;   /* target: relief and slope (RGB10_A2), albedo fields (RGBA8) */
let ftType = -1;   /* floor type for which the tile is drawn */

/* Tile for floor type type: drawn only if it is absent or the type changed. Result — textures [relief, albedo]. */
function floorTexUpdate(type){
  if (!ftFB) ftFB = gpuTarget([gpuTexTile('rgb10a2', FT_N), gpuTexTile('rgba8', FT_N)], FT_N, FT_N);
  if (type !== ftType){
    gpuPass({ prog: progFloorTex, target: ftFB, uni: { uFloorType: type } });
    gpuMips(ftFB.tex[0]);
    gpuMips(ftFB.tex[1]);
    ftType = type;
  }
  return ftFB.tex;
}
/* Floor off: the tile is freed; when enabled it will be drawn again. Result — stubs for binding. */
function floorTexDrop(){
  if (ftFB){ gpuFree(ftFB); ftFB = null; }
  ftType = -1;
  return [ftNone, ftNone];
}
/* Height of the floor under the camera, m above the depth of the sea: its highest point within 0.9 m of the camera. Called every frame while the floor
   is on. The answer comes 1–3 frames later (gpuReadback), the camera moves by centimetres in that time; when the floor has just appeared or changed
   its type, it is read at once. */
const FLOOR_CLEAR = 1;   /* the camera is never nearer to the floor than this, m */
const progFloorProbe = program('floorprobe', FS_VS, FLOORPROBE_FS);
const floorProbeFB = gpuTarget([gpuTex('rgba32f', { filter: 'nearest', size: 1 })], 1, 1), floorProbeRead = gpuReadback(floorProbeFB, 1, 1);
const floorProbeOut = new Float32Array(4);
let floorH = 0, floorAsked = -1;   /* the height; floor type of the request on its way */
function floorUnder(x, z, type){
  const fresh = type !== ftType, busy = floorProbeRead.pending();
  if (busy && floorProbeRead.poll(floorProbeOut) && floorAsked === type && !fresh) floorH = floorProbeOut[0];
  if (!fresh && floorProbeRead.pending()) return floorH;
  const [a, b] = floorTexUpdate(type);
  gpuPass({ prog: progFloorProbe, target: floorProbeFB, tex: { uFloorA: a, uFloorB: b },
    uni: { uCamP: [x, z], uOrg: [world.ox, world.oz], uFloorType: type, uFloorDepth: 0, uFloorDrop: 0 } });
  if (fresh){
    gpuReadNow(floorProbeFB, 1, 1, floorProbeOut);
    floorH = floorProbeOut[0];
    floorAsked = -1;   /* an answer still on its way belongs to the former floor */
  } else {
    floorProbeRead.request();
    floorAsked = type;
  }
  return floorH;
}
