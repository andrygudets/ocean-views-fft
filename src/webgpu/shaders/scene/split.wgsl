/* The surface of the water: triangles that stand in the sea and not on the screen. The first ones have their corners at the nodes of the coarse cascade, 32 of its cells apart, and lie along its axes; each is halved by the middle of its longest side as long
   as the surface would miss the waves there by too many pixels. Only what is in the frame, with a margin for the waves, is divided; every frame begins anew.
   No holes: a middle is judged by its own place alone, so the triangles on both sides of it agree; and its worth falls with every halving, because it is the most that is found in a disc around it, and the disc of a middle holds those of all the
   middles that hang on it (SPLIT_DISC). So a triangle never divides beside one that has stopped a step before.
   No jumps: a new corner stands in the middle of its side and goes to its place in the waves while its worth grows from 1 to 1 + SPLIT_OUT */
const SPLIT_BASE: i32 = 4096;       /* side of the first triangles, in units of 1/128 of a cell of the coarse cascade */
const SPLIT_AROUND: i32 = 44;       /* so many of them each way from the camera */
const SPLIT_CREST: f32 = 2.0;       /* where a crest is steep or breaks, 1 + this times more exact */
const SPLIT_WIDE: f32 = 96.0;       /* no side longer than this on the screen, pixels, nor than SPLIT_DEEP of the way to it: what stands at the corners is taken as even between them. Seen flat, as at the horizon, a triangle is
                                       thin already and may be longer */
