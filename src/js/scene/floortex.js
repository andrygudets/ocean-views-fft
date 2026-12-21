/* Плитка дна (scene/floortex.frag): одна повторяющаяся текстура FT_N x FT_N на период FT_T м (js/config.js).
   Рисуется один раз — при включении дна и при смене типа дна, затем mip-уровни; сдвиг камеры ей ничего не стоит.
   При выключенном дне текстуры освобождаются. Память: FT_N² · 8 байт · 4/3 (mip) — 2,8 МБ при 512². */
if ((FT_N & (FT_N - 1)) !== 0) fail(L('FT_N must be a power of 2: ', 'FT_N должно быть степенью двойки: ') + FT_N);
const progFloorTex = program('floortex', FS_VS, FLOORTEX_FS);
const ftNone = gpuTex('rgba8', { size: 1 });   /* дно выключено: подставляется вместо плитки, шейдеры её не читают */
let ftFB = null;   /* цель: рельеф и наклон (RGB10_A2), поля альбедо (RGBA8) */
let ftType = -1;   /* тип дна, для которого плитка нарисована */

/* Плитка под тип дна type: рисуется, только если её нет или тип сменился. Итог — текстуры [рельеф, альбедо]. */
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
/* Дно выключено: плитка освобождается; при включении будет нарисована заново. Итог — заглушки для привязки. */
function floorTexDrop(){
  if (ftFB){ gpuFree(ftFB); ftFB = null; }
  ftType = -1;
  return [ftNone, ftNone];
}
