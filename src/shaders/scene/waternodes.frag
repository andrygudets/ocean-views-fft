/* The nodes of the mesh in one texture for the water over the screen: four panels of uNodesW — place and height of the floor; rest point and shift of the lip; metres of the reflected and of the refracted ray
   between which an object may be met; colour of the haze and how noticeable the floor is. The same as water.vert gives the triangles */
uniform vec2 uGrid;
uniform vec3 uCam;
uniform float uObjOn, uNodesW;
uniform highp sampler2D uNodeP, uNodeR, uNodeT, uNodeO;
out vec4 frag;
void main(){
  ivec2 at = ivec2(gl_FragCoord.xy);
  int w = int(uNodesW), k = at.x / w;
  at.x -= k * w;
  if (k == 0){ frag = texelFetch(uNodeP, at, 0); return; }
  if (k == 1){ frag = texelFetch(uNodeR, at, 0); return; }
  if (k == 2){ frag = nodeLook(uNodeO, at, uGrid, uObjOn); return; }
  vec3 p = texelFetch(uNodeP, at, 0).xyz;
  frag = vec4(nodeHaze(p - uCam), uBottom > 0.5 && uCam.y > p.y ? texelFetch(uNodeT, at, 0).z : 0.0);
}
