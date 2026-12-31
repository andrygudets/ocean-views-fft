/* The mesh of the floor: triangles halved where the ground bends (common/halving.wgsl), dense on slopes, edges and ridges, sparse on even sand. Their corners stand on a lattice of the world, 1/32 m, the first ones 128 m apart, at the corners of the floor tile.
   The ground does not move: how strongly it bends is found once, when a floor appears (mainField, mainMost). Which triangles there are is found anew for every view: only what is in it, as fine as its pixels ask for */
struct Look { bent: f32, range: f32, miss: f32 }   /* bent — 1: for the picture that the water looks into, by the wider camera and bent rays; range — how far, m; miss — how many of its pixels the mesh may miss the ground by, from above */
@group(0) @binding(AUTO) var<uniform> look: Look;
struct FieldOf { l: u32, layer: u32 }
@group(0) @binding(AUTO) var<uniform> fieldOf: FieldOf;
@group(0) @binding(AUTO) var<storage, read_write> bitsNow: array<Bit>;
@group(0) @binding(AUTO) var<storage, read_write> bitsSeen: array<u32>;
@group(0) @binding(AUTO) var<storage, read_write> count: array<atomic<u32>, 5>;   /* as in scene/split.wgsl, without the exactness */
const BITS_LANES: u32 = 4096u;
@group(0) @binding(AUTO) var<storage, read_write> splitCall: array<u32, 4>;       /* the drawing */
@group(0) @binding(AUTO) var<storage, read_write> fieldOut: array<vec2f>;         /* a layer for the tile and for every map: how strongly the ground bends, 1/m, and its highest place, m */
@group(0) @binding(AUTO) var<storage, read> field: array<vec2f>;
const TILE_UNITS: i32 = 4096;   /* 128 m */
const SAND_NEAR: f32 = 15.0;    /* at this distance, m, the waves of the sand count for half */
const BIT_LEAST: i32 = 16;      /* square of the smallest half of a longest side, units: 0.125 m, for the cells of the tile are 0.25 m */
/* Slope of the ground at a cell of the layer c: of the tile, or of a map */
fn slopeOf(c: u32, p: vec2i) -> vec2f {
  if (c == 0u) { return (textureLoad(floorAT, p & vec2i(i32(FT_N) - 1), 0, 0).gb * 2.0 - 1.0) * FT_SR; }
  return (textureLoad(floorAT, clamp(p, vec2i(0), vec2i(i32(FT_N) - 1)), c, 0).gb * 1023.0 - 512.0) / 511.0;
}
@compute @workgroup_size(8, 8) fn mainField(@builtin(global_invocation_id) g: vec3u) {
  let c = fieldOf.layer; var cell = vec2f(FT_D); if (c > 0u) { cell = 1.0 / (sea.floorMap.zw * FT_N); } var a = 0.0; var top = -1e9;
  for (var k = 0; k < 4; k++) {
    let p = 2 * vec2i(g.xy) + vec2i(k & 1, k >> 1); let x = (slopeOf(c, p + vec2i(1, 0)) - slopeOf(c, p - vec2i(1, 0))) / (2.0 * cell.x); let y = (slopeOf(c, p + vec2i(0, 1)) - slopeOf(c, p - vec2i(0, 1))) / (2.0 * cell.y);
    var b = length(vec4f(x, y)); let h = textureLoad(floorAT, p, c, 0).r;
    if (c > 0u) { let s = slopeOf(c, p); b += dot(s, s) / (2.0 * FT_SOFT); top = max(top, sea.floorMapH.x + sea.floorMapH.y * h); } else { top = max(top, FT_H0 + FT_HR * h); }   /* a map bends to its limit too (floorGround) */
    a = max(a, b);
  }
  fieldOut[fieldAt(c, 0u, g.xy)] = vec2f(a, top);
}
@compute @workgroup_size(8, 8) fn mainMost(@builtin(global_invocation_id) g: vec3u) {
  let l = fieldOf.l; let c = fieldOf.layer;
  if (any(g.xy >= vec2u(256u >> l))) { return; }
  let q = 2u * g.xy; let x = vec2u(1u, 0u); let y = vec2u(0u, 1u);
  fieldOut[fieldAt(c, l, g.xy)] = max(max(fieldOut[fieldAt(c, l - 1u, q)], fieldOut[fieldAt(c, l - 1u, q + x)]), max(fieldOut[fieldAt(c, l - 1u, q + y)], fieldOut[fieldAt(c, l - 1u, q + 1u)]));
}
/* The most of the layer c in a square around u, cells; half — half of its side, cells. The tile repeats, a map ends */
fn mostAt(c: u32, u: vec2f, half: vec2f) -> vec2f {
  let l = u32(clamp(ceil(log2(max(max(half.x, half.y) / 1.5, 1.0))), 0.0, 8.0)); let n = i32(256u >> l); let z = f32(1u << l); var a = vec2i(floor((u - half) / z)); var b = vec2i(floor((u + half) / z));
  if (c > 0u) { a = clamp(a, vec2i(0), vec2i(n - 1)); b = clamp(b, vec2i(0), vec2i(n - 1)); } else { b = min(b, a + n - 1); }
  var m = vec2f(0.0, -1e9);
  for (var y = a.y; y <= b.y; y++) { for (var x = a.x; x <= b.x; x++) { m = max(m, field[fieldAt(c, l, vec2u(vec2i(x, y) & vec2i(n - 1)))]); } }
  return m;
}
/* The worth of the middle p, in the world, of a side 2h long */
fn worth(p: vec2f, h: f32) -> f32 {
  let R = SPLIT_DISC * h; let one = mostAt(0u, p / FT_T * 256.0, vec2f(R / FT_T * 256.0 + 0.5)); let eight = mostAt(0u, ftU8(p) * 256.0, vec2f(R / FT_T * 32.0 + 0.5));
  let sand = one.x + FT_K8 / 64.0 * eight.x; var bend = 0.0; var top = one.y + FT_K8 * (eight.y - FT_HM) + 1.5 - sea.floorDepth - sea.floorDrop;
  if (sea.floorMapH.w > 0.5) {
    var m = vec2f(0.0, -1e9); let half = R * sea.floorMap.zw;
    for (var i = 0; i < sea.floorPlaces; i++) { let u = (p - sea.floorAt[i].xy) * sea.floorMap.zw + 0.5; if (i == 0 || all(abs(u - 0.5) < half + 0.5)) { m = max(m, mostAt(1u + u32(i), u * 256.0, half * 256.0 + 0.5)); } }
    bend += m.x; top += min(m.y, sea.floorMapH.z);
  }
  let d = distance(p - sea.org, cam.eye.xz); let near = max(d - R, 0.0);
  /* The waves of the sand, 6 and 14 m long, are laid out only near by: farther off they are seen by their light alone, which every pixel counts from the relief itself. In the picture for the water they count for less from the start */
  bend += sand * select(1.0, 0.3, look.bent > 0.5) / (1.0 + near * near / (SAND_NEAR * SAND_NEAR));
  let up = max(cam.eye.y - top, 0.3); let r = sqrt(near * near + up * up); var pix = sea.pixAng;
  if (look.bent > 0.5) { let D = floorDeep(); let H = abs(cam.eye.y) + 0.75 * D; pix = cam.objP.z; bend += 0.4 * D / (H * H + near * near); }   /* seen through the water an even floor is a bowl */
  let long = 2.0 * h / r;
  return max(min(0.5 * h * h * bend * clamp((d + R) / r, 0.35, 1.0) / (r * pix * look.miss), long / (pix * SPLIT_LEAST)), long / 2.0);
}
fn mayShow(t: Bit) -> bool {
  let h = length(vec2f(t.at.zw)) * BIT_UNIT; let p = bitCorners(t.at); var c = array<vec3f, 3>(vec3f(p[0].x, t.h.x, p[0].y), vec3f(p[1].x, t.h.y, p[1].y), vec3f(p[2].x, t.h.z, p[2].y)); var v = transpose(cam.vp); var m = h;
  if (min(distance(c[0], cam.eye), min(distance(c[1], cam.eye), distance(c[2], cam.eye))) - 2.0 * h > look.range) { return false; }
  if (look.bent > 0.5) { v = transpose(cam.vPa); m *= 1.4; for (var i = 0; i < 3; i++) { c[i] = cam.eye + oceanBend(c[i] - cam.eye, cam.bendH); } }
  return !(beyond(v[0] - v[3], c[0], c[1], c[2], m) || beyond(-v[0] - v[3], c[0], c[1], c[2], m) || beyond(v[1] - v[3], c[0], c[1], c[2], m) || beyond(-v[1] - v[3], c[0], c[1], c[2], m) || beyond(-v[3], c[0], c[1], c[2], m));
}
fn next(t: Bit) { if (mayShow(t)) { let i = atomicAdd(&count[0], 1u); if (i < arrayLength(&bitsNow)) { bitsNow[i] = t; } } }
@group(0) @binding(AUTO) var<storage, read_write> floorAsked: atomic<u32>;   /* scene/floorseen.wgsl */
@compute @workgroup_size(1) fn mainStart() { for (var i = 0; i < 5; i++) { atomicStore(&count[i], 0u); } }
@compute @workgroup_size(8, 8) fn mainBase(@builtin(global_invocation_id) g: vec3u) {
  /* the picture is for an eye in the air, the floor itself for one in the water; with the lens in the surface both are drawn */
  if (cam.nearSurf < 0.5 && (look.bent > 0.5) == (cam.isUnder > 0.5)) { return; }
  if (look.bent > 0.5 && cam.nearSurf < 0.5 && atomicLoad(&floorAsked) == 0u) { return; }   /* nothing of the floor is noticed through the water anywhere in this frame */
  let q = vec2i(floor((sea.org + cam.eye.xz - look.range) / FT_T)) + vec2i(g.xy); let S = TILE_UNITS; let H = S / 2; let o = q * S;
  let low = -floorDeep(); let high = max(low, 3.0 - sea.floorDepth - sea.floorDrop + select(0.0, min(sea.floorMapH.x + sea.floorMapH.y, sea.floorMapH.z), sea.floorMapH.w > 0.5));
  let m = vec2f(o + H) * BIT_UNIT - sea.org; var c0 = vec3f(m.x, 0.5 * (low + high), m.y); var ball = length(vec2f(0.7072 * FT_T, 0.5 * (high - low) + 4.0)); var view = cam.vp;
  if (look.bent > 0.5) { c0 = cam.eye + oceanBend(c0 - cam.eye, cam.bendH); ball *= 1.4; view = cam.vPa; }
  if (!ballInView(view, c0, ball)) { return; }
  let a = bitHeight(o); let b = bitHeight(o + vec2i(S, 0)); let c = bitHeight(o + S); let d = bitHeight(o + vec2i(0, S));
  if (((q.x + q.y) & 1) == 0) { next(Bit(vec4f(a, c, b, 0.0), vec4i(o + vec2i(S, 0), -H, H))); next(Bit(vec4f(c, a, d, 0.0), vec4i(o + vec2i(0, S), H, -H))); }
  else { next(Bit(vec4f(d, b, a, 0.0), vec4i(o, H, H))); next(Bit(vec4f(b, d, c, 0.0), vec4i(o + S, -H, -H))); }
}
@compute @workgroup_size(1) fn mainNext() {
  let from_ = atomicLoad(&count[3]); let to = min(atomicLoad(&count[0]), arrayLength(&bitsNow));
  atomicStore(&count[2], from_); atomicStore(&count[3], to); splitCall = array<u32, 4>(3u * min(atomicLoad(&count[1]), arrayLength(&bitsSeen)), 1u, 0u, 0u);
}
@compute @workgroup_size(64) fn mainSplit(@builtin(global_invocation_id) g: vec3u) {
  let to = atomicLoad(&count[3]); for (var i = atomicLoad(&count[2]) + g.x; i < to; i += BITS_LANES) { divide(i); }
}
/* As in scene/split.wgsl */
struct Cut { more: u32, x: Bit, y: Bit }
fn cut(t: Bit) -> Cut {
  var o: Cut; let d = t.at.zw; let m = t.at.xy + d; let v = worth(vec2f(m) * BIT_UNIT, length(vec2f(d)) * BIT_UNIT);
  if (v <= 1.0 || dot(d, d) <= BIT_LEAST || atomicLoad(&count[0]) + atomicLoad(&count[4]) + 4096u >= arrayLength(&bitsNow)) { return o; }
  let M = mix(0.5 * (t.h.x + t.h.y), bitHeight(m), min((v - 1.0) / SPLIT_OUT, 1.0)); let e = turned(d);
  o.x = Bit(vec4f(t.h.z, t.h.x, M, 0.0), vec4i(m, (e - d) / 2)); o.y = Bit(vec4f(t.h.y, t.h.z, M, 0.0), vec4i(m, (-e - d) / 2)); o.more = 1u + select(0u, 2u, mayShow(o.x)) + select(0u, 4u, mayShow(o.y));
  return o;
}
fn stays(i: u32) { let k = atomicAdd(&count[1], 1u); if (k < arrayLength(&bitsSeen)) { bitsSeen[k] = i; } }
fn push(t: Bit) { let j = atomicAdd(&count[0], 1u); if (j < arrayLength(&bitsNow)) { bitsNow[j] = t; } }
fn divide(i: u32) {
  let o = cut(bitsNow[i]); if (o.more == 0u) { stays(i); return; }
  for (var k = 0u; k < 2u; k++) {
    if ((o.more & (2u << k)) == 0u) { continue; }
    var t = o.x; if (k == 1u) { t = o.y; }
    let q = cut(t);
    if (q.more == 0u) { let j = arrayLength(&bitsNow) - 1u - atomicAdd(&count[4], 1u); bitsNow[j] = t; stays(j); continue; }
    if ((q.more & 2u) != 0u) { push(q.x); } if ((q.more & 4u) != 0u) { push(q.y); }
  }
}
