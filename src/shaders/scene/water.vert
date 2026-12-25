uniform mat4 uVP;
uniform vec2 uGrid;                          /* columns and rows of the mesh, js/scene/radial.js */
uniform highp sampler2D uNodeR, uNodeT;   /* the map of the nodes (scene/nodes.frag): rest point, refracted ray; place — common/meshcell.glsl */
uniform sampler2D uJac;
uniform float uL1, uBreak;
out vec3 vWorld;
out vec2 vRest;
out vec2 vLip;                               /* horizontal shift of the lip, m */
out float vBreak;
out float vFloorY;                           /* height of the floor under the vertex, m (if the floor is on) */
/* What is worth looking for under the water is known here, at the vertices, and not anew in every pixel: a cell is ~23 × 4 pixels, and depth, angle and light change
   slowly over it. vSee — what of the floor is seen from above: 0 — nothing, 1 — its even tone, 2 — its pattern too (scene/nodes.frag) */
out float vSee;
out vec4 vLook;                              /* objects near the reflected (xy) and the refracted (zw) ray (scene/mirror.frag): from and to, m; from > to — none */
out vec3 vHaze;                              /* colour of the clear-air haze: the sky at the horizon in the direction of the view, at the nadir — aside of the sun; it changes only with the azimuth */
uniform float uObjOn;
uniform highp sampler2D uNodeO;
uniform vec3 uCam;

void main(){
  ivec2 cell; bool turned;
  ivec2 at = cellNode(cell, turned);
  vec4 place = texelFetch(uNodeP, at, 0), rest = texelFetch(uNodeR, at, 0), ray = texelFetch(uNodeT, at, 0);
  vWorld = place.xyz; vFloorY = place.w;
  vRest = rest.xy; vLip = rest.zw;
  vBreak = uBreak * breakAmp(uJac, vRest / uL1);
  gl_Position = uVP * vec4(vWorld, 1.0);
  vHaze = nodeHaze(vWorld - uCam);

  vSee = uBottom > 0.5 && uCam.y > vWorld.y ? ray.z : 0.0;
  vLook = nodeLook(uNodeO, at, uGrid, uObjOn);
}
