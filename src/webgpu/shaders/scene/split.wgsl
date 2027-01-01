/* The surface of the water: triangles that stand in the sea and not on the screen. The first ones have their corners at the nodes of the coarse cascade, 32 of its cells apart, and lie along its axes; each is halved by the middle of its longest side as long
   as the surface would miss the waves there by too many pixels. Only what is in the frame, with a margin for the waves, is divided; every frame begins anew.
   No holes: a middle is judged by its own place alone, so the triangles on both sides of it agree; and its worth falls with every halving, because it is the most that is found in a disc around it, and the disc of a middle holds those of all the
   middles that hang on it (SPLIT_DISC). So a triangle never divides beside one that has stopped a step before.
   No jumps: a new corner stands in the middle of its side and goes to its place in the waves while its worth grows from 1 to 1 + SPLIT_OUT */
const SPLIT_BASE: i32 = 4096;       /* side of the first triangles, in units of 1/128 of a cell of the coarse cascade */
const SPLIT_AROUND: i32 = 44;       /* so many of them each way from the camera */
const SPLIT_CREST: f32 = 1.0;       /* where a crest falls over, 1 + this times more exact */
const SPLIT_RIDGE: f32 = 0.5;       /* the ridge of a large wave, where it does not break: this share of that */
const SPLIT_WIDE: f32 = 96.0;       /* no side longer than this on the screen, pixels, nor than SPLIT_DEEP of the way to it: what stands at the corners is taken as even between them. Seen flat, as at the horizon, a triangle is
                                       thin already and may be longer */
