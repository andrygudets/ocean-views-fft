/* The mesh of the water drawn first, light: which cell and triangle of it a pixel sees (webgl/scene/render.js, waterOnScreen) */
uniform mat4 uVP;
uniform float uMarks;       /* 1 — the light of lamps is marked at the nodes in this frame (scene/lampmark.frag), + 2 — the cells that may show an object are (scene/nodemarks.frag) */
uniform highp sampler2D uNodeO;   /* metres between which the rays of a node may meet an object (scene/nodemarks.frag) */
uniform vec2 uGrid;
uniform sampler2D uMarkT;   /* these marks, with the linear filter */
out vec2 vIn;
uniform sampler2D uFoamTex, uJac;   /* the field of the foam and the mask of breaking, on the tile of the first cascade */
uniform highp sampler2D uNodeR;
uniform vec4 uSeek;   /* gain of the foam, 0 — nobody looks for it; strength of the breaking; side of the foam texture; the mask of breaking of even water */
/* Is there any foam, bubbles or a breaking crest in the cell or about it: by the mips of both fields, a quarter of the cell at a time. Then the passes of the foam and of the bubbles look at its pixels at all. The limits are those of
   scene/waterfoam.frag and scene/waterbubbles.frag, so many times lower as a pixel may be smaller than such a quarter */
bool foamAt(ivec2 cell){
  vec2 a = texelFetch(uNodeR, cell, 0).xy, b = texelFetch(uNodeR, cell + ivec2(1, 0), 0).xy, c = texelFetch(uNodeR, cell + ivec2(0, 1), 0).xy, d = texelFetch(uNodeR, cell + 1, 0).xy;
  float side = 0.5 * max(max(distance(a, b), distance(c, d)), max(distance(a, c), distance(b, d))), l = max(log2(max(side, 1.0) * uSeek.z / TILE1_M), 0.0), m = max(log2(max(side, 1.0) / 3.9) + 1.0, 2.0);
  for (int k = 0; k < 5; k++){
    vec2 x = (k == 4 ? 0.25 * (a + b + c + d) : k == 0 ? a : k == 1 ? b : k == 2 ? c : d) / TILE1_M;
    if (uSeek.x * textureLod(uFoamTex, x, l).r > 1e-4 || textureLod(uFoamTex, x, max(l, 3.0)).g > 1e-3 || (uSeek.y > 0.0 && textureLod(uJac, x, m).a > uSeek.w + 2e-5)) return true;
  }
  return false;
}
flat out ivec3 vCell;       /* column, row; 1 — cut along a–d, + 2 — light of lamps, + 4 — objects, + 8 — foam */
/* Is any of the corners of the cell marked or of the nodes next to them: 4 × 4 nodes, four at a time by the filter */
bool markAt(ivec2 cell){
  vec2 n = vec2(textureSize(uMarkT, 0));
  float m = 0.0;
  for (int k = 0; k < 4; k++) m += textureLod(uMarkT, vec2(cell + 2 * ivec2(k & 1, k >> 1)) / n, 0.0).r;
  return m > 0.1;
}
/* May a reflected ray of the cell meet an object (what lies in the water every program finds, webgl/scene/ground.js): by its corners and the nodes next to them, as nodeLook gives the ranges to the pixels (common/nodelook.glsl) */
bool thingAt(ivec2 cell){
  for (int j = -1; j <= 2; j++) for (int i = -1; i <= 2; i++){
    vec4 q = texelFetch(uNodeO, clamp(cell + ivec2(i, j), ivec2(0), ivec2(uGrid)), 0);
    if (q.x < q.y) return true;
  }
  return false;
}
void main(){
  ivec2 cell; bool turned;
  ivec2 at = cellNode(cell, turned);
  vIn = vec2(at - cell); vCell = ivec3(cell, (turned ? 1 : 0) + (mod(uMarks, 2.0) > 0.5 && markAt(cell) ? 2 : 0) + (uMarks > 1.5 && thingAt(cell) ? 4 : 0) + (uSeek.x > 0.0 && foamAt(cell) ? 8 : 0));
  gl_Position = uVP * vec4(texelFetch(uNodeP, at, 0).xyz, 1.0);
}
