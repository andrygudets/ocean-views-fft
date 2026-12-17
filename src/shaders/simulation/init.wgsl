/* Начальный спектр h0(K): JONSWAP с ограниченным разгоном и угловое распределение. */
struct InitP {
  a: vec4<f32>,   /* uL, uDepth, uU, uFetch */
  b: vec4<f32>,   /* uWindAng, uKmin, uKmax, 0 */
  seed: u32,
};
@group(0) @binding(0) var<uniform> P: InitP;

fn gauss(ij: vec2<i32>) -> vec2<f32> {
  let h = pcg2d(vec2<u32>(ij) + vec2<u32>(P.seed, P.seed * 7919u));
  let u = (vec2<f32>(h) + 0.5) / 4294967296.0;
  let r = sqrt(-2.0 * log(u.x));
  return r * vec2<f32>(cos(2.0 * PI * u.y), sin(2.0 * PI * u.y));
}
fn dwdk(k: f32) -> f32 {
  let kh = k * P.a.y;
  let t = tanh(min(kh, 20.0));
  return G * (t + min(kh, 1e4) * (1.0 - t * t)) / (2.0 * max(omegaK(k, P.a.y), 1e-6));
}
fn spectrum(K: vec2<f32>) -> f32 {
  let k = length(K);
  if (k < max(P.b.y, 1e-6) || k >= P.b.z) { return 0.0; }
  let w = omegaK(k, P.a.y);
  let wp = max(22.0 * pow(G * G / (P.a.z * P.a.w), 1.0 / 3.0), 0.877 * G / P.a.z);
  let alpha = 0.076 * pow(P.a.z * P.a.z / (P.a.w * G), 0.22);
  var S = alpha * G * G / pow(w, 5.0) * exp(-1.25 * pow(wp / w, 4.0));
  let sg = select(0.09, 0.07, w <= wp);
  S *= pow(3.3, exp(-(w - wp) * (w - wp) / (2.0 * sg * sg * wp * wp)));
  let c = cos(atan2(K.y, K.x) - P.b.x);
  let D = 0.1 / (2.0 * PI) + 0.9 * select(0.0, (2.0 / PI) * c * c, c > 0.0);
  return S * D * dwdk(k) / k;
}
@fragment fn fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
  let ij = vec2<i32>(vec2<i32>(pos.xy)) % vec2<i32>(N);   /* свой индекс в половине атласа */
  if (ij.x == N / 2 || ij.y == N / 2) { return vec4<f32>(0.0); }
  let dk = 2.0 * PI / P.a.x;
  let K = kvecL(ij, P.a.x);
  let nj = (vec2<i32>(N) - ij) % vec2<i32>(N);
  let a = gauss(ij) * sqrt(spectrum(K) * 0.25) * dk;
  let b = gauss(nj) * sqrt(spectrum(-K) * 0.25) * dk;
  return vec4<f32>(a, b.x, -b.y);
}
