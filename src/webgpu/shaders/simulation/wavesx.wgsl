/* The waves of the frame, first half: the spectrum turned on by the time and its inverse FFT along X. Only the lines with waves are counted: rows holds the cascade and the row of each (webgpu/ocean/targets.js), the others stay at zero */
@group(0) @binding(AUTO) var h0T: texture_2d<f32>;
@group(0) @binding(AUTO) var<storage, read> rows: array<vec2u>;
@group(0) @binding(AUTO) var<storage, read_write> lineA: array<vec2u>;   /* whole numbers of 16 bits, shares of the largest number of the line, */
@group(0) @binding(AUTO) var<storage, read_write> lineS: array<f32>;     /* which stands here */
@group(0) @binding(AUTO) var<storage, read_write> lineB: array<vec2u>;   /* halves */
var<workgroup> span: atomic<u32>;   /* of numbers above 0 the larger has the larger bits */
struct Packed { a: vec4f, b: vec4f }
/* One wave at the time of the frame, eight real fields packed by twos into four complex numbers: height and the shift along x; the shift along z and λJxz; the two slopes; λJxx and λJzz.
   Waves travel with the wind: exp(−iωt) for h0(K). The phase is whole numbers: the frequency in 2π/4096 rad/s, the time in 1/4096 s, modulo 2^24, so it is as exact after hours as in the first second. The current carries the waves
   by its path in shares of the tile × 2^24, whole numbers too */
/* The two halves of a wave, that along K and that against it, at the time of the frame, carried by the current */
fn turned(h0: vec4f, ij: vec2i, c: i32, k: f32) -> vec4f {
  let nw = u32(floor(omega(k) * (4096.0 / 6.283185307179586) + 0.5));
  let ph = f32((nw * sea.timeQ) & 0xFFFFFFu) * (6.283185307179586 / 16777216.0); let e = vec2f(cos(ph), sin(ph));
  let mk = select(ij - N, ij, ij < vec2i(N / 2)); let dq = sea.driftQ[c].xy;
  let pd = f32((u32(mk.x) * dq.x + u32(mk.y) * dq.y) & 0xFFFFFFu) * (6.283185307179586 / 16777216.0);
  let d = vec2f(cos(pd), -sin(pd)); return vec4f(cmul(cmul(h0.xy, vec2f(e.x, -e.y)), d), cmul(cmul(h0.zw, e), d));
}
fn splineGain(mk: vec2i, c: i32) -> f32 {
  let fm = vec2f(mk) * (PI / f32(N)); let cs = (2.0 + cos(2.0 * fm)) / 3.0; var g = 1.0 / (cs.x * cs.y);
  if (c == 1) { let sc = select(sin(fm) / fm, vec2f(1.0), mk == vec2i(0)); g *= sc.x * sc.x * sc.y * sc.y; }
  return g;
}
fn timePack(h0: vec4f, ij: vec2i, c: i32) -> Packed {
  let K = kvecT(ij, sea.tiles[c].xy); let k = length(K); let mk = select(ij - N, ij, ij < vec2i(N / 2)); let two = turned(h0, ij, c, k); let h = two.xy + two.zw;
  /* The displacement is divided by what the cubic B-spline of the fetch near the camera keeps of the wave (scene/nodes.wgsl). The spectrum of the middle cascade makes up for the bilinear fetch of the slopes; the displacement does not need that */
  let g = splineGain(mk, c);
  let ik = select(0.0, 1.0 / k, k > 1e-6); let ih = imul(h);
  let dx = ih * (-K.x * ik); let dz = ih * (-K.y * ik); let sx = ih * K.x; let sz = ih * K.y;
  let jxx = h * (K.x * K.x * ik); let jzz = h * (K.y * K.y * ik); let jxz = h * (K.x * K.y * ik);
  /* The waves between 3.2 and 2 m give their slopes to the ripples (shortShare, common/ocean/spectrum.js): change them together */
  let lt = select(1.0, sqrt(1.0 - smoothstep(1.9635, 3.1416, k)), c == 2);
  return Packed(vec4f((h + imul(dx)) * g, dz * g + imul(jxz)), vec4f((sx + imul(sz)) * lt, jxx + imul(jzz)));
}
@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) i: u32, @builtin(workgroup_id) g: vec3u) {
  let c = rows[g.x].x; let y = rows[g.x].y;
  for (var k = 0u; k < 4u; k++) {
    let x = 4u * i + k; let w = timePack(textureLoad(h0T, vec2u(256u * c + x, y), 0), vec2i(vec2u(x, y)), i32(c));
    la[rev4(x)] = w.a; lb[rev4(x)] = w.b;
  }
  workgroupBarrier();
  fftLines(i, true);
  var most = vec4f(1e-20);
  for (var k = 0u; k < 4u; k++) { most = max(most, abs(la[4u * i + k])); }
  atomicMax(&span, bitcast<u32>(max(max(most.x, most.y), max(most.z, most.w))));
  workgroupBarrier();
  let s = bitcast<f32>(atomicLoad(&span)); if (i == 0u) { lineS[256u * c + y] = s; }
  for (var k = 0u; k < 4u; k++) {
    let x = 4u * i + k; let o = 65536u * c + 256u * x + y; let a = la[x] / s;
    lineA[o] = vec2u(pack2x16snorm(a.xy), pack2x16snorm(a.zw)); lineB[o] = vec2u(pack2x16float(lb[x].xy), pack2x16float(lb[x].zw));
  }
}
/* For the water around a body (scene/flow.wgsl): the motion of the sea at some depths, each wave with its own way of fading. g.x — a row of a cascade, g.y — 3 × depth + what: 0 — shift aside along x and z, 1 — shift up and its speed, 2 — speed aside; two real fields in one complex number.
   A particle of linear waves goes round its rest place: cosh k(D − z) / sinh kD aside, sinh k(D − z) / sinh kD up and down. The shift aside is that of the drawn surface at the top. All are divided by what the cubic spline that reads them keeps of a wave */
