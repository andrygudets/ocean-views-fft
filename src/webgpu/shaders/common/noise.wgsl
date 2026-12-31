/* Shared noise functions. Hashes use integer arithmetic: no sin and cheaper than it.
   Precision: coordinates and cells — highp (default: FP16 step in hundreds of metres — cells merge), fractional
   part, weights and values — mediump (FP16 where the driver gives it): noise error up to 6 levels in the texture,
   p99 ≤ 3 (numpy). The hash is converted to float in highp and only then reduced: 2^24 does not fit in FP16.
   Cell (x, y) is hashed through qx = x·K1, qy = y·K2 (uint multiplication modulo 2^32); for a neighbouring cell q
   comes by addition: (x + 1)·K1 = qx + K1 — the same bit-exact result, without extra multiplications. */
const HK1: u32 = 1597334673u; const HK2: u32 = 3812015801u; const HK3: u32 = 2798796415u;
fn hashQ(qx: u32, qy: u32) -> f32 { return f32(((qx ^ qy) * HK1) >> 8u) / 16777216.0; }
fn hash21(p: vec2f) -> f32 {
  let q = vec2u(vec2i(p)) * vec2u(HK1, HK2);
  return hashQ(q.x, q.y);
}
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); var f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  let q = vec2u(vec2i(i)) * vec2u(HK1, HK2); let q1 = q + vec2u(HK1, HK2);
  let a = hashQ(q.x, q.y); let b = hashQ(q1.x, q.y);
  let c = hashQ(q.x, q1.y); let d = hashQ(q1.x, q1.y);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