const SPLIT_DEEP: f32 = 0.5;
const SPLIT_SOFT: f32 = 0.0077;     /* as FAR_SOFT of scene/nodes.wgsl */
struct Level { l: u32 }
@group(0) @binding(AUTO) var<uniform> level: Level;
@group(0) @binding(AUTO) var<storage, read_write> trisNow: array<Tri>;
@group(0) @binding(AUTO) var<storage, read_write> trisSeen: array<u32>;
@group(0) @binding(AUTO) var<storage, read_write> readyOut: array<TriReady>;
@group(0) @binding(AUTO) var<storage, read_write> count: array<atomic<u32>, 6>;   /* triangles left to the next step, those that stay, from which to which the step goes; how much less exact the mesh is while there are too many; those that stay and were made within a step: they stand at the end of trisNow */
/* The calls have a size of their own, SPLIT_LANES, and share what there is: each takes every so many-th. Chrome checks a call whose size the card itself gives, and that costs the processor 0.08 ms */
const SPLIT_LANES: u32 = 16384u;
@group(0) @binding(AUTO) var<storage, read_write> splitCall: array<u32, 4>;   /* the drawing */
/* How strongly the waves of each cascade bend, 1/m, and how high they are, m, with the crests of the first: the largest in every square of 1, 2, 4… cells */
@group(0) @binding(AUTO) var<storage, read_write> fieldOut: array<vec2f>;
@group(0) @binding(AUTO) var<storage, read> field: array<vec2f>;
/* Once per frame: the sides of the view, their normals 1 long, and the end of the sea: outside is what stands above 0; the angles of the rows of the mesh of the screen, 128 steps (fanTh, common/fan.wgsl) */
struct SplitView { sides: array<vec4f, 7>, rows: array<f32, 129> }
@group(0) @binding(AUTO) var<storage, read_write> viewOut: SplitView;
@group(0) @binding(AUTO) var<storage, read> splitView: SplitView;
/* The shift of the coarse cascade with the lean of the crests, m, a cell for a cell, for its own bend and for those of the eight beside it; w — 0…1, does a crest fall over there or is it a ridge */
@group(0) @binding(AUTO) var<storage, read_write> lipOut: array<vec4f>;
@group(0) @binding(AUTO) var<storage, read> lipIn: array<vec4f>;
fn lipAt(p: vec2f) -> vec3f {
  let u = p / TILE1_M; let m = breakAmp(jacT, u);
  if (sea.brk <= 0.0 || m <= 0.0) { return vec3f(0.0); }
  let q = max(breakH(disp1T, disp2T, p, TILE1_M) / (0.5 * sea.hs + 0.3), 0.0); let lam = sea.brk * (0.25 * sea.hsW + 0.2) * BRK_GAIN * m * breakPhi(q); let n = breakDir(jacT, u, sea.windD) * lam;
  return vec3f(n.x, -0.25 * lam * q, n.y);
}
fn shiftOf(c: u32, p: vec2i) -> vec3f {
  let q = p & vec2i(255);
  if (c == 0u) { return lipIn[q.y * 256 + q.x].xyz; }
  if (c == 1u) { return textureLoad(disp2T, q, 0).xyz; }
  return textureLoad(disp3T, q, 0).xyz;
}
@compute @workgroup_size(8, 8) fn mainLip(@builtin(global_invocation_id) g: vec3u) {
  let s = TILE1_M / 256.0; let p = (vec2f(g.xy) + 0.5) * s; let e = sea.windD * s;
  /* it falls over where the lean gets less ahead, along the wind: there the water runs over the water before it. The ridge is the narrow strip where a large wave is pressed together most. The back of a wave is neither, its own bend is enough */
  let falls = dot(lipAt(p - e).xz - lipAt(p + e).xz, sea.windD) / (2.0 * s); let j = textureLoad(jacT, g.xy, 0);
  let ridge = smoothstep(0.45, 0.2, (1.0 - j.x) * (1.0 - j.y) - j.z * j.z) * smoothstep(0.25, 0.75, breakH(disp1T, disp2T, p, TILE1_M) / (0.5 * sea.hs + 0.3));
  lipOut[g.y * 256u + g.x] = vec4f(textureLoad(disp1T, g.xy, 0).xyz + lipAt(p), max(smoothstep(0.08, 0.35, falls), SPLIT_RIDGE * ridge));
}
@compute @workgroup_size(8, 8) fn mainField(@builtin(global_invocation_id) g: vec3u) {
  let c = g.z; let p = vec2i(g.xy); let x = vec2i(1, 0); let y = vec2i(0, 1); let s = array<f32, 3>(TILE1_M, TILE2_M, TILE3_M)[c] / 256.0; let D = shiftOf(c, p);
  let xx = shiftOf(c, p + x) - 2.0 * D + shiftOf(c, p - x); let yy = shiftOf(c, p + y) - 2.0 * D + shiftOf(c, p - y); let xy = 0.25 * (shiftOf(c, p + x + y) - shiftOf(c, p + x - y) - shiftOf(c, p - x + y) + shiftOf(c, p - x - y));
  let b = sqrt(xx * xx + yy * yy + 2.0 * xy * xy) / (s * s); var crest = 0.0;
  if (c == 0u) { crest = lipIn[p.y * 256 + p.x].w; }
  /* aside a point is seen to go wrong only by what lies on the water: it counts for less */
  fieldOut[fieldAt(c, 0u, g.xy)] = vec2f(b.y + 0.25 * length(b.xz), bitcast<f32>(pack2x16float(vec2f(abs(D.y) + 0.25 * length(D.xz), crest))));
}
@compute @workgroup_size(8, 8) fn mainMost(@builtin(global_invocation_id) g: vec3u) {
  let l = level.l;
  if (any(g.xy >= vec2u(256u >> l))) { return; }
  var a = 0.0; var b = vec2f(0.0);
  for (var k = 0u; k < 4u; k++) { let v = fieldOut[fieldAt(g.z, l - 1u, 2u * g.xy + vec2u(k & 1u, k >> 1u))]; a = max(a, v.x); b = max(b, unpack2x16float(bitcast<u32>(v.y))); }
  fieldOut[fieldAt(g.z, l, g.xy)] = vec2f(a, bitcast<f32>(pack2x16float(b)));
}
/* How coarse the waves are drawn at the distance d of the rest points, m: as at the nodes (scene/nodes.wgsl), but by the distance alone, for a point is the same in every triangle */
fn softOf(d: f32) -> f32 { let s = SPLIT_SOFT * (d * d + cam.fan.x * cam.fan.x) / cam.fan.x; let keep = sea.farWave.x / 16.0; return select(s, mix(s, keep, sea.farWave.y), s > keep); }
/* The cubic B-spline by its 16 texels in 4 samples of the hardware filter: under a bilinear one the waves of a few cells pulse in place instead of running. The spectrum of the displacement makes up for its smoothing (simulation/fft_first.frag).
   Its weights are coarse, and a height is wrong by up to 3 mm; but a corner stands at its place in the sea, so the error stays with it and nothing trembles */
