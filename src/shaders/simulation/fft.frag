const int N = 256;
uniform sampler2D uIn0, uIn1;
uniform int uHoriz, uSub;                  /* направление прохода; uSub — длина ступени s */
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
/* Средний проход FFT по атласу 2N x N: оба каскада рядом, каскад — по половине x.
   Вдоль X индекс свой в половине (x mod N), вдоль Z — y. */
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy);
  int c0 = (ij.x / N) * N;                 /* начало половины своего каскада */
  int idx = (uHoriz == 1) ? ij.x - c0 : ij.y;
  int base = fftBase(idx, uSub);
  vec2 w1, w2, w3;
  fftTw(idx, uSub, w1, w2, w3);
  ivec2 p0 = (uHoriz == 1) ? ivec2(c0 + base, ij.y) : ivec2(ij.x, base);
  ivec2 st = (uHoriz == 1) ? ivec2(N / 4, 0) : ivec2(0, N / 4);
  o0 = fftB(texelFetch(uIn0, p0, 0), texelFetch(uIn0, p0 + st, 0),
            texelFetch(uIn0, p0 + 2 * st, 0), texelFetch(uIn0, p0 + 3 * st, 0), w1, w2, w3);
  o1 = fftB(texelFetch(uIn1, p0, 0), texelFetch(uIn1, p0 + st, 0),
            texelFetch(uIn1, p0 + 2 * st, 0), texelFetch(uIn1, p0 + 3 * st, 0), w1, w2, w3);
}
