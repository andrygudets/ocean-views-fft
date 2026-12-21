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