const DEEPS = array<f32, 4>(0.0, 0.3, 0.8, 1.6);   /* m, as in scene/flow.wgsl */
@group(0) @binding(AUTO) var<storage, read_write> orbitLine: array<vec2u>;   /* halves */
@group(0) @binding(AUTO) var<storage, read> orbitWin: array<vec4i>;   /* only 32 × 32 points of every tile are wanted, those around the body: the first of them (mainPlace, scene/flow.wgsl) */
/* m — 3 × depth + what; two of them go through the transform together */
fn orbitOf(m: u32, h: vec2f, rise: vec2f, to: vec2f, k: f32) -> vec2f {
  let D = sea.depth; let z = min(DEEPS[m / 3u], D); let what = m % 3u; let e = exp(-k * z); let a = exp(-2.0 * k * (D - z)); let a0 = exp(-2.0 * k * D);
  if (what == 0u) { let s = imul(h) * (sea.chop * e * (1.0 + a) / (1.0 + a0)); return s * to.x + imul(s * to.y); }
  if (what == 2u) { let s = imul(rise) * (e * (1.0 + a) / max(1.0 - a0, 1e-5)); return s * to.x + imul(s * to.y); }
  let up = e * (1.0 - a) / max(1.0 - a0, 1e-5); return h * up + imul(rise * up);
}
@compute @workgroup_size(64) fn mainOrbit(@builtin(local_invocation_index) i: u32, @builtin(workgroup_id) g: vec3u) {
  let c = rows[g.x].x; let y = rows[g.x].y;
  for (var n = 0u; n < 4u; n++) {
    let x = 4u * i + n; let ij = vec2i(vec2u(x, y)); let K = kvecT(ij, sea.tiles[c].xy); let k = length(K); let two = turned(textureLoad(h0T, vec2u(256u * c + x, y), 0), ij, i32(c), k);
    let h = two.xy + two.zw; let rise = omega(k) * imul(two.zw - two.xy); let to = K / max(k, 1e-6);
    var o = vec4f(orbitOf(2u * g.y, h, rise, to, k), orbitOf(2u * g.y + 1u, h, rise, to, k)); if (k < 1e-6) { o = vec4f(0.0); } la[rev4(x)] = o * splineGain(select(ij - N, ij, ij < vec2i(N / 2)), i32(c));
  }
  workgroupBarrier(); fftLines(i, false);
  if (i < 32u) { let v = la[u32(orbitWin[c].x + i32(i)) & 255u]; orbitLine[8192u * (6u * c + g.y) + 32u * y + i] = vec2u(pack2x16float(v.xy), pack2x16float(v.zw)); }
}
