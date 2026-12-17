/* Общие функции шума. Хэши на целочисленной арифметике: без sin и дешевле него. */
float hash21(vec2 p){
  uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  return float(n >> 8u) / 16777216.0;
}
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
/* value-шум и его градиент аналитически: vec3(значение, d/dx, d/dy) */
vec3 vnoiseD(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 s = f * f * (3.0 - 2.0 * f), ds = 6.0 * f * (1.0 - f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  float k = a - b - c + d;
  return vec3(a + (b - a) * s.x + (c - a) * s.y + k * s.x * s.y,
              ds.x * ((b - a) + k * s.y), ds.y * ((c - a) + k * s.x));
}
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++){ s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return s;
}
vec2 hash22(vec2 p){
  uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  return vec2(uvec2(n, n * 48271u) >> 8u) / 16777216.0;
}

/* Градиентный шум с целочисленным хэшем. Диапазон примерно -0,7..0,7. */
vec2 ghash(vec2 p){
  uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  return vec2(uvec2(n, n * 48271u) >> 8u) / 8388608.0 - 1.0;
}
float gnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(ghash(i), f);
  float b = dot(ghash(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(ghash(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(ghash(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
/* Градиентный шум и его градиент аналитически: vec3(значение, d/dx, d/dy); тот же хэш и сглаживание */
vec3 gnoiseD(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f - 1.0) * (f - 1.0);
  vec2 ga = ghash(i), gb = ghash(i + vec2(1.0, 0.0));
  vec2 gc = ghash(i + vec2(0.0, 1.0)), gd = ghash(i + vec2(1.0, 1.0));
  float a = dot(ga, f), b = dot(gb, f - vec2(1.0, 0.0));
  float c = dot(gc, f - vec2(0.0, 1.0)), d = dot(gd, f - vec2(1.0, 1.0));
  float k = a - b - c + d;
  vec2 g = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd)
         + du * vec2(u.y * k + (b - a), u.x * k + (c - a));
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, g);
}

/* Периодический градиентный шум: решётка повторяется через period клеток, чтобы шум совпадал
   на краях плитки пены. */
vec2 ghashP(vec2 p, float period){
  uvec2 q = uvec2(ivec2(mod(p, period))) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  return vec2(uvec2(n, n * 48271u) >> 8u) / 8388608.0 - 1.0;
}
float gnoiseP(vec2 p, float period){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(ghashP(i, period), f);
  float b = dot(ghashP(i + vec2(1.0, 0.0), period), f - vec2(1.0, 0.0));
  float c = dot(ghashP(i + vec2(0.0, 1.0), period), f - vec2(0.0, 1.0));
  float d = dot(ghashP(i + vec2(1.0, 1.0), period), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

/* Объёмный value-шум с целочисленным хэшем: для рваных прядей тумана брызг. Диапазон 0..1. */
float hash31(vec3 p){
  uvec3 q = uvec3(ivec3(p)) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = (q.x ^ q.y ^ q.z) * 1597334673u;
  return float(n >> 8u) / 16777216.0;
}
float vnoise3(vec3 p){
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash31(i),                   b = hash31(i + vec3(1.0, 0.0, 0.0));
  float c = hash31(i + vec3(0.0, 1.0, 0.0)), d = hash31(i + vec3(1.0, 1.0, 0.0));
  float e = hash31(i + vec3(0.0, 0.0, 1.0)), g = hash31(i + vec3(1.0, 0.0, 1.0));
  float h = hash31(i + vec3(0.0, 1.0, 1.0)), k = hash31(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);
}
