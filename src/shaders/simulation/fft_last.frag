const int N = 256;
uniform sampler2D uIn0, uIn1;              /* атлас 2N x N после предпоследнего прохода */
uniform float uChop;
layout(location = 0) out vec4 oDisp1;      /* -λDx, h, -λDz, λJxz  — крупный каскад */
layout(location = 1) out vec4 oNrm1;       /* sx, sz, λJxx, λJzz   */
layout(location = 2) out vec4 oDisp2;      /* то же для мелкого каскада */
layout(location = 3) out vec4 oNrm2;

/* Сборка: смещение, наклоны, якобиан из двух комплексных пар A = (h, Dx, Dz, sx), B = (sz, Jxx, Jzz, Jxz) */
void comb(vec4 A, vec4 B, out vec4 d, out vec4 n){
  float l = uChop;
  d = vec4(-l * A.y, A.x, -l * A.z, l * B.w);
  n = vec4(A.w, B.x, l * B.y, l * B.z);
}

/* Последний проход FFT вдоль Z (ступень N) со сборкой: окно N x N, каждый фрагмент считает бабочку
   для обоих каскадов (читает обе половины атласа) и пишет 4 цели. Отдельного прохода сборки нет. */
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy);
  int base = fftBase(ij.y, N);
  vec2 w1, w2, w3;
  fftTw(ij.y, N, w1, w2, w3);
  ivec2 st = ivec2(0, N / 4);
  ivec2 p = ivec2(ij.x, base), r = ivec2(ij.x + N, base);
  vec4 A1 = fftB(texelFetch(uIn0, p, 0), texelFetch(uIn0, p + st, 0),
                 texelFetch(uIn0, p + 2 * st, 0), texelFetch(uIn0, p + 3 * st, 0), w1, w2, w3);
  vec4 B1 = fftB(texelFetch(uIn1, p, 0), texelFetch(uIn1, p + st, 0),
                 texelFetch(uIn1, p + 2 * st, 0), texelFetch(uIn1, p + 3 * st, 0), w1, w2, w3);
  vec4 A2 = fftB(texelFetch(uIn0, r, 0), texelFetch(uIn0, r + st, 0),
                 texelFetch(uIn0, r + 2 * st, 0), texelFetch(uIn0, r + 3 * st, 0), w1, w2, w3);
  vec4 B2 = fftB(texelFetch(uIn1, r, 0), texelFetch(uIn1, r + st, 0),
                 texelFetch(uIn1, r + 2 * st, 0), texelFetch(uIn1, r + 3 * st, 0), w1, w2, w3);
  comb(A1, B1, oDisp1, oNrm1);
  comb(A2, B2, oDisp2, oNrm2);
}
