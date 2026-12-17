uniform sampler2D uA, uB, uFoamPrev;
uniform float uChop, uDt, uJInj, uDecay;
layout(location = 0) out vec4 oDisp;   /* -λDx, h, -λDz, λJxz   */
layout(location = 1) out vec4 oNrm;    /* sx, sz, λJxx, λJzz    */
layout(location = 2) out vec4 oFoam;   /* накопленная пена      */
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 A = texelFetch(uA, ij, 0);      /* h, Dx, Dz, sx       */
  vec4 B = texelFetch(uB, ij, 0);      /* sz, Jxx, Jzz, Jxz   */
  float l = uChop;
  oDisp = vec4(-l * A.y, A.x, -l * A.z, l * B.w);
  oNrm  = vec4(A.w, B.x, l * B.y, l * B.z);
  float J = (1.0 - l * B.y) * (1.0 - l * B.z) - l * l * B.w * B.w;
  float inj = 1.0 - smoothstep(uJInj - 0.12, uJInj + 0.02, J);
  float prev = texelFetch(uFoamPrev, ij, 0).r;
  oFoam = vec4(max(prev * exp(-uDt * uDecay), inj), 0.0, 0.0, 1.0);
}