/* value noise and its gradient analytically: vec3(value, d/dx, d/dy) */
fn vnoiseD(p: vec2f) -> vec3f {
  let i = floor(p); let f = fract(p);
  let s = f * f * (3.0 - 2.0 * f); let ds = 6.0 * f * (1.0 - f);
  let q = vec2u(vec2i(i)) * vec2u(HK1, HK2); let q1 = q + vec2u(HK1, HK2);
  let a = hashQ(q.x, q.y); let b = hashQ(q1.x, q.y);
  let c = hashQ(q.x, q1.y); let d = hashQ(q1.x, q1.y);
  let k = a - b - c + d;
  return vec3f(a + (b - a) * s.x + (c - a) * s.y + k * s.x * s.y,
              ds.x * ((b - a) + k * s.y), ds.y * ((c - a) + k * s.x));
}
fn fbm(p0: vec2f) -> f32 {
  var p = p0;
  var s = 0.0; var a = 0.5;
  for (var i = 0; i < 3; i++){ s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return s;
}
/* Hashes from an integer cell: at large coordinates the cell loses no precision (float integers are exact up to 2^24). */
fn hash22Q(q: vec2u) -> vec2f {
  let n: u32 = (q.x ^ q.y) * HK1;
  return vec2f(vec2u(n, n * 48271u) >> vec2u(8u)) / 16777216.0;
}
fn hash22I(c: vec2i) -> vec2f { return hash22Q(vec2u(c) * vec2u(HK1, HK2)); }
fn hash22(p: vec2f) -> vec2f { return hash22I(vec2i(p)); }

/* Gradient noise with an integer hash. Range about -0.7..0.7. */
fn ghashQ(qx: u32, qy: u32) -> vec2f {
  let n: u32 = (qx ^ qy) * HK1;
  /* two 12-bit pieces of one product instead of a second multiplication: the gradient statistics are the same (numpy) */
  return vec2f(f32(n >> 20u), f32((n >> 8u) & 4095u)) / 2047.5 - 1.0;
}
fn ghashI(c: vec2i) -> vec2f {
  let q = vec2u(c) * vec2u(HK1, HK2);
  return ghashQ(q.x, q.y);
}
fn ghash(p: vec2f) -> vec2f { return ghashI(vec2i(p));
}
fn gnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let q = vec2u(vec2i(i)) * vec2u(HK1, HK2); let q1 = q + vec2u(HK1, HK2);
  let a = dot(ghashQ(q.x, q.y), f);
  let b = dot(ghashQ(q1.x, q.y), f - vec2f(1.0, 0.0));
  let c = dot(ghashQ(q.x, q1.y), f - vec2f(0.0, 1.0));
  let d = dot(ghashQ(q1.x, q1.y), f - vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
/* Gradient noise and its gradient analytically: vec3(value, d/dx, d/dy); the same hash and smoothing.
   gnoiseDI — at point x + o, where o is an integer lattice shift: a large shift (accumulated drift) does not eat the precision of x. */
fn gnoiseDI(x: vec2f, o: vec2i) -> vec3f {
  let i = floor(x); let f = x - i;
  let ci = vec2i(i) + o;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let du = 30.0 * f * f * (f - 1.0) * (f - 1.0);
  let q = vec2u(ci) * vec2u(HK1, HK2); let q1 = q + vec2u(HK1, HK2);
  let ga = ghashQ(q.x, q.y); let gb = ghashQ(q1.x, q.y);
  let gc = ghashQ(q.x, q1.y); let gd = ghashQ(q1.x, q1.y);
  let a = dot(ga, f); let b = dot(gb, f - vec2f(1.0, 0.0));
  let c = dot(gc, f - vec2f(0.0, 1.0)); let d = dot(gd, f - vec2f(1.0, 1.0));
  let k = a - b - c + d;
  let g = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd)
         + du * vec2f(u.y * k + (b - a), u.x * k + (c - a));
  return vec3f(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, g);
}
fn gnoiseD(p: vec2f) -> vec3f { return gnoiseDI(p, vec2i(0)); }

/* Periodic gradient noise: the lattice repeats every period cells so that the noise matches
   at the edges of the foam tile. */
fn ghashP(p: vec2f, period: f32) -> vec2f {
  let q = vec2u(vec2i(mod2(p, vec2f(period)))) * vec2u(1597334673u, 3812015801u);
  let n = (q.x ^ q.y) * 1597334673u;
  return vec2f(vec2u(n, n * 48271u) >> vec2u(8u)) / 8388608.0 - 1.0;
}
fn gnoiseP(p: vec2f, period: f32) -> f32 {
  let i = floor(p); let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(ghashP(i, period), f);
  let b = dot(ghashP(i + vec2f(1.0, 0.0), period), f - vec2f(1.0, 0.0));
  let c = dot(ghashP(i + vec2f(0.0, 1.0), period), f - vec2f(0.0, 1.0));
  let d = dot(ghashP(i + vec2f(1.0, 1.0), period), f - vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
/* Periodic value noise: the lattice repeats every P cells (P is an integer), the same hash as vnoise.
   For the floor tile (scene/floortex.frag): drawn once, so everything is in float32 and without adding neighbours. */
fn vnoiseP(p: vec2f, P: f32) -> f32 {
  let i = floor(p); var f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  let q = vec2u(vec2i(mod2(i, vec2f(P)))) * vec2u(HK1, HK2); let q1 = vec2u(vec2i(mod2(i + 1.0, vec2f(P)))) * vec2u(HK1, HK2);
  let a = hashQ(q.x, q.y); let b = hashQ(q1.x, q.y);
  let c = hashQ(q.x, q1.y); let d = hashQ(q1.x, q1.y);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
/* fbm from vnoiseP: three octaves, frequency exactly doubled — each octave repeats with the same period */
fn fbmP(p0: vec2f, P0: f32) -> f32 {
  var p = p0; var P = P0;
  var s = 0.0; var a = 0.5;
  for (var i = 0; i < 3; i++){ s += a * vnoiseP(p, P); p = p * 2.0 + 11.7; P *= 2.0; a *= 0.5; }
  return s;
}

/* 3D value noise with an integer hash: for ragged spray fog strands. Range 0..1. */
fn hash31(p: vec3f) -> f32 {
  let q = vec3u(vec3i(p)) * vec3u(HK1, HK2, HK3);
  return f32((((q.x ^ q.y) ^ q.z) * HK1) >> 8u) / 16777216.0;
}
fn hashQ3(x: u32, y: u32, z: u32) -> f32 { return f32((((x ^ y) ^ z) * HK1) >> 8u) / 16777216.0; }
fn vnoise3(p: vec3f) -> f32 {
  let i = floor(p); var f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  let q = vec3u(vec3i(i)) * vec3u(HK1, HK2, HK3); let r = q + vec3u(HK1, HK2, HK3);
  let a = hashQ3(q.x, q.y, q.z); let b = hashQ3(r.x, q.y, q.z);
  let c = hashQ3(q.x, r.y, q.z); let d = hashQ3(r.x, r.y, q.z);
  let e = hashQ3(q.x, q.y, r.z); let g = hashQ3(r.x, q.y, r.z);
  let h = hashQ3(q.x, r.y, r.z); let k = hashQ3(r.x, r.y, r.z);
  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);
}
/* Gradient noise with its gradient from a tile, one fetch in place of the hashes: xyz — value, −1…1, slope over p; l — mip level. It repeats after 64 cells */
/* The tile of gradient noise and its gradient (scene/noisetile.wgsl). 1 — it is read from the layer over the ripples, where a copy of it lies: the water over the screen saves a sampler so (webgl/scene/programs.js) */

/* vnoise3 from its values laid ready (mistT, scene/frame.js): one fetch in place of eight hashes, for what goes along a ray step by step. It repeats after 64 cells. The filter of the card mixes the corners, the weights stay smooth */
fn mistNoise(p: vec3f) -> f32 {
  let i = floor(p); let f = p - i; let n = f32(textureDimensions(mistT).x);
  return textureSampleLevel(mistT, wrapS, (i - n * floor(i / n) + f * f * (3.0 - 2.0 * f) + 0.5) / n, 0.0).r;
}
fn noiseAt(p: vec2f, l: f32) -> vec4f { return textureSampleLevel(noiseT, wrapS, p, l); }
fn fnoiseDL(p: vec2f, l: f32) -> vec3f {
  let t = noiseAt(p / 64.0, max(l, 0.0)).rgb - 0.5;
  return vec3f(2.0 * t.x, 6.0 * t.yz);
}
