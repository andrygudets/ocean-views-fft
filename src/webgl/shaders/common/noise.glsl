/* Shared noise functions. Hashes use integer arithmetic: no sin and cheaper than it.
   Precision: coordinates and cells — highp (default: FP16 step in hundreds of metres — cells merge), fractional
   part, weights and values — mediump (FP16 where the driver gives it): noise error up to 6 levels in the texture,
   p99 ≤ 3 (numpy). The hash is converted to float in highp and only then reduced: 2^24 does not fit in FP16.
   Cell (x, y) is hashed through qx = x·K1, qy = y·K2 (uint multiplication modulo 2^32); for a neighbouring cell q
   comes by addition: (x + 1)·K1 = qx + K1 — the same bit-exact result, without extra multiplications. */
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
/* value noise and its gradient analytically: vec3(value, d/dx, d/dy) */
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
/* Hashes from an integer cell: at large coordinates the cell loses no precision (float integers are exact up to 2^24). */
mediump vec2 hash22Q(uvec2 q){
  uint n = (q.x ^ q.y) * HK1;
  return vec2(uvec2(n, n * 48271u) >> 8u) / 16777216.0;
}
mediump vec2 hash22I(ivec2 c){ return hash22Q(uvec2(c) * uvec2(HK1, HK2)); }
mediump vec2 hash22(vec2 p){ return hash22I(ivec2(p)); }

/* Gradient noise with an integer hash. Range about -0.7..0.7. */
mediump vec2 ghashQ(uint qx, uint qy){
  uint n = (qx ^ qy) * HK1;
  /* two 12-bit pieces of one product instead of a second multiplication: the gradient statistics are the same (numpy) */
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
/* Gradient noise and its gradient analytically: vec3(value, d/dx, d/dy); the same hash and smoothing.
   gnoiseDI — at point x + o, where o is an integer lattice shift: a large shift (accumulated drift) does not eat the precision of x. */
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

/* Periodic gradient noise: the lattice repeats every period cells so that the noise matches
   at the edges of the foam tile. */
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
/* Periodic value noise: the lattice repeats every P cells (P is an integer), the same hash as vnoise.
   For the floor tile (scene/floortex.frag): drawn once, so everything is in float32 and without adding neighbours. */
float vnoiseP(vec2 p, float P){
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  uvec2 q = uvec2(ivec2(mod(i, P))) * uvec2(HK1, HK2), q1 = uvec2(ivec2(mod(i + 1.0, P))) * uvec2(HK1, HK2);
  float a = hashQ(q.x, q.y), b = hashQ(q1.x, q.y);
  float c = hashQ(q.x, q1.y), d = hashQ(q1.x, q1.y);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
/* fbm from vnoiseP: three octaves, frequency exactly doubled — each octave repeats with the same period */
float fbmP(vec2 p, float P){
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++){ s += a * vnoiseP(p, P); p = p * 2.0 + 11.7; P *= 2.0; a *= 0.5; }
  return s;
}

/* 3D value noise with an integer hash: for ragged spray fog strands. Range 0..1. */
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
/* vnoise3 from its values laid ready (webgl/scene/programs.js): one fetch in place of eight hashes, for what goes along a ray step by step. It repeats after 64 cells. The filter of the card mixes the corners, the weights stay smooth */
uniform mediump sampler3D uMistT;
float mistNoise(vec3 p){
  vec3 i = floor(p), f = p - i;
  float n = float(textureSize(uMistT, 0).x);
  return textureLod(uMistT, (i - n * floor(i / n) + f * f * (3.0 - 2.0 * f) + 0.5) / n, 0.0).r;
}
/* Gradient noise with its gradient from a tile, one fetch in place of the hashes: xyz — value, −1…1, slope over p; l — mip level. It repeats after 64 cells */
/* The tile of gradient noise and its gradient (scene/noisetile.frag). 1 — it is read from the layer over the ripples, where a copy of it lies: the water over the screen saves a sampler so (webgl/scene/programs.js) */
#define NOISE_LAYER 0
#if NOISE_LAYER
uniform sampler2DArray uRipM;
#define noiseAt(p, l) textureLod(uRipM, vec3(p, 4.0), l)
#define NOISE_SIDE textureSize(uRipM, 0).x
#else
uniform sampler2D uNoiseT;
#define noiseAt(p, l) textureLod(uNoiseT, p, l)
#define NOISE_SIDE textureSize(uNoiseT, 0).x
#endif
vec3 fnoiseDL(vec2 p, float l){
  vec3 t = noiseAt(p / 64.0, max(l, 0.0)).rgb - 0.5;
  return vec3(2.0 * t.x, 6.0 * t.yz);
}