fn splineFast(tex: texture_2d<f32>, uv: vec2f) -> vec4f {
  let q = uv * 256.0 - 0.5; let i = floor(q); let f = q - i; let x = cubicW(f.x); let y = cubicW(f.y); let s = vec2f(x.x + x.y, y.x + y.y);
  let a = (i - 0.5 + vec2f(x.y, y.y) / s) / 256.0; let b = (i + 1.5 + vec2f(x.w, y.w) / (1.0 - s)) / 256.0;
  return mix(mix(textureSampleLevel(tex, wrapS, b, 0.0), textureSampleLevel(tex, wrapS, vec2f(a.x, b.y), 0.0), s.x), mix(textureSampleLevel(tex, wrapS, vec2f(b.x, a.y), 0.0), textureSampleLevel(tex, wrapS, a, 0.0), s.x), s.y);
}
fn surfaceAt(p: vec2f) -> vec4f {
  let sf = softOf(distance(p, cam.eyeXZ)); let u1 = p / TILE1_M; let u2 = tile2(p); let u3 = tile3(p); let l = max(log2(sf) + log2(256.0 / vec3f(TILE1_M, TILE2_M, TILE3_M)), vec3f(0.0));
  var a = textureSampleLevel(disp1T, wrapS, u1, l.x); var b = textureSampleLevel(disp2T, wrapS, u2, l.y); var c = textureSampleLevel(disp3T, wrapS, u3, l.z);
  if (l.x < 1.0) { a = mix(splineFast(disp1T, u1), a, smoothstep(0.5, 1.0, l.x)); }
  if (l.y < 1.0) { b = mix(splineFast(disp2T, u2), b, smoothstep(0.5, 1.0, l.y)); }
  if (l.z < 1.0) { c = mix(splineFast(disp3T, u3), c, smoothstep(0.5, 1.0, l.z)); }
  let lip = lipAt(p);
  let own = vec3f(0.0, wakeLift(p, sf), 0.0);   /* what a body changes */
  return vec4f(vec3f(p.x, 0.0, p.y) + own + a.xyz + b.xyz + c.xyz + lip, bitcast<f32>(pack2x16float(lip.xz)));
}
/* The worth of the middle p of a side 2h long: by how many pixels at most the waves leave a straight side there, over what is allowed */
fn worth(p: vec2f, h: f32) -> f32 {
  let R = SPLIT_DISC * h; let d = distance(p, cam.eyeXZ + cam.shift); let near = max(d - R, 0.0); let up = max(max(abs(cam.eye.y) - 0.6 * sea.hs, 0.3 * max(cam.above, cam.depth)), 0.1); let r = sqrt(near * near + up * up); let soft = softOf(near);
  var miss = 0.0; var crest = 0.0;
  for (var c = 0u; c < 3u; c++) {
    let s = array<f32, 3>(TILE1_M, TILE2_M, TILE3_M)[c] / 256.0; var u = p / TILE1_M; if (c == 1u) { u = tile2(p); } else if (c == 2u) { u = tile3(p); }
    let q = R / s + 0.5; let l = u32(clamp(ceil(log2(max(q / 1.5, 1.0))), 0.0, 8.0)); let n = i32(256u >> l); let z = f32(1u << l); let from_ = vec2i(floor((u * 256.0 - q) / z)); let to = min(vec2i(floor((u * 256.0 + q) / z)), from_ + n - 1);
    var a = 0.0; var b = vec2f(0.0);
    for (var y = from_.y; y <= to.y; y++) { for (var x = from_.x; x <= to.x; x++) { let v = field[fieldAt(c, l, vec2u(vec2i(x, y) & vec2i(n - 1)))]; a = max(a, v.x); b = max(b, unpack2x16float(bitcast<u32>(v.y))); } }
    let k = 2.0 * soft / array<f32, 3>(max(sea.farWave.x, 25.0), 25.0, 7.0)[c]; let left = 1.0 / (1.0 + k * k);   /* what the smoothing leaves of the longest waves of the cascade */
    miss += min(0.5 * h * h * a, 2.0 * b.x) * left; crest = max(crest, b.y);
  }
  if (waveNear(p, R)) { let b = wakeBend(p, R); let k = 0.7 * soft; miss += 2.0 * min(0.5 * h * h * b.x, 2.0 * b.y) / (1.0 + k * k); }   /* what a body changes: looked at from near by */
  let need = miss * clamp((d + R) / r, 0.35, 1.0) * (1.0 + SPLIT_CREST * crest) / (sea.split * bitcast<f32>(atomicLoad(&count[4])));
  let long = 2.0 * h / r; let seen = long / sea.pixAng;   /* the side: a share of the way to it; pixels, if it stood across the view */
  return max(min(need / (r * sea.pixAng), seen / SPLIT_LEAST), max(long / SPLIT_DEEP, seen / SPLIT_WIDE * sqrt(up / r)));
}
/* May anything of two triangles be in the frame, that have the side s, t in common and p and q across from it. m — how far the waves may leave their planes: less than half of the longest side, and less than their height */
fn mayShow(s: vec3f, t: vec3f, p: vec3f, q: vec3f, half: f32) -> vec2<bool> {
  let m = min(half, sea.hs + 0.2); var out = vec2<bool>(false);
  for (var i = 0; i < 7; i++) { let n = splitView.sides[i]; let k = m - n.w; out = out | (vec2<bool>(min(dot(n.xyz, s), dot(n.xyz, t)) > k) & vec2<bool>(dot(n.xyz, p) > k, dot(n.xyz, q) > k)); }
  return !out;
}
fn next(a: vec4f, b: vec4f, c: vec4f, at: vec4i) { let i = atomicAdd(&count[0], 1u); if (i < arrayLength(&trisNow)) { trisNow[i].a = a; trisNow[i].b = b; trisNow[i].c = c; trisNow[i].at = at; } }
@compute @workgroup_size(1) fn mainStart() {
  let n = 2u * atomicLoad(&count[1]); let most = arrayLength(&trisNow); var k = max(bitcast<f32>(atomicLoad(&count[4])), 1.0);
  if (n > most / 10u * 8u) { k *= 1.2; } else if (n < most / 10u * 6u) { k = max(0.98 * k, 1.0); }
  atomicStore(&count[4], bitcast<u32>(k)); for (var i = 0; i < 4; i++) { atomicStore(&count[i], 0u); } atomicStore(&count[5], 0u);
  let v = transpose(cam.vp); let sides = array<vec4f, 7>(v[0] - v[3], -v[0] - v[3], v[1] - v[3], -v[1] - v[3], -v[3], v[2] - v[3], vec4f(cam.fanF.x, 0.0, cam.fanF.y, -dot(cam.fanF, cam.eyeXZ) - sea.fanR));
  for (var i = 0; i < 7; i++) { viewOut.sides[i] = sides[i] / max(length(sides[i].xyz), 1e-12); }
}
@compute @workgroup_size(64) fn mainRows(@builtin(global_invocation_id) g: vec3u) { if (g.x <= 128u) { viewOut.rows[g.x] = fanTh(f32(g.x) / 128.0); } }
@compute @workgroup_size(8, 8) fn mainBase(@builtin(global_invocation_id) g: vec3u) {
  let side = f32(SPLIT_BASE) * SPLIT_UNIT; let q = vec2i(g.xy) - SPLIT_AROUND + vec2i(floor(cam.eyeXZ / side)); let o = q * SPLIT_BASE; let S = SPLIT_BASE; let H = S / 2;
  let c0 = restOf(o + H);   /* the waves carry the water no farther than twice their height from its place at rest, the lean of a breaking crest included */
  if (!ballInView(cam.vp, vec3f(c0.x, 0.0, c0.y), 0.7072 * side + 2.0 * sea.hs + 2.0) || dot(c0 - cam.eyeXZ, cam.fanF) > sea.fanR + side + 2.0 * sea.hs) { return; }
  let a = surfaceAt(restOf(o)); let b = surfaceAt(restOf(o + vec2i(S, 0))); let c = surfaceAt(restOf(o + S)); let d = surfaceAt(restOf(o + vec2i(0, S)));
  let half = 0.7072 * side;   /* of the longest side of both */
  if (((q.x + q.y) & 1) == 0) { let see = mayShow(a.xyz, c.xyz, b.xyz, d.xyz, half); if (see.x) { next(a, c, b, vec4i(o + vec2i(S, 0), -H, H)); } if (see.y) { next(c, a, d, vec4i(o + vec2i(0, S), H, -H)); } }
  else { let see = mayShow(b.xyz, d.xyz, a.xyz, c.xyz, half); if (see.x) { next(d, b, a, vec4i(o, H, H)); } if (see.y) { next(b, d, c, vec4i(o + S, -H, -H)); } }
}
@compute @workgroup_size(1) fn mainNext() {
  let from_ = atomicLoad(&count[3]); let to = min(atomicLoad(&count[0]), arrayLength(&trisNow));
  atomicStore(&count[2], from_); atomicStore(&count[3], to);
}
/* The place of a rest point in the even mesh of the screen (scene/nodes.wgsl), where stands what changes slowly */
fn inNodes(p: vec2f) -> vec2f { let d = p - cam.shift * exp(-distance(p, cam.eyeXZ) / cam.fanL) - cam.eyeXZ; return clamp(vec2f(fanAcross(d), rowOf(atan2(cam.fan.x, dot(d, cam.fanF)))), vec2f(-0.5), vec2f(1.5)); }
/* The row of the angle th, as fanOf of common/fan.wgsl finds it, by the table of the frame */
fn rowOf(th: f32) -> f32 {
  if (th > splitView.rows[0]) { return -0.01; } if (th < splitView.rows[128]) { return 1.01; }
  var lo = 0; for (var k = 64; k > 0; k >>= 1u) { if (splitView.rows[lo + k] > th) { lo += k; } }
  let a = splitView.rows[lo]; let b = splitView.rows[lo + 1]; return (f32(lo) + clamp((a - th) / max(a - b, 1e-7), 0.0, 1.0)) / 128.0;
}
@compute @workgroup_size(64) fn mainSplit(@builtin(global_invocation_id) g: vec3u) {
  let to = atomicLoad(&count[3]); for (var i = atomicLoad(&count[2]) + g.x; i < to; i += SPLIT_LANES) { divide(i); }
}
/* What a halving gives: more — 0: the triangle stays as it is, else 1, and + 2, + 4 — its first and its second half may be seen */
struct Cut { more: u32, x: Tri, y: Tri }
fn cut(t: Tri) -> Cut {
  var o: Cut; let c = t.at.xy; let d = t.at.zw; let m = c + d; let p = restOf(m); let v = worth(p, length(vec2f(d)) * SPLIT_UNIT);
  if (v <= 1.0 || dot(d, d) <= 1 || atomicLoad(&count[0]) + atomicLoad(&count[5]) + 4096u >= arrayLength(&trisNow)) { return o; }
  let P = surfaceAt(p); let w = min((v - 1.0) / SPLIT_OUT, 1.0); let lip = mix(0.5 * (unpack2x16float(bitcast<u32>(t.a.w)) + unpack2x16float(bitcast<u32>(t.b.w))), unpack2x16float(bitcast<u32>(P.w)), w);
  let M = vec4f(mix(0.5 * (t.a.xyz + t.b.xyz), P.xyz, w), bitcast<f32>(pack2x16float(lip))); let e = turned(d);
  let see = mayShow(t.c.xyz, M.xyz, t.a.xyz, t.b.xyz, 0.7072 * length(vec2f(d)) * SPLIT_UNIT);
  o.more = 1u + select(0u, 2u, see.x) + select(0u, 4u, see.y); o.x = Tri(t.c, t.a, M, vec4i(m, (e - d) / 2)); o.y = Tri(t.b, t.c, M, vec4i(m, (-e - d) / 2));
  return o;
}
fn stays(i: u32) { let k = atomicAdd(&count[1], 1u); if (k < arrayLength(&trisSeen)) { trisSeen[k] = i; } }
/* A triangle of the list halved twice in one step. What is still to be divided goes to the next one */
fn divide(i: u32) {
  let o = cut(trisNow[i]); if (o.more == 0u) { stays(i); return; }
  for (var k = 0u; k < 2u; k++) {
    if ((o.more & (2u << k)) == 0u) { continue; }
    var t = o.x; if (k == 1u) { t = o.y; }
    let q = cut(t);
    if (q.more == 0u) { let j = arrayLength(&trisNow) - 1u - atomicAdd(&count[5], 1u); trisNow[j].a = t.a; trisNow[j].b = t.b; trisNow[j].c = t.c; trisNow[j].at = t.at; stays(j); continue; }
    if ((q.more & 2u) != 0u) { next(q.x.a, q.x.b, q.x.c, q.x.at); } if ((q.more & 4u) != 0u) { next(q.y.a, q.y.b, q.y.c, q.y.at); }
  }
}
/* When all is divided: how many triangles stay, for the drawing and for the last pass */
@compute @workgroup_size(1) fn mainEnd() { let n = min(atomicLoad(&count[1]), arrayLength(&trisSeen)); splitCall = array<u32, 4>(3u * n, 1u, 0u, 0u); }
/* What every pixel of a triangle would count anew, once for each of those that stay (TriReady, common/header.wgsl): the place in the mesh of the screen with what is known of the cells there (scene/cells.wgsl), and the weights of the corners. Those are
   counted from the ray to the middle of the triangle: by its sides, long and narrow as it is seen far away, 32 bits are too few. A pass of its own: the way back through the rows (fanOf) is the longest count here, and among the triangles that divide each group of 64 paid for both */
