/* Blocks of 4 × 4 texels in 16 bytes each, for a texture that never changes (webgpu/engine/pack.js): one level, all its layers. how 0 — BC7, four channels: of its forms the one of a line through all four (mode 6) and the one of a line through three
   with the fourth by itself (mode 5, any of the four may be that one), whichever is nearer; 1 — BC5, red and green, each by itself. The bits of both formats: Khronos Data Format Specification. The twin of webgl/shaders/scene/pack.frag */
struct Pack { how: u32, side: u32, stride: u32, first: u32, }   /* side — blocks along the level; stride — in a row of the buffer; first — where the level begins there, blocks */
@group(0) @binding(AUTO) var<uniform> job: Pack;
@group(0) @binding(AUTO) var fromT: texture_2d_array<f32>;
@group(0) @binding(AUTO) var<storage, read_write> blocks: array<vec4u>;
var<private> X: array<vec4f, 16>;   /* the texels, 0…255 */
var<private> bits: vec4u;
var<private> bitAt: u32;
fn put(v: i32, n: u32) {
  let w = bitAt >> 5u; let s = bitAt & 31u;
  bits[w] |= u32(v) << s;
  if (s + n > 32u) { bits[w + 1u] |= u32(v) >> (32u - s); }
  bitAt += n;
}
struct Line { a: vec4f, b: vec4f, }
/* The ends of the line that goes best through the texels in the channels of m */
fn lineOf(m: vec4f) -> Line {
  var c = vec4f(0.0); var lo = vec4f(255.0); var hi = vec4f(0.0);
  for (var i = 0; i < 16; i++) { c += X[i] * m / 16.0; lo = min(lo, X[i]); hi = max(hi, X[i]); }
  let size = (hi - lo) * m; var v = vec4f(0.0, 0.0, 0.0, 1.0);
  if (size.x >= max(size.y, max(size.z, size.w))) { v = vec4f(1.0, 0.0, 0.0, 0.0); } else if (size.y >= max(size.z, size.w)) { v = vec4f(0.0, 1.0, 0.0, 0.0); } else if (size.z >= size.w) { v = vec4f(0.0, 0.0, 1.0, 0.0); }
  for (var k = 0; k < 8; k++){
    var s = vec4f(0.0);
    for (var i = 0; i < 16; i++) { let d = X[i] * m - c; s += d * dot(d, v); }
    let l = length(s);
    if (l < 1e-3) { break; }
    v = s / l;
  }
  var t0 = 0.0; var t1 = 0.0;
  for (var i = 0; i < 16; i++) { let t = dot(X[i] * m - c, v); t0 = min(t0, t); t1 = max(t1, t); }
  return Line(clamp(c + v * t0, vec4f(0.0), vec4f(255.0)), clamp(c + v * t1, vec4f(0.0), vec4f(255.0)));
}
struct Ends { a: vec4f, b: vec4f, places: array<i32, 16>, e: f32, }   /* places of the texels between the ends, 0…most; e — the square of the error */
fn placed(m: vec4f, a: vec4f, b: vec4f, most: i32) -> Ends {
  var r: Ends; r.a = a; r.b = b; r.e = 0.0;
  let d = (b - a) * m; let dd = max(dot(d, d), 1e-6);
  for (var i = 0; i < 16; i++){
    let k = i32(clamp(dot(X[i] * m - a * m, d) / dd, 0.0, 1.0) * f32(most) + 0.5); let w = floor(64.0 * f32(k) / f32(most) + 0.5);
    let q = (floor((a * (64.0 - w) + b * w + 32.0) / 64.0) - X[i]) * m;
    r.places[i] = k; r.e += dot(q, q);
  }
  return r;
}
/* The ends that suit these places best, by the least squares */
fn better(r: Ends, most: i32, was: Line) -> Line {
  var aa = 0.0; var ab = 0.0; var bb = 0.0; var p = vec4f(0.0); var q = vec4f(0.0); var places = r.places;
  for (var i = 0; i < 16; i++) { let t = f32(places[i]) / f32(most); let s = 1.0 - t; aa += s * s; ab += s * t; bb += t * t; p += s * X[i]; q += t * X[i]; }
  let det = aa * bb - ab * ab;
  if (det < 1e-3) { return was; }
  return Line(clamp((p * bb - q * ab) / det, vec4f(0.0), vec4f(255.0)), clamp((q * aa - p * ab) / det, vec4f(0.0), vec4f(255.0)));
}
/* The ends in the bits of the form: 6 — 7 bits and one more, the same for all four; 5 — 7 bits a channel, as they are read; else 8 */
fn whole(v: vec4f, form: i32) -> vec4f {
  if (form == 5) { let q = floor(v * 127.0 / 255.0 + 0.5); return q * 2.0 + floor(q / 64.0); }
  if (form != 6) { return floor(v + 0.5); }
  let e = clamp(floor(v / 2.0 + 0.5), vec4f(0.0), vec4f(127.0)) * 2.0; let o = clamp(floor((v - 1.0) / 2.0 + 0.5), vec4f(0.0), vec4f(127.0)) * 2.0 + 1.0;
  return select(o, e, dot(e - v, e - v) <= dot(o - v, o - v));
}
fn fit(m: vec4f, most: i32, form: i32) -> Ends {
  var best: Ends; best.e = 1e12; var l = lineOf(m);
  for (var k = 0; k < 3; k++){
    let now = placed(m, whole(l.a, form), whole(l.b, form), most);
    if (now.e < best.e) { best = now; }
    l = better(now, most, l);
  }
  return best;
}
/* The first place has its highest bit 0, it is not written: else the ends change sides */
fn firstLow(r0: Ends, most: i32) -> Ends {
  var r = r0;
  if (r.places[0] <= most / 2) { return r; }
  r.a = r0.b; r.b = r0.a;
  for (var i = 0; i < 16; i++) { r.places[i] = most - r.places[i]; }
  return r;
}
fn turnAll(r: i32) {   /* its own inverse */
  for (var i = 0; i < 16; i++) { let v = X[i]; if (r == 1) { X[i] = v.agbr; } else if (r == 2) { X[i] = v.rabg; } else if (r == 3) { X[i] = v.rgab; } }
}
fn bc7() {
  var six = fit(vec4f(1.0), 15, 6); var rgb: Ends; var own: Ends; var best = -1; var e = six.e;
  for (var r = 0; r < 4 && e > 0.0; r++){
    turnAll(r);
    let c = fit(vec4f(1.0, 1.0, 1.0, 0.0), 3, 5); let w = fit(vec4f(0.0, 0.0, 0.0, 1.0), 3, 8);
    if (c.e + w.e < e) { e = c.e + w.e; best = r; rgb = c; own = w; }
    turnAll(r);
  }
  if (best < 0){
    six = firstLow(six, 15);
    put(64, 7u);
    for (var c = 0; c < 4; c++) { put(i32(six.a[c]) >> 1u, 7u); put(i32(six.b[c]) >> 1u, 7u); }
    put(i32(six.a.x) & 1, 1u); put(i32(six.b.x) & 1, 1u);
    for (var i = 0; i < 16; i++) { put(six.places[i], select(4u, 3u, i == 0)); }
    return;
  }
  rgb = firstLow(rgb, 3); own = firstLow(own, 3);
  put(32, 6u); put(best, 2u);
  for (var c = 0; c < 3; c++) { put(i32(rgb.a[c]) >> 1u, 7u); put(i32(rgb.b[c]) >> 1u, 7u); }
  put(i32(own.a.a), 8u); put(i32(own.b.a), 8u);
  for (var i = 0; i < 16; i++) { put(rgb.places[i], select(2u, 1u, i == 0)); }
  for (var i = 0; i < 16; i++) { put(own.places[i], select(2u, 1u, i == 0)); }
}
fn bc5(c: i32) {
  var lo = 255.0; var hi = 0.0;
  for (var i = 0; i < 16; i++) { let v = floor(X[i][c] + 0.5); lo = min(lo, v); hi = max(hi, v); }
  put(i32(hi), 8u); put(i32(lo), 8u);
  for (var i = 0; i < 16; i++) { var k = 0; if (hi > lo) { k = i32((hi - X[i][c]) / (hi - lo) * 7.0 + 0.5); } put(select(select(k + 1, 1, k == 7), 0, k == 0), 3u); }
}
@compute @workgroup_size(4, 4) fn main(@builtin(global_invocation_id) q: vec3u) {
  if (any(q.xy >= vec2u(job.side))) { return; }
  let p = 4 * vec2i(q.xy); let top = vec2i(textureDimensions(fromT)) - 1;
  for (var i = 0; i < 16; i++) { X[i] = floor(255.0 * textureLoad(fromT, min(p + vec2i(i & 3, i >> 2u), top), i32(q.z), 0) + 0.5); }
  bits = vec4u(0u); bitAt = 0u;
  if (job.how == 0u) { bc7(); } else { bc5(0); bc5(1); }
  blocks[job.first + (q.z * job.side + q.y) * job.stride + q.x] = bits;
}
