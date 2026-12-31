/* First half of the inverse FFT of the ripples along X, with the shift in time: slopes in rg, displacement toward the crests in ba (complex sums of two real fields).
   The fourth picture: rg — steepness of the waves of 3.5–9 cm as a complex wave (its modulus is a·k, its angle the phase, 0 on the crest, growing forward); ba — the same times the sine of the angle
   between the wave and the wind */

@group(0) @binding(AUTO) var h0T: texture_2d<f32>;
@group(0) @binding(AUTO) var<storage, read> rows: array<vec2u>;   /* the picture and the row: only those with waves (webgpu/scene/ripples.js) */
@group(0) @binding(AUTO) var<storage, read_write> lineR: array<vec2u>;   /* two halves in a word: slopes and a lean, 16 bits are enough */
const RN: i32 = 256;
const TAU: f32 = 6.283185307179586;
fn wave(ij: vec2i, col: i32) -> vec4f {
  let c = min(col, 2);
  let mk = vec2f(ij) - vec2f((ij > vec2i(RN / 2))) * f32(RN); let K = mk * (TAU / sea.ripT[c]);
  let k = max(length(K), 1e-6); let h0 = textureLoad(h0T, vec2i(c * RN + ij.x, ij.y), 0) / (k * k);   /* scene/ripinit.wgsl */
  var w = sqrt(9.81 * k + 7.4e-5 * k * k * k);   /* gravity and surface tension */
  /* A wave is carried along the wind at its own speed and not across its crest: by the wind that is the frequency times the cosine of the angle between them. Real waves run across their crests, but then those with
     the crest along the wind run in lines across it, and the eye catches on them */
  w *= abs(K.x * cos(sea.ripTurn[c]) - K.y * sin(sea.ripTurn[c])) / k;
  let n = u32(floor(w * (4096.0 / TAU) + 0.5));
  var ph = f32((n * sea.timeQ) & 0xFFFFFFu) * (TAU / 16777216.0); let pd = TAU * dot(mk, sea.ripD[c].xy);
  /* Each wave falls out of step as it runs, to a rhythm of its own: up to 2.6 rad to and fro, at 0.15–0.32 of its frequency, so none ever runs back. Waves that keep their step for ever carry one pattern along whole,
     and the eye follows it over the water. The same for K and −K, or the sum is not real: cosines of the wave numbers */
  let r1 = fract(43.758 * cos(dot(mk, vec2f(12.9898, 78.233)))); let r2 = fract(37.219 * cos(dot(mk, vec2f(39.346, 11.135))));
  let nw = u32(f32(n) * (0.15 + 0.17 * r1));
  ph += 2.6 * sin(TAU * r2 + f32((nw * sea.timeQ) & 0xFFFFFFu) * (TAU / 16777216.0));
  let e = vec2f(cos(ph), sin(ph));
  var h = cmul(cmul(h0.xy, vec2f(e.x, -e.y)) + cmul(h0.zw, e), vec2f(cos(pd), -sin(pd))); let ih = vec2f(-h.y, h.x);
  if (col == 3){
    let up = dot(K, sea.ripW);
    let q = 2.0 * k * h * smoothstep(66.0, 74.0, k) * (1.0 - smoothstep(160.0, 200.0, k));
    return select(vec4f(0.0), vec4f(q, q * (sea.ripW.x * K.y - sea.ripW.y * K.x) / k), up > 0.0);
  }
  /* the slopes are divided by what the cubic B-spline of the near fetch keeps of the wave, as the displacement of the sea (simulation/fft_first.frag) */
  let sx = ih * K.x; let sz = ih * K.y; var s = sx + vec2f(-sz.y, sz.x); let cs = (2.0 + cos(mk * (TAU / f32(RN)))) / 3.0; let cf = (2.0 + cos(mk * (0.5 * TAU / f32(RN)))) / 3.0;   /* cs — the spline of ripmap.wgsl, cf — that of the near fetch, on a grid twice as fine */
  let sh = sea.ripShape[c];
  s /= cs.x * cs.y; h /= cs.x * cs.y;
  return vec4f(s / (cf.x * cf.y), s * (sh.z / k) + sh.x * h + sh.y * vec2f(-h.y, h.x));
}
@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) i: u32, @builtin(workgroup_id) g: vec3u) {
  let c = rows[g.x].x; let y = rows[g.x].y;
  for (var k = 0u; k < 4u; k++) { let x = 4u * i + k; la[rev4(x)] = wave(vec2i(vec2u(x, y)), i32(c)); }
  workgroupBarrier();
  fftLines(i, false);
  for (var k = 0u; k < 4u; k++) { let x = 4u * i + k; lineR[65536u * c + 256u * x + y] = vec2u(pack2x16float(la[x].xy), pack2x16float(la[x].zw)); }
}
