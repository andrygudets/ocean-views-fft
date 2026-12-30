const int N = 256;
uniform sampler2D uIn0, uIn1;              /* 3N x N atlas after the second-to-last pass */
uniform float uChop;
uniform int uCas;                          /* cascade 0…2 */
layout(location = 0) out vec4 oDisp;       /* -λDx, h, -λDz, λJxz */
layout(location = 1) out vec4 oNrm;        /* sx, sz, λJxx, λJzz   */
layout(location = 2) out vec4 oAux;        /* λJxz, h — a copy of two channels in 16 bits: cheap to filter in every water pixel */

/* Assembly: displacement, slopes, Jacobian from two complex pairs A = (h, Dx, Dz, Jxz), B = (sx, sz, Jxx, Jzz) */
void comb(vec4 A, vec4 B, out vec4 d, out vec4 n){
  float l = uChop;
  d = vec4(-l * A.y, A.x, -l * A.z, l * A.w);
  n = vec4(B.x, B.y, l * B.z, l * B.w);
}

/* Last FFT pass along Z (radix N) with the assembly: an N x N window per cascade, 3 targets (WebGL2 promises
   no more than 4 targets, three cascades in one pass would need 9). There is no separate assembly pass. */
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy);
  int base = fftBase(ij.y, N);
  vec2 w1, w2, w3;
  fftTw(ij.y, N, w1, w2, w3);
  ivec2 st = ivec2(0, N / 4);
  ivec2 p = ivec2(ij.x + uCas * N, base);
  vec4 A1 = fftB(texelFetch(uIn0, p, 0), texelFetch(uIn0, p + st, 0),
                 texelFetch(uIn0, p + 2 * st, 0), texelFetch(uIn0, p + 3 * st, 0), w1, w2, w3);
  vec4 B1 = fftB(texelFetch(uIn1, p, 0), texelFetch(uIn1, p + st, 0),
                 texelFetch(uIn1, p + 2 * st, 0), texelFetch(uIn1, p + 3 * st, 0), w1, w2, w3);
  comb(A1, B1, oDisp, oNrm);
  oAux = vec4(oDisp.w, oDisp.y, 0.0, 0.0);
}
