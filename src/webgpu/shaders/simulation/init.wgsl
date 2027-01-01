/* Random waves by the spectrum of the wind and of the swell, once for a set of settings: a cascade beside a cascade, 3 N × N. rg — h0(K), ba — conjugate of h0(−K) */
@group(0) @binding(AUTO) var h0Out: texture_storage_2d<rgba16float, write>;
var<private> cas: i32;    /* the cascade */
var<private> seed: u32;

fn gauss2(ij: vec2i) -> vec2f {
  let h = pcg2d(vec2u(ij) + vec2u(seed, seed * 7919u));
  let u = (vec2f(h) + 0.5) / 4294967296.0;
  let r = sqrt(-2.0 * log(u.x));
  return r * vec2f(cos(2.0 * PI * u.y), sin(2.0 * PI * u.y));
}
fn dwdk(k: f32) -> f32 {
  let kh = k * sea.depth;
  let t = tanh(min(kh, 20.0));
  return G * (t + min(kh, 1e4) * (1.0 - t * t)) / (2.0 * max(omega(k), 1e-6));
}
/* What the depth leaves of a wind wave: a copy of shallowKeep (common/ocean/spectrum.js) */
fn shallowKeep(k: f32) -> f32 { let x = min(k * sea.depth, 20.0); let t = tanh(x); return t * t / (1.0 + 2.0 * x / sinh(2.0 * x)); }
fn spectrum(K: vec2f) -> f32 {
  let k = length(K);
  if (k < max(sea.tiles[cas].z, 1e-6) || k >= sea.tiles[cas].w) { return 0.0; }
  let w = omega(k);
  let wp = max(22.0 * pow(G * G / (sea.speed * sea.fetch), 1.0 / 3.0), 0.877 * G / sea.speed);
  let alpha = 0.076 * pow(sea.speed * sea.speed / (sea.fetch * G), 0.22);
  var S = alpha * G * G / pow(w, 5.0) * exp(-1.25 * pow(wp / w, 4.0));
  let sg = select(0.09, 0.07, (w <= wp));
  S *= pow(3.3, exp(-(w - wp) * (w - wp) / (2.0 * sg * sg * wp * wp)));
  let c = cos(atan2(K.y, K.x) - sea.windAng);
  /* Angular distribution: 90 % cos² around the wind and 10 % exactly over the half-plane ±90° from the wind (density 0.1/π:
     the total energy is the same as that of the former 0.1/(2π) over the whole circle). Against the wind there are no waves at all.
     The same distribution — in spectrumJS (common/ocean/spectrum.js). */
  let D = select(0.0, 0.1 / PI + 0.9 * (2.0 / PI) * c * c, (c > 0.0));
  return S * D * shallowKeep(k) * dwdk(k) / k;
}
/* The same spectrum as swellJS (common/ocean/spectrum.js) */
fn swell(K: vec2f) -> f32 {
  let k = length(K);
  if (cas > 0 || sea.swell.x <= 0.0 || k < max(sea.tiles[cas].z, 1e-6) || k >= sea.tiles[cas].w) { return 0.0; }
  let x = (omega(k) - sea.swell.y) / (0.1 * sea.swell.y);
  return sea.swell.x * exp(-0.5 * x * x + (dot(K, sea.swell.zw) / k - 1.0) * 16.8) * dwdk(k) / k;
}
/* Swell gets a random phase with a fixed amplitude: a few waves carry all its energy, and random amplitudes would make the height a lottery */
fn phase(ij: vec2i) -> vec2f {
  let p = f32(pcg2d(vec2u(ij) + vec2u(seed * 31u + 977u, seed * 131u)).x >> 8u) * (2.0 * PI / 16777216.0);
  return 1.41421356 * vec2f(cos(p), sin(p));
}
fn wave0(ij: vec2i) -> vec4f {
  if (ij.x == N / 2 || ij.y == N / 2) { return vec4f(0.0); }
  let dk = 2.0 * PI * length(sea.tiles[cas].xy) / TILE1_M;
  let K = kvecT(ij, sea.tiles[cas].xy);
  let nj = (vec2i(N) - ij) % vec2i(N);
  let a = (gauss2(ij) * sqrt(spectrum(K) * 0.25) + phase(ij) * sqrt(swell(K) * 0.25)) * dk;
  let b = (gauss2(nj) * sqrt(spectrum(-K) * 0.25) + phase(nj) * sqrt(swell(-K) * 0.25)) * dk;
  let f = PI * (vec2f(ij) - vec2f((ij > vec2i(N / 2))) * f32(N)) / f32(N);
  let sc = vec2f(select(sin(f.x) / f.x, 1.0, f.x == 0.0), select(sin(f.y) / f.y, 1.0, f.y == 0.0));
  let g = select(1.0, 1.0 / (sc.x * sc.x * sc.y * sc.y), cas == 1);
  return g * vec4f(a, b.x, -b.y);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) q: vec3u) {
  cas = i32(q.x) / N; seed = 11u * u32(cas + 1);
  textureStore(h0Out, q.xy, wave0(vec2i(i32(q.x) % N, i32(q.y))));
}