@compute @workgroup_size(64) fn mainStay(@builtin(global_invocation_id) g: vec3u) {
  let n = min(atomicLoad(&count[1]), arrayLength(&trisSeen)); for (var i = g.x; i < n; i += SPLIT_LANES) { ready(i); }
}
fn ready(at_: u32) {
  let t = trisNow[trisSeen[at_]]; let at = t.at; let c = at.xy; let d = at.zw; let m = c + d;
  let a = inNodes(restOf(m + turned(d))); let b = inNodes(restOf(m - turned(d))); let e = inNodes(restOf(c)); let n = vec2i(cam.grid);
  let lo = clamp(vec2i(floor(min(a, min(b, e)) * cam.grid)) - 1, vec2i(0), n - 1); let hi = clamp(vec2i(floor(max(a, max(b, e)) * cam.grid)) + 1, lo, min(lo + 23, n - 1)); var bits = 0u;
  for (var y = lo.y; y <= hi.y; y++) { for (var x = lo.x; x <= hi.x; x++) { bits |= cells[y * n.x + x]; } }
  let A = t.a.xyz - cam.eye; let B = t.b.xyz - cam.eye; let C = t.c.xyz - cam.eye; let r = cam.right / dot(cam.right, cam.right); let u = cam.up / dot(cam.up, cam.up); let o = A + B + C;
  let mid = round((clamp(vec2f(dot(o, r), dot(o, u)) / max(dot(o, cam.fwd), 0.1), vec2f(-1.0), vec2f(1.0)) + 1.0) / sea.pxS); let s = mid * sea.pxS - 1.0;
  let x = r - cam.fwd * s.x; let y = u - cam.fwd * s.y; let X = vec3f(dot(A, x), dot(B, x), dot(C, x)); let Y = vec3f(dot(A, y), dot(B, y), dot(C, y)); let F = vec3f(dot(A, cam.fwd), dot(B, cam.fwd), dot(C, cam.fwd));
  var k = X.yzx * Y.zxy - Y.yzx * X.zxy; let vol = dot(k, F); let z = 1.0 / select(1e-20, vol, abs(vol) > 1e-20); k *= z;
  let kx = (Y.yzx * F.zxy - F.yzx * Y.zxy) * (sea.pxS.x * z); let ky = (F.yzx * X.zxy - X.yzx * F.zxy) * (sea.pxS.y * z);
  readyOut[at_] = TriReady(restOf(c), vec2f(d) * SPLIT_UNIT, array<f32, 9>(k.x, k.y, k.z, kx.x, kx.y, kx.z, ky.x, ky.y, ky.z), u32(mid.x) | (u32(mid.y) << 16u),
    array<u32, 3>(pack2x16unorm(0.5 * a + 0.25), pack2x16unorm(0.5 * b + 0.25), pack2x16unorm(0.5 * e + 0.25)), array<u32, 3>(bitcast<u32>(t.a.w), bitcast<u32>(t.b.w), bitcast<u32>(t.c.w)), bits);
}
