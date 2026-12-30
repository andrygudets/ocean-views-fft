#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
const float LODJ = ${FOAM_LOD.toFixed(1)};
/* Tiles of the cascades (common/config.js): sides, m, and tile coordinates of a world point */
const float TILE1_M = ${L1.toFixed(1)}, TILE2_M = ${TILE_M[1].toFixed(6)}, TILE3_M = ${TILE_M[2].toFixed(6)};
vec2 tile2(vec2 p){ return vec2(dot(p, vec2(${TILES[1][0].toFixed(1)}, ${TILES[1][1].toFixed(1)})), dot(p, vec2(${(-TILES[1][1]).toFixed(1)}, ${TILES[1][0].toFixed(1)}))) / TILE1_M; }
vec2 tile3(vec2 p){ return vec2(dot(p, vec2(${TILES[2][0].toFixed(1)}, ${TILES[2][1].toFixed(1)})), dot(p, vec2(${(-TILES[2][1]).toFixed(1)}, ${TILES[2][0].toFixed(1)}))) / TILE1_M; }
const float TEX_N = ${N.toFixed(1)};   /* side of the FFT textures */
const float TONE_OUT = ${TONE_OUT.toFixed(1)};
#define REFLECTED ${REFLECTED}
#define NODE_SLOPES ${NODE_SLOPES}
const float FT_N = ${FT_N.toFixed(1)}, FT_T = ${FT_T.toFixed(1)};
const float SAND_N = ${SAND_N.toFixed(1)}, SAND_SIDE = ${SAND_SIDE.toFixed(3)};
