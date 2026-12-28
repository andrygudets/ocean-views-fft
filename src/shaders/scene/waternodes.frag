/* The nodes of the mesh in one texture for the water over the screen: five panels of uNodesW — place and height of the floor; rest point and shift of the lip; metres of the reflected and of the refracted ray
   between which an object may be met; colour of the haze and what of the floor is seen; the same as water.vert gives the triangles. The last one,
   only where there is plankton — the logarithm of its density in the upper metres (plkField): its clouds are far larger than a cell, and in every pixel they cost 0.2–0.7 ms more at 2880×1620 */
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
  if (k == 4){   /* noise finer than the cells is filtered out by the longer step to the next node */
    vec2 x = texelFetch(uNodeR, at, 0).xy, u = x - texelFetch(uNodeR, ivec2(at.x + (at.x > 0 ? -1 : 1), at.y), 0).xy, v = x - texelFetch(uNodeR, ivec2(at.x, at.y + (at.y > 0 ? -1 : 1)), 0).xy;
    frag = vec4(log(plkField(x, 1.0, 0.25 * max(length(u), length(v)))), 0.0, 0.0, 0.0);
    return;
  }
  vec3 p = texelFetch(uNodeP, at, 0).xyz;
  frag = vec4(nodeHaze(p - uCam), uBottom > 0.5 && uCam.y > p.y ? texelFetch(uNodeT, at, 0).z : 0.0);
}
