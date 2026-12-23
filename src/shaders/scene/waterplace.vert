/* The mesh of the water drawn first, light: which cell and triangle of it a pixel sees (js/scene/render.js, waterOnScreen) */
uniform mat4 uVP;
out vec2 vIn;
flat out ivec3 vCell;
void main(){
  ivec2 cell; bool turned;
  ivec2 at = cellNode(cell, turned);
  vIn = vec2(at - cell); vCell = ivec3(cell, turned ? 1 : 0);
  gl_Position = uVP * vec4(texelFetch(uNodeP, at, 0).xyz, 1.0);
}
