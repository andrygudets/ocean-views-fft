uniform sampler2D uDisp1, uNrm1, uDisp2, uNrm2;
uniform float uL1, uL2;
uniform float uJacNrm, uJacDisp;   /* 1 — the fine cascade has working mip levels; 0 — take the coarse one only */
out vec4 frag;
/* Components of the smoothed Jacobian J = (1 - A)(1 - B) - C^2 on the coarse cascade tile, once per frame:
   A = λJxx, B = λJzz, C = λJxz, the sum of both cascades. The cell centres coincide with the cells of the coarse
   cascade, its part is taken exactly; the fine cascade — from mip level LODJ at the same world point (ripples do not count).
   Components are stored, not J itself: interpolating J would put its minima on the cell grid (~3.9 m),
   and the crest-top mask in foam.frag would tie foam birth to a regular lattice. */
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 u2 = gl_FragCoord.xy / vec2(textureSize(uNrm1, 0)) * (uL1 / uL2);
  vec4 n1 = texelFetch(uNrm1, ij, 0), n2 = vec4(0.0);
  float c2 = 0.0;
  if (uJacNrm > 0.5) n2 = textureLod(uNrm2, u2, LODJ);
  if (uJacDisp > 0.5) c2 = textureLod(uDisp2, u2, LODJ).w;
  float c = texelFetch(uDisp1, ij, 0).w + c2;
  frag = vec4(n1.z + n2.z, n1.w + n2.w, c, 0.0);
}
