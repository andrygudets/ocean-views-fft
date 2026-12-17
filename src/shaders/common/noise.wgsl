/* Общие функции шума. Хэши на целочисленной арифметике: без sin и дешевле него. */
fn hash21(p: vec2<f32>) -> f32 {
  let q = vec2<u32>(vec2<i32>(p)) * vec2<u32>(1597334673u, 3812015801u);
  let n = (q.x ^ q.y) * 1597334673u;
  return f32(n >> 8u) / 16777216.0;
}
fn vnoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  var f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  let a = hash21(i);
  let b = hash21(i + vec2<f32>(1.0, 0.0));
  let c = hash21(i + vec2<f32>(0.0, 1.0));
  let d = hash21(i + vec2<f32>(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
/* value-шум и его градиент аналитически: vec3(значение, d/dx, d/dy) */
fn vnoiseD(p: vec2<f32>) -> vec3<f32> {
  let i = floor(p);
  let f = fract(p);
  let s = f * f * (3.0 - 2.0 * f);
  let ds = 6.0 * f * (1.0 - f);
  let a = hash21(i);
  let b = hash21(i + vec2<f32>(1.0, 0.0));
  let c = hash21(i + vec2<f32>(0.0, 1.0));
  let d = hash21(i + vec2<f32>(1.0, 1.0));
  let k = a - b - c + d;
  return vec3<f32>(a + (b - a) * s.x + (c - a) * s.y + k * s.x * s.y,
                   ds.x * ((b - a) + k * s.y), ds.y * ((c - a) + k * s.x));
}
fn fbm(p0: vec2<f32>) -> f32 {
  var p = p0;
  var s = 0.0;
  var a = 0.5;
  for (var i: i32 = 0; i < 3; i = i + 1) {
    s += a * vnoise(p);
    p = p * 2.03 + 11.7;
    a *= 0.5;
  }
  return s;
}
fn hash22(p: vec2<f32>) -> vec2<f32> {
  let q = vec2<u32>(vec2<i32>(p)) * vec2<u32>(1597334673u, 3812015801u);
  let n = (q.x ^ q.y) * 1597334673u;
  return vec2<f32>(vec2<u32>(n, n * 48271u) >> vec2<u32>(8u, 8u)) / 16777216.0;
}

/* Градиентный шум с целочисленным хэшем. Диапазон примерно -0,7..0,7. */
fn ghash(p: vec2<f32>) -> vec2<f32> {
  let q = vec2<u32>(vec2<i32>(p)) * vec2<u32>(1597334673u, 3812015801u);
  let n = (q.x ^ q.y) * 1597334673u;
  return vec2<f32>(vec2<u32>(n, n * 48271u) >> vec2<u32>(8u, 8u)) / 8388608.0 - 1.0;
}
fn gnoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(ghash(i), f);
  let b = dot(ghash(i + vec2<f32>(1.0, 0.0)), f - vec2<f32>(1.0, 0.0));
  let c = dot(ghash(i + vec2<f32>(0.0, 1.0)), f - vec2<f32>(0.0, 1.0));
  let d = dot(ghash(i + vec2<f32>(1.0, 1.0)), f - vec2<f32>(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
/* Градиентный шум и его градиент аналитически: vec3(значение, d/dx, d/dy); тот же хэш и сглаживание */
fn gnoiseD(p: vec2<f32>) -> vec3<f32> {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let du = 30.0 * f * f * (f - 1.0) * (f - 1.0);
  let ga = ghash(i);
  let gb = ghash(i + vec2<f32>(1.0, 0.0));
  let gc = ghash(i + vec2<f32>(0.0, 1.0));
  let gd = ghash(i + vec2<f32>(1.0, 1.0));
  let a = dot(ga, f);
  let b = dot(gb, f - vec2<f32>(1.0, 0.0));
  let c = dot(gc, f - vec2<f32>(0.0, 1.0));
  let d = dot(gd, f - vec2<f32>(1.0, 1.0));
  let k = a - b - c + d;
  let g = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd)
        + du * vec2<f32>(u.y * k + (b - a), u.x * k + (c - a));
  return vec3<f32>(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, g);
}

fn mod2(x: vec2<f32>, y: f32) -> vec2<f32> { return x - y * floor(x / y); }
/* Периодический градиентный шум: решётка повторяется через period клеток, чтобы шум совпадал
   на краях плитки пены. */
fn ghashP(p: vec2<f32>, period: f32) -> vec2<f32> {
  let q = vec2<u32>(vec2<i32>(mod2(p, period))) * vec2<u32>(1597334673u, 3812015801u);
  let n = (q.x ^ q.y) * 1597334673u;
  return vec2<f32>(vec2<u32>(n, n * 48271u) >> vec2<u32>(8u, 8u)) / 8388608.0 - 1.0;
}
fn gnoiseP(p: vec2<f32>, period: f32) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(ghashP(i, period), f);
  let b = dot(ghashP(i + vec2<f32>(1.0, 0.0), period), f - vec2<f32>(1.0, 0.0));
  let c = dot(ghashP(i + vec2<f32>(0.0, 1.0), period), f - vec2<f32>(0.0, 1.0));
  let d = dot(ghashP(i + vec2<f32>(1.0, 1.0), period), f - vec2<f32>(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

/* Объёмный value-шум с целочисленным хэшем: для рваных прядей тумана брызг. Диапазон 0..1. */
fn hash31(p: vec3<f32>) -> f32 {
  let q = vec3<u32>(vec3<i32>(p)) * vec3<u32>(1597334673u, 3812015801u, 2798796415u);
  let n = (q.x ^ q.y ^ q.z) * 1597334673u;
  return f32(n >> 8u) / 16777216.0;
}
fn vnoise3(p: vec3<f32>) -> f32 {
  let i = floor(p);
  var f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  let a = hash31(i);
  let b = hash31(i + vec3<f32>(1.0, 0.0, 0.0));
  let c = hash31(i + vec3<f32>(0.0, 1.0, 0.0));
  let d = hash31(i + vec3<f32>(1.0, 1.0, 0.0));
  let e = hash31(i + vec3<f32>(0.0, 0.0, 1.0));
  let g = hash31(i + vec3<f32>(1.0, 0.0, 1.0));
  let h = hash31(i + vec3<f32>(0.0, 1.0, 1.0));
  let k = hash31(i + vec3<f32>(1.0, 1.0, 1.0));
  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);
}
