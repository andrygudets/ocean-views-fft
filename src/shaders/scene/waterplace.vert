/* The mesh of the water drawn first, light: which cell and triangle of it a pixel sees (js/scene/render.js, waterOnScreen) */
uniform mat4 uVP;
uniform float uMarks;       /* 1 — the light of lamps is marked at the nodes in this frame (scene/lampmark.frag) */
uniform sampler2D uMarkT;   /* these marks, with the linear filter */
out vec2 vIn;
flat out ivec3 vCell;       /* column, row; 1 — cut along a–d, + 2 — marked */
/* Is any of the corners of the cell marked or of the nodes next to them: 4 × 4 nodes, four at a time by the filter */
bool markAt(ivec2 cell){
  vec2 n = vec2(textureSize(uMarkT, 0));
  float m = 0.0;
  for (int k = 0; k < 4; k++) m += textureLod(uMarkT, vec2(cell + 2 * ivec2(k & 1, k >> 1)) / n, 0.0).r;
  return m > 0.1;
}
void main(){
  ivec2 cell; bool turned;
  ivec2 at = cellNode(cell, turned);
  vIn = vec2(at - cell); vCell = ivec3(cell, (turned ? 1 : 0) + (uMarks > 0.5 && markAt(cell) ? 2 : 0));
  gl_Position = uVP * vec4(texelFetch(uNodeP, at, 0).xyz, 1.0);
}
