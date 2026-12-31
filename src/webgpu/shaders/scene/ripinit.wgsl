/* Initial spectrum of the ripples: random waves of the measured spectrum in three tiles side by side (webgl/scene/ripples.js). rg — h0(K)·k², ba — conjugate of h0(−K)·k²: the amplitudes of the shortest waves, 1e-7 m, are beyond numbers of 16 bits (webgl/scene/ripples.js, webgpu/scene/ripples.js) */

@group(0) @binding(AUTO) var h0Out: texture_storage_2d<rgba16float, write>;
const RN: i32 = 256;
const TAU: f32 = 6.283185307179586;
fn gauss(ij: vec2i, c: i32) -> vec2f {
  let h = pcg2d(vec2u(ij) + vec2u(u32(c) * 977u + 41u, u32(c) * 7919u));
  let u = (vec2f(h) + 0.5) / 4294967296.0;
  return sqrt(-2.0 * log(u.x)) * vec2f(cos(TAU * u.y), sin(TAU * u.y));
}
fn energy(K: vec2f, c: i32) -> f32 {
  let k = length(K);
  if (k < sea.ripLo[c] || k >= sea.ripHi[c]) { return 0.0; }
  let x = clamp(log2(k * 0.8 / TAU) / 0.6780719, 0.0, 8.999);
  let j = i32(x);
  var e: f32; if (k < TAU / 0.8) { e = sea.ripTail.x * exp(-sea.ripTail.y / (k * k)) * smoothstep(1.9635, 3.1416, k); } else { e = mix(ripE(j), ripE(j + 1), x - f32(j)); }
  /* a wide fan along the wind, a little weaker toward the sides; 0.9666 — its mean over the half-plane. Waves that cross at wide angles give peaks, a narrow fan gives long crests. That the wide fan does not send lines
     across the wind is the work of the speeds (ripfirst.wgsl) */
  var a = atan2(K.y, K.x) + sea.ripTurn[c];
  if (cos(a) <= 0.0) { return 0.0; }
  a = atan2(sin(a), cos(a));
  if (c == 2) { e *= sea.ripStorm; }
  return e * smoothstep(-0.15, 0.95, cos(0.55 * a)) / 0.9666 / (0.5 * TAU);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) q: vec3u) {
  let p = vec2i(q.xy);
  let c = p.x / RN;
  let ij = vec2i(p.x % RN, p.y); let nj = (vec2i(RN) - ij) % vec2i(RN);
  if (ij.x == RN / 2 || ij.y == RN / 2){ textureStore(h0Out, p, vec4f(0.0)); return; }
  let mk = vec2f(ij) - vec2f((ij > vec2i(RN / 2))) * f32(RN);
  let dk = TAU / sea.ripT[c];
  let K = mk * dk; let a = gauss(ij, c) * sqrt(0.25 * energy(K, c)) * dk; let b = gauss(nj, c) * sqrt(0.25 * energy(-K, c)) * dk;
  /* half of what the fetch smooths */
  let f = mk * (TAU / f32(RN)); let cs = (2.0 + cos(f)) / 3.0;
  textureStore(h0Out, p, vec4f(a, b.x, -b.y));
}
