uniform sampler2D uA, uB;
uniform float uChop;
layout(location = 0) out vec4 oDisp;   /* -λDx, h, -λDz, λJxz   */
layout(location = 1) out vec4 oNrm;    /* sx, sz, λJxx, λJzz    */
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 A = texelFetch(uA, ij, 0);      /* h, Dx, Dz, sx       */
  vec4 B = texelFetch(uB, ij, 0);      /* sz, Jxx, Jzz, Jxz   */
  float l = uChop;
  oDisp = vec4(-l * A.y, A.x, -l * A.z, l * B.w);
  oNrm  = vec4(A.w, B.x, l * B.y, l * B.z);
}
