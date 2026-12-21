/* Общие функции шума. Хэши на целочисленной арифметике: без sin и дешевле него.
   Точность: координаты и клетки — highp (по умолчанию: шаг FP16 в сотнях метров — клетки сливаются), дробная
   часть, веса и значения — mediump (FP16 там, где драйвер его даёт): ошибка шума до 6 ступеней в фактуре,
   p99 ≤ 3 (numpy). Хэш переводится во float в highp и только потом понижается: 2^24 в FP16 не помещается.
   Клетка (x, y) хэшируется через qx = x·K1, qy = y·K2 (умножение uint по модулю 2^32); у соседней клетки q
   получается сложением: (x + 1)·K1 = qx + K1 — тот же результат побитно, без лишних умножений. */
const uint HK1 = 1597334673u, HK2 = 3812015801u, HK3 = 2798796415u;
mediump float hashQ(uint qx, uint qy){ return float(((qx ^ qy) * HK1) >> 8u) / 16777216.0; }
float hash21(vec2 p){
  uvec2 q = uvec2(ivec2(p)) * uvec2(HK1, HK2);
  return hashQ(q.x, q.y);
}
mediump float vnoise(vec2 p){
  vec2 i = floor(p); mediump vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  uvec2 q = uvec2(ivec2(i)) * uvec2(HK1, HK2), q1 = q + uvec2(HK1, HK2);
  mediump float a = hashQ(q.x, q.y), b = hashQ(q1.x, q.y);
  mediump float c = hashQ(q.x, q1.y), d = hashQ(q1.x, q1.y);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
/* value-шум и его градиент аналитически: vec3(значение, d/dx, d/dy) */
mediump vec3 vnoiseD(vec2 p){
  vec2 i = floor(p); mediump vec2 f = fract(p);
  mediump vec2 s = f * f * (3.0 - 2.0 * f), ds = 6.0 * f * (1.0 - f);
  uvec2 q = uvec2(ivec2(i)) * uvec2(HK1, HK2), q1 = q + uvec2(HK1, HK2);
  mediump float a = hashQ(q.x, q.y), b = hashQ(q1.x, q.y);
  mediump float c = hashQ(q.x, q1.y), d = hashQ(q1.x, q1.y);
  mediump float k = a - b - c + d;
  return vec3(a + (b - a) * s.x + (c - a) * s.y + k * s.x * s.y,
              ds.x * ((b - a) + k * s.y), ds.y * ((c - a) + k * s.x));
}
mediump float fbm(vec2 p){
  mediump float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++){ s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return s;
}
/* Хэши от целой клетки: при больших координатах клетка не теряет точности (float целые точны до 2^24). */
mediump vec2 hash22Q(uvec2 q){
  uint n = (q.x ^ q.y) * HK1;
  return vec2(uvec2(n, n * 48271u) >> 8u) / 16777216.0;
}
mediump vec2 hash22I(ivec2 c){ return hash22Q(uvec2(c) * uvec2(HK1, HK2)); }
mediump vec2 hash22(vec2 p){ return hash22I(ivec2(p)); }

/* Градиентный шум с целочисленным хэшем. Диапазон примерно -0,7..0,7. */
mediump vec2 ghashQ(uint qx, uint qy){
  uint n = (qx ^ qy) * HK1;
  /* два 12-битных куска одного произведения вместо второго умножения: статистика градиентов та же (numpy) */
  return vec2(float(n >> 20u), float((n >> 8u) & 4095u)) / 2047.5 - 1.0;
}
vec2 ghashI(ivec2 c){
  uvec2 q = uvec2(c) * uvec2(HK1, HK2);
  return ghashQ(q.x, q.y);
}
vec2 ghash(vec2 p){ return ghashI(ivec2(p));
}
mediump float gnoise(vec2 p){
  vec2 i = floor(p); mediump vec2 f = fract(p);
  mediump vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  uvec2 q = uvec2(ivec2(i)) * uvec2(HK1, HK2), q1 = q + uvec2(HK1, HK2);
  mediump float a = dot(ghashQ(q.x, q.y), f);
  mediump float b = dot(ghashQ(q1.x, q.y), f - vec2(1.0, 0.0));
  mediump float c = dot(ghashQ(q.x, q1.y), f - vec2(0.0, 1.0));
  mediump float d = dot(ghashQ(q1.x, q1.y), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
/* Градиентный шум и его градиент аналитически: vec3(значение, d/dx, d/dy); тот же хэш и сглаживание.
   gnoiseDI — в точке x + o, где o — целый сдвиг решётки: большой сдвиг (накопленный снос) не съедает точность x. */
mediump vec3 gnoiseDI(vec2 x, ivec2 o){
  vec2 i = floor(x); mediump vec2 f = x - i;
  ivec2 ci = ivec2(i) + o;
  mediump vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  mediump vec2 du = 30.0 * f * f * (f - 1.0) * (f - 1.0);
  uvec2 q = uvec2(ci) * uvec2(HK1, HK2), q1 = q + uvec2(HK1, HK2);
  mediump vec2 ga = ghashQ(q.x, q.y), gb = ghashQ(q1.x, q.y);
  mediump vec2 gc = ghashQ(q.x, q1.y), gd = ghashQ(q1.x, q1.y);
  mediump float a = dot(ga, f), b = dot(gb, f - vec2(1.0, 0.0));
  mediump float c = dot(gc, f - vec2(0.0, 1.0)), d = dot(gd, f - vec2(1.0, 1.0));
  mediump float k = a - b - c + d;
  mediump vec2 g = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd)
         + du * vec2(u.y * k + (b - a), u.x * k + (c - a));
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, g);
}
mediump vec3 gnoiseD(vec2 p){ return gnoiseDI(p, ivec2(0)); }

/* Периодический градиентный шум: решётка повторяется через period клеток, чтобы шум совпадал
   на краях плитки пены. */
vec2 ghashP(vec2 p, float period){
  uvec2 q = uvec2(ivec2(mod(p, period))) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  return vec2(uvec2(n, n * 48271u) >> 8u) / 8388608.0 - 1.0;
}
float gnoiseP(vec2 p, float period){
  vec2 i = floor(p); mediump vec2 f = fract(p);
  mediump vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(ghashP(i, period), f);
  float b = dot(ghashP(i + vec2(1.0, 0.0), period), f - vec2(1.0, 0.0));
  float c = dot(ghashP(i + vec2(0.0, 1.0), period), f - vec2(0.0, 1.0));
  float d = dot(ghashP(i + vec2(1.0, 1.0), period), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
/* Периодический value-шум: решётка повторяется через P клеток (P — целое), хэш тот же, что у vnoise.
   Для плитки дна (scene/floortex.frag): рисуется один раз, поэтому всё во float32 и без сложения соседей. */
float vnoiseP(vec2 p, float P){
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  uvec2 q = uvec2(ivec2(mod(i, P))) * uvec2(HK1, HK2), q1 = uvec2(ivec2(mod(i + 1.0, P))) * uvec2(HK1, HK2);
  float a = hashQ(q.x, q.y), b = hashQ(q1.x, q.y);
  float c = hashQ(q.x, q1.y), d = hashQ(q1.x, q1.y);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
/* fbm из vnoiseP: три октавы, частота ровно вдвое — каждая октава повторяется с тем же периодом */
float fbmP(vec2 p, float P){
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++){ s += a * vnoiseP(p, P); p = p * 2.0 + 11.7; P *= 2.0; a *= 0.5; }
  return s;
}

/* Объёмный value-шум с целочисленным хэшем: для рваных прядей тумана брызг. Диапазон 0..1. */
float hash31(vec3 p){
  uvec3 q = uvec3(ivec3(p)) * uvec3(HK1, HK2, HK3);
  return float(((q.x ^ q.y ^ q.z) * HK1) >> 8u) / 16777216.0;
}
mediump float hashQ3(uint x, uint y, uint z){ return float(((x ^ y ^ z) * HK1) >> 8u) / 16777216.0; }
mediump float vnoise3(vec3 p){
  vec3 i = floor(p); mediump vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  uvec3 q = uvec3(ivec3(i)) * uvec3(HK1, HK2, HK3), r = q + uvec3(HK1, HK2, HK3);
  mediump float a = hashQ3(q.x, q.y, q.z), b = hashQ3(r.x, q.y, q.z);
  mediump float c = hashQ3(q.x, r.y, q.z), d = hashQ3(r.x, r.y, q.z);
  mediump float e = hashQ3(q.x, q.y, r.z), g = hashQ3(r.x, q.y, r.z);
  mediump float h = hashQ3(q.x, r.y, r.z), k = hashQ3(r.x, r.y, r.z);
  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);
}
