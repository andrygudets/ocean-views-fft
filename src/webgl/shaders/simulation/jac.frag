uniform sampler2D uDisp1, uDisp2;
uniform sampler2DArray uWaves;   /* common/lighting.glsl */
uniform float uJT;                  /* foam birth Jacobian threshold (simulate.js, jFoam) */
uniform float uJacNrm, uJacDisp;   /* 1 — the middle cascade has working mip levels; 0 — take the coarse one only */
out vec4 frag;
/* Components of the smoothed Jacobian J = (1 - A)(1 - B) - C^2 on the coarse cascade tile, once per frame:
   A = λJxx, B = λJzz, C = λJxz, the sum of the coarse and the middle cascades. The cell centres coincide with the cells of the coarse
   cascade, its part is taken exactly; the middle cascade — from mip level LODJ at the same world point; the fine one (waves below 7 m) averages to zero over such a cell.
   Components are stored, not J itself: interpolating J would put its minima on the cell grid (~3.9 m),
   and the crest-top mask in foam.frag would tie foam birth to a regular lattice. */
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 u2 = tile2(gl_FragCoord.xy / vec2(textureSize(uWaves, 0).xy) * TILE1_M);
  vec4 n1 = texelFetch(uWaves, ivec3(ij, 0), 0), n2 = vec4(0.0);
  float c2 = 0.0;
  if (uJacNrm > 0.5) n2 = textureLod(uWaves, vec3(u2, 1.0), LODJ);
  if (uJacDisp > 0.5) c2 = textureLod(uDisp2, u2, LODJ).w;
  float c = texelFetch(uDisp1, ij, 0).w + c2;
  vec3 j = vec3(n1.z + n2.z, n1.w + n2.w, c);
  /* 4th channel — the breaking mask: the soft foam birth threshold (the same ramp as the white water). Its mip levels give the smooth field m of common/breakfield.glsl */
  frag = vec4(j, 1.0 - smoothstep(uJT - 0.15, uJT + 0.02, (1.0 - j.x) * (1.0 - j.y) - j.z * j.z));
}
