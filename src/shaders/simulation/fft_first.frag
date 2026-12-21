uniform sampler2D uH0;                     /* начальный спектр обоих каскадов, атлас 2N x N */
/* Время и снос — целыми, чтобы фаза не теряла точности за долгий сеанс: частоты волн округлены к кратным
   2π/4096 с, время — тики 1/4096 с по модулю 2^24 (период 4096 с), снос течением D — доля плитки × 2^24.
   Фаза = 2π · (n·t mod 2^24) / 2^24 точно: умножение uint идёт по модулю 2^32, а 2^24 его делит. */
uniform uint uTimeQ;
uniform uvec2 uDriftQ1, uDriftQ2;          /* D по модулю плитки каскада 1 и 2, в долях плитки × 2^24 */
uniform vec2 uLs;                          /* размеры плиток каскадов, м */
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;

/* Сдвиг спектра по времени и упаковка 8 действительных полей в 4 комплексных — для своего входа ij
   (индекс в половине атласа) и плитки L. */
void timePack(vec4 h0, ivec2 ij, float L, uvec2 dq, out vec4 A, out vec4 B){
  vec2 K = kvecL(ij, L);
  float k = length(K);
  uint nw = uint(floor(omega(k) * (4096.0 / 6.283185307179586) + 0.5));   /* частота в долях 2π/4096 с */
  float ph = float((nw * uTimeQ) & 0xFFFFFFu) * (6.283185307179586 / 16777216.0);
  vec2 e = vec2(cos(ph), sin(ph));
  vec2 h = cmul(h0.xy, vec2(e.x, -e.y)) + cmul(h0.zw, e);   /* exp(-iωt): волна бежит по K, то есть по ветру */
  /* Поверхностное течение несёт и волны (доплеровский сдвиг ω + K·u): всё поле сдвигается на накопленный снос D
     (тот же, что у пены и ряби, simulate.js), множитель exp(-iK·D). Без него пена и рябь, которые едут на течении,
     скользили бы по волнам. Смещения, наклоны и якобиан ниже линейны по h, поэтому множителя на h достаточно.
     Знак проверен в numpy: сдвиг по ветру. */
  ivec2 mk = ivec2(ij.x < N / 2 ? ij.x : ij.x - N, ij.y < N / 2 ? ij.y : ij.y - N);   /* K = 2π·mk / L */
  float pd = float((uint(mk.x) * dq.x + uint(mk.y) * dq.y) & 0xFFFFFFu) * (6.283185307179586 / 16777216.0);   /* K·D */
  h = cmul(h, vec2(cos(pd), -sin(pd)));
  float ik = (k > 1e-6) ? 1.0 / k : 0.0;
  vec2 ih = imul(h);
  vec2 dx  = ih * (-K.x * ik);
  vec2 dz  = ih * (-K.y * ik);
  vec2 sx  = ih * K.x;
  vec2 sz  = ih * K.y;
  vec2 jxx = h * (K.x * K.x * ik);
  vec2 jzz = h * (K.y * K.y * ik);
  vec2 jxz = h * (K.x * K.y * ik);
  /* A — смещения и λJxz (точность: смещения в мм вблизи камеры), B — наклоны и якобиан (хватает 16 бит) */
  A = vec4(h  + imul(dx),  dz  + imul(jxz));
  B = vec4(sx + imul(sz),  jxx + imul(jzz));
}

/* Первый проход FFT вдоль X (ступень 4) со сдвигом по времени: каждый из 4 входов бабочки
   берётся из h0 и сдвигается по времени по своему волновому вектору. Отдельного прохода времени нет. */
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy);
  int c0 = (ij.x / N) * N;                 /* начало половины своего каскада */
  float L = (c0 == 0) ? uLs.x : uLs.y;
  uvec2 dq = (c0 == 0) ? uDriftQ1 : uDriftQ2;
  int idx = ij.x - c0;
  int base = fftBase(idx, 4);
  vec2 w1, w2, w3;
  fftTw(idx, 4, w1, w2, w3);
  vec4 A[4], B[4];
  for (int m = 0; m < 4; m++){
    ivec2 li = ivec2(base + m * (N / 4), ij.y);   /* свой индекс входа в половине */
    timePack(texelFetch(uH0, ivec2(c0 + li.x, li.y), 0), li, L, dq, A[m], B[m]);
  }
  o0 = fftB(A[0], A[1], A[2], A[3], w1, w2, w3);
  o1 = fftB(B[0], B[1], B[2], B[3], w1, w2, w3);
}
