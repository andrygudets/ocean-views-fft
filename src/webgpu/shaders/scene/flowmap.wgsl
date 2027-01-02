/* The waves that a body makes: free waves on a map of MAP_N × MAP_N points over FLOW_SIDE metres of rest points. Water that runs without turning is known by the height of its surface and the potential there, and in the spectrum each wave goes on exactly, with its own speed, however long the step is.
   What the hull drives away (pieces, scene/flow.wgsl) flows in at the depths NODES; a piece stands between two of them. Each piece is spread over a soft spot, somewhat wider than the pieces stand apart.
   A step: mainMapX, mainMapZ — into the spectrum, with what flows in; mainMapTurn — the step, and back along z; mainMapBack — back along x and the fading to the edge of the egg */
const NODES = array<f32, 6>(0.02, 0.1, 0.25, 0.6, 1.4, 2.3);   /* m */
@group(0) @binding(AUTO) var<storage, read_write> mapNow: array<vec2f>;   /* height, m; potential at the surface, m²/s. 32 bits: they go on from themselves in every frame, and errors of 16 would gather */
/* Between the passes: a complex number of height and potential in 32 bits, three of what flows in, in halves: that is new in every frame */
alias MapLine = array<u32, 5>;
@group(0) @binding(AUTO) var<storage, read_write> mapA: array<MapLine>;
@group(0) @binding(AUTO) var<storage, read_write> mapB: array<MapLine>;
fn lineOf(a: vec4f, b: vec4f) -> MapLine { return MapLine(bitcast<u32>(a.x), bitcast<u32>(a.y), pack2x16float(a.zw), pack2x16float(b.xy), pack2x16float(b.zw)); }
fn waveOf(v: MapLine) -> vec4f { return vec4f(bitcast<f32>(v[0]), bitcast<f32>(v[1]), unpack2x16float(v[2])); }
fn inflowOf(v: MapLine) -> vec4f { return vec4f(unpack2x16float(v[3]), unpack2x16float(v[4])); }
/* The rest point of a point of the map, less the path, the one next to the middle of the egg */
fn mapRest(i: vec2i) -> vec2f { let m = vec2i(floor(place.middle / MAP_CELL + 1e-3)); return (vec2f(m + wrapped(i - m + MAP_N / 2, MAP_N) - MAP_N / 2) + 0.5) * MAP_CELL; }
fn mapNo(c: vec2i) -> i32 { let q = c & vec2i(MAP_N - 1); return q.x + MAP_N * q.y; }
/* Its height and potential at the rest point m */
fn mapTop(m: vec2f) -> vec2f {
  let x = m / MAP_CELL - 0.5; let b = floor(x); let f = x - b; var o = vec2f(0.0);
  for (var j = 0; j < 4; j++) { let d = vec2i(j & 1, j >> 1u); o += select(1.0 - f.x, f.x, d.x == 1) * select(1.0 - f.y, f.y, d.y == 1) * mapNow[mapNo(vec2i(b) + d)]; } return o;
}
/* For the column c: height of these waves, and the velocity of their water along x and z at the surface */
fn surfaceAt(c: vec2i) -> vec3f {
  let m = restOf(c); let d = max(0.5 * FLOW_CELL, MAP_CELL); let v = vec2f(mapTop(m + vec2f(d, 0.0)).y - mapTop(m - vec2f(d, 0.0)).y, mapTop(m + vec2f(0.0, d)).y - mapTop(m - vec2f(0.0, d)).y) / (2.0 * d); return vec3f(mapTop(m).x, clamp(v, vec2f(-6.0), vec2f(6.0)));
}
const INFLOW: f32 = 1.5;   /* so far from the hull something may flow in, m */
/* What flows in at the rest point m, m/s, at each of the depths */
fn sourceAt(m: vec2f) -> array<f32, 6> {
  var o: array<f32, 6>; if (distance(m, place.body) > INFLOW + flow.widest) { return o; } let R = max(1.2 * 6.2831853 / f32(HULL_DIRS) * flow.widest, 2.0 * MAP_CELL); let much = 3.0 / (3.14159265 * R * R);
  let n = min(atomicLoad(&wetPieces), 1024u);
  for (var i = 0u; i < n; i++) {
    let p = pieces[i]; let d = m - p.at; let t = 1.0 - dot(d, d) / (R * R); if (t <= 0.0) { continue; }
    var j = 0; for (var k = 1; k < 5; k++) { if (p.deep > NODES[k]) { j = k; } } let w = clamp((p.deep - NODES[j]) / (NODES[j + 1] - NODES[j]), 0.0, 1.0); let q = much * t * t * p.flows; o[j] += q * (1.0 - w); o[j + 1] += q * w;
  }
  return o;
}
/* Breaking: what stands over a slope of 30° from a neighbour slides to it, as fast as water so high falls, and the motion of its surface is evened out as much. What one point loses the other gets. To each of the four neighbours goes a fifth of it in a step at most, or a saw would grow when the frames are slow */
fn mapSlides(i: vec2i) -> vec2f {
  let own = mapNow[mapNo(i)]; var o = vec2f(0.0);
  for (var k = 0; k < 4; k++) { let d = mapNow[mapNo(i + nextTo(k))] - own; let over = abs(d.x) - BREAKS * MAP_CELL; if (over > 0.0) { o += min(sqrt(9.81 * over) * flow.dt / MAP_CELL, 0.2) * vec2f(sign(d.x) * over, d.y); } } return o;
}
const TURNED = vec4f(1.0, -1.0, 1.0, -1.0);   /* the FFT at hand is the inverse one: on turned numbers it is the other, turned. Each of the four passes takes a sixteenth */
@compute @workgroup_size(64) fn mainMapX(@builtin(local_invocation_index) i: u32, @builtin(workgroup_id) g: vec3u) {
  let pushed = abs(mapRest(vec2i(0, i32(g.x))).y - place.body.y) < INFLOW + flow.widest;   /* in most rows nothing flows in: there half the work is left out */
  for (var k = 0u; k < 4u; k++) { let x = 4u * i + k; let c = vec2i(vec2u(x, g.x)); var s: array<f32, 6>; if (pushed) { s = sourceAt(mapRest(c)); } la[rev4(x)] = TURNED * vec4f(mapNow[256u * g.x + x] + mapSlides(c), s[0], s[1]); lb[rev4(x)] = TURNED * vec4f(s[2], s[3], s[4], s[5]); }
  workgroupBarrier(); fftLines(i, pushed);
  for (var k = 0u; k < 4u; k++) { let x = 4u * i + k; mapA[256u * x + g.x] = lineOf(la[x] / 16.0, lb[x] / 16.0); }
}
@compute @workgroup_size(64) fn mainMapZ(@builtin(local_invocation_index) i: u32, @builtin(workgroup_id) g: vec3u) {
  for (var k = 0u; k < 4u; k++) { let z = 4u * i + k; let v = mapA[256u * g.x + z]; la[rev4(z)] = waveOf(v); lb[rev4(z)] = inflowOf(v); }
  workgroupBarrier(); fftLines(i, true);
  for (var k = 0u; k < 4u; k++) { let z = 4u * i + k; mapB[256u * g.x + z] = lineOf(TURNED * la[z] / 16.0, TURNED * lb[z] / 16.0); }
}
/* Two real fields that went through the FFT as one complex number: a — at a wave, b — at the one against it */
struct Two { f: vec2f, g: vec2f }
fn twoOf(a: vec2f, b: vec2f) -> Two { let c = vec2f(b.x, -b.y); let d = a - c; return Two(0.5 * (a + c), 0.5 * vec2f(d.y, -d.x)); }
/* A wave after the time of the frame: e — its height, p — its potential, q — what flows in at the depths NODES, evenly all the time. Under a flat surface a source and its mirror image lift the surface by S in a second. The turbulence of the sea takes from a wave flow.dies · k² of itself in a second: the shorter it is, the sooner it is gone */
fn mapStep(e: vec2f, p: vec2f, q: array<vec2f, 6>, K: vec2f) -> array<vec2f, 2> {
  let dt = flow.dt; let k = max(length(K), 1e-3); let D = max(sea.depth, 3.0); let deep = 1.0 + exp(-2.0 * k * D); var S = vec2f(0.0);
  for (var j = 0; j < 6; j++) { S += q[j] * exp(-k * NODES[j]) * (1.0 + exp(-2.0 * k * (D - NODES[j]))) / deep; }
  if (dot(K, K) < 1e-6) { return array<vec2f, 2>(e + S * dt, vec2f(0.0)); }
  let g = 9.81 + 7.3e-5 * k * k; let th = tanh(min(k * D, 20.0)); let w = sqrt(g * k * th); let c = cos(w * dt); let s = sin(w * dt); let even = S / (k * th); let f = p + even; let stays = exp(-flow.dies * k * k * dt);
  return array<vec2f, 2>(stays * (c * e + w / g * s * f), stays * (c * f - g / w * s * e - even));
}
@compute @workgroup_size(64) fn mainMapTurn(@builtin(local_invocation_index) i: u32, @builtin(workgroup_id) g: vec3u) {
  for (var k = 0u; k < 4u; k++) {
    let z = 4u * i + k; let a = mapB[256u * g.x + z]; let b = mapB[256u * ((256u - g.x) & 255u) + ((256u - z) & 255u)]; let c = vec2i(vec2u(g.x, z));
    let A = waveOf(a); let B = waveOf(b); let C = inflowOf(a); let E = inflowOf(b); let m = twoOf(A.xy, B.xy); let p = twoOf(A.zw, B.zw); let q = twoOf(C.xy, E.xy); let r = twoOf(C.zw, E.zw);
    let o = mapStep(m.f, m.g, array<vec2f, 6>(p.f, p.g, q.f, q.g, r.f, r.g), vec2f(c - select(vec2i(0), vec2i(256), c >= vec2i(128))) * (6.283185307179586 / (f32(MAP_N) * MAP_CELL)));
    la[rev4(z)] = vec4f(o[0] + imul(o[1]), 0.0, 0.0);
  }
  workgroupBarrier(); fftLines(i, false);
  for (var k = 0u; k < 4u; k++) { let z = 4u * i + k; let v = bitcast<vec2u>(la[z].xy / 16.0); let n = 256u * z + g.x; mapA[n][0] = v.x; mapA[n][1] = v.y; }
}
@compute @workgroup_size(64) fn mainMapBack(@builtin(local_invocation_index) i: u32, @builtin(workgroup_id) g: vec3u) {
  for (var k = 0u; k < 4u; k++) { let x = 4u * i + k; let n = 256u * g.x + x; la[rev4(x)] = vec4f(bitcast<f32>(mapA[n][0]), bitcast<f32>(mapA[n][1]), 0.0, 0.0); }
  workgroupBarrier(); fftLines(i, false);
  for (var k = 0u; k < 4u; k++) { let x = 4u * i + k; var o = la[x].xy / 16.0 * wane(mapRest(vec2i(vec2u(x, g.x))) - place.middle, waveSpeed(), flow.dt); if (!sound(dot(o, o))) { o = vec2f(0.0); } mapNow[256u * g.x + x] = o; }
}