const SPLIT_DEEP: f32 = 0.5;
const SPLIT_SOFT: f32 = 0.0077;     /* as FAR_SOFT of scene/nodes.wgsl */
struct Level { l: u32 }
@group(0) @binding(AUTO) var<uniform> level: Level;
@group(0) @binding(AUTO) var<storage, read_write> trisNow: array<Tri>;
@group(0) @binding(AUTO) var<storage, read_write> trisSeen: array<u32>;
@group(0) @binding(AUTO) var<storage, read_write> count: array<atomic<u32>, 5>;   /* triangles made, those that stay, from which to which the step goes; how much less exact the mesh is while there are too many */
@group(0) @binding(AUTO) var<storage, read_write> splitCall: array<u32, 7>;   /* the drawing; the next step */
/* How strongly the waves of each cascade bend, 1/m, and how high they are, m, with the crests of the first: the largest in every square of 1, 2, 4… cells */
@group(0) @binding(AUTO) var<storage, read_write> fieldOut: array<vec2f>;
@group(0) @binding(AUTO) var<storage, read> field: array<vec2f>;
fn lipAt(p: vec2f) -> vec3f {
  let u = p / sea.l1; let m = breakAmp(jacT, u);
  if (sea.brk <= 0.0 || m <= 0.0) { return vec3f(0.0); }
  let q = max(breakH(disp1T, disp2T, p, sea.l1) / (0.5 * sea.hs + 0.3), 0.0); let lam = sea.brk * (0.25 * sea.hsW + 0.2) * BRK_GAIN * m * breakPhi(q); let n = breakDir(jacT, u, vec2f(cos(sea.windAng), sin(sea.windAng))) * lam;
  return vec3f(n.x, -0.25 * lam * q, n.y);
}
fn shiftOf(c: u32, p: vec2i) -> vec3f {
  let q = p & vec2i(255);
  if (c == 0u) { return textureLoad(disp1T, q, 0).xyz + lipAt((vec2f(q) + 0.5) * TILE1_M / 256.0); }
  if (c == 1u) { return textureLoad(disp2T, q, 0).xyz; }
  return textureLoad(disp3T, q, 0).xyz;
}
@compute @workgroup_size(8, 8) fn mainField(@builtin(global_invocation_id) g: vec3u) {
  let c = g.z; let p = vec2i(g.xy); let x = vec2i(1, 0); let y = vec2i(0, 1); let s = array<f32, 3>(TILE1_M, TILE2_M, TILE3_M)[c] / 256.0; let D = shiftOf(c, p);
  let xx = shiftOf(c, p + x) - 2.0 * D + shiftOf(c, p - x); let yy = shiftOf(c, p + y) - 2.0 * D + shiftOf(c, p - y); let xy = 0.25 * (shiftOf(c, p + x + y) - shiftOf(c, p + x - y) - shiftOf(c, p - x + y) + shiftOf(c, p - x - y));
  let b = sqrt(xx * xx + yy * yy + 2.0 * xy * xy) / (s * s); var crest = 0.0;
  if (c == 0u) { let j = textureLoad(jacT, p, 0); crest = max(smoothstep(sea.brkLow, 1.0, j.a), smoothstep(0.55, 0.25, (1.0 - j.x) * (1.0 - j.y) - j.z * j.z)); }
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
fn surfaceAt(p: vec2f) -> vec4f {
  let sf = softOf(distance(p, cam.eyeXZ)); let u1 = p / sea.l1; let u2 = tile2(p); let u3 = tile3(p); let l = log2(max(sf * 256.0 / vec3f(TILE1_M, TILE2_M, TILE3_M), vec3f(1.0)));
  var a = textureSampleLevel(disp1T, wrapS, u1, l.x); var b = textureSampleLevel(disp2T, wrapS, u2, l.y); var c = textureSampleLevel(disp3T, wrapS, u3, l.z);
  if (l.x < 1.0) { a = mix(bspline(disp1T, u1), a, smoothstep(0.5, 1.0, l.x)); }
  if (l.y < 1.0) { b = mix(bspline(disp2T, u2), b, smoothstep(0.5, 1.0, l.y)); }
  if (l.z < 1.0) { c = mix(bspline(disp3T, u3), c, smoothstep(0.5, 1.0, l.z)); }
  let lip = lipAt(p);
  return vec4f(vec3f(p.x, 0.0, p.y) + a.xyz + b.xyz + c.xyz + lip, bitcast<f32>(pack2x16float(lip.xz)));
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
  let need = miss * clamp((d + R) / r, 0.35, 1.0) * (1.0 + SPLIT_CREST * crest) / (sea.split * bitcast<f32>(atomicLoad(&count[4])));
  let long = 2.0 * h / r; let seen = long / sea.pixAng;   /* the side: a share of the way to it; pixels, if it stood across the view */
  return max(min(need / (r * sea.pixAng), seen / SPLIT_LEAST), max(long / SPLIT_DEEP, seen / SPLIT_WIDE * sqrt(up / r)));
}
/* May anything of the triangle be in the frame: its waves leave its plane by less than half of its longest side, and by less than their height */
fn mayShow(t: Tri) -> bool {
  let h = length(vec2f(t.at.zw)) * SPLIT_UNIT; let m = min(h, sea.hs + 0.2); let v = transpose(cam.vp); let a = t.a.xyz; let b = t.b.xyz; let c = t.c.xyz; let F = vec4f(cam.fanF.x, 0.0, cam.fanF.y, -dot(cam.fanF, cam.eyeXZ) - sea.fanR);
  return !(beyond(v[0] - v[3], a, b, c, m) || beyond(-v[0] - v[3], a, b, c, m) || beyond(v[1] - v[3], a, b, c, m) || beyond(-v[1] - v[3], a, b, c, m) || beyond(-v[3], a, b, c, m) || beyond(v[2] - v[3], a, b, c, m) || beyond(F, a, b, c, m));
}
fn next(t: Tri) { if (mayShow(t)) { let i = atomicAdd(&count[0], 1u); if (i < arrayLength(&trisNow)) { trisNow[i] = t; } } }
@compute @workgroup_size(1) fn mainStart() {
  let n = atomicLoad(&count[0]); let most = arrayLength(&trisNow); var k = max(bitcast<f32>(atomicLoad(&count[4])), 1.0);
  if (n > most / 10u * 8u) { k *= 1.2; } else if (n < most / 10u * 6u) { k = max(0.98 * k, 1.0); }
  atomicStore(&count[4], bitcast<u32>(k)); for (var i = 0; i < 4; i++) { atomicStore(&count[i], 0u); }
}
@compute @workgroup_size(8, 8) fn mainBase(@builtin(global_invocation_id) g: vec3u) {
  let side = f32(SPLIT_BASE) * SPLIT_UNIT; let q = vec2i(g.xy) - SPLIT_AROUND + vec2i(floor(cam.eyeXZ / side)); let o = q * SPLIT_BASE; let S = SPLIT_BASE; let H = S / 2;
  let c0 = restOf(o + H);   /* the waves carry the water no farther than twice their height from its place at rest, the lean of a breaking crest included */
  if (!ballInView(cam.vp, vec3f(c0.x, 0.0, c0.y), 0.7072 * side + 2.0 * sea.hs + 2.0) || dot(c0 - cam.eyeXZ, cam.fanF) > sea.fanR + side + 2.0 * sea.hs) { return; }
  let a = surfaceAt(restOf(o)); let b = surfaceAt(restOf(o + vec2i(S, 0))); let c = surfaceAt(restOf(o + S)); let d = surfaceAt(restOf(o + vec2i(0, S)));
  if (((q.x + q.y) & 1) == 0) { next(Tri(a, c, b, vec4i(o + vec2i(S, 0), -H, H), vec4u(0u))); next(Tri(c, a, d, vec4i(o + vec2i(0, S), H, -H), vec4u(0u))); }
  else { next(Tri(d, b, a, vec4i(o, H, H), vec4u(0u))); next(Tri(b, d, c, vec4i(o + S, -H, -H), vec4u(0u))); }
}
@compute @workgroup_size(1) fn mainNext() {
  let from_ = atomicLoad(&count[3]); let to = min(atomicLoad(&count[0]), arrayLength(&trisNow));
  atomicStore(&count[2], from_); atomicStore(&count[3], to); splitCall = array<u32, 7>(3u * min(atomicLoad(&count[1]), arrayLength(&trisSeen)), 1u, 0u, 0u, (to - from_ + 63u) / 64u, 1u, 1u);
}
/* The place of a rest point in the even mesh of the screen (scene/nodes.wgsl), where stands what changes slowly */
fn inNodes(p: vec2f) -> vec2f { return clamp(fanOf(p - cam.shift * exp(-distance(p, cam.eyeXZ) / cam.fanL)), vec2f(-0.5), vec2f(1.5)); }
@compute @workgroup_size(64) fn mainSplit(@builtin(global_invocation_id) g: vec3u) {
  let i = atomicLoad(&count[2]) + g.x;
  if (i >= atomicLoad(&count[3])) { return; }
  var t = trisNow[i]; let c = t.at.xy; let d = t.at.zw; let m = c + d; let p = restOf(m); let v = worth(p, length(vec2f(d)) * SPLIT_UNIT);
  if (v > 1.0 && dot(d, d) > 1 && atomicLoad(&count[0]) + 128u < arrayLength(&trisNow)) {
    let P = surfaceAt(p); let w = min((v - 1.0) / SPLIT_OUT, 1.0); let lip = mix(0.5 * (unpack2x16float(bitcast<u32>(t.a.w)) + unpack2x16float(bitcast<u32>(t.b.w))), unpack2x16float(bitcast<u32>(P.w)), w);
    let M = vec4f(mix(0.5 * (t.a.xyz + t.b.xyz), P.xyz, w), bitcast<f32>(pack2x16float(lip))); let e = turned(d);
    next(Tri(t.c, t.a, M, vec4i(m, (e - d) / 2), vec4u(0u))); next(Tri(t.b, t.c, M, vec4i(m, (-e - d) / 2), vec4u(0u)));
    return;
  }
  /* it stays: its place in the mesh of the screen and what is known of the cells there (scene/cells.wgsl) */
  let a = inNodes(restOf(m + turned(d))); let b = inNodes(restOf(m - turned(d))); let e = inNodes(restOf(c)); let n = vec2i(cam.grid);
  let lo = clamp(vec2i(floor(min(a, min(b, e)) * cam.grid)) - 1, vec2i(0), n - 1); let hi = clamp(vec2i(floor(max(a, max(b, e)) * cam.grid)) + 1, lo, min(lo + 23, n - 1)); var bits = 0u;
  for (var y = lo.y; y <= hi.y; y++) { for (var x = lo.x; x <= hi.x; x++) { bits |= cells[y * n.x + x]; } }
  trisNow[i].more = vec4u(pack2x16unorm(0.5 * a + 0.25), pack2x16unorm(0.5 * b + 0.25), pack2x16unorm(0.5 * e + 0.25), bits);
  let k = atomicAdd(&count[1], 1u); if (k < arrayLength(&trisSeen)) { trisSeen[k] = i; }
}
