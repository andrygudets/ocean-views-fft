/* What a body changes in the water around it: the equations of Navier and Stokes, counted only for the difference from the sea without the body. Where the body has changed nothing the difference is 0 and stays 0.
   The water is FLOW_K layers under the surface that go up and down with the waves, thin above, where short waves live, thick below. One height to a column: a crest does not fall over. A column stands on a rest point of the sea that the current carries along, so neither the waves nor the current move anything through the grid, only the
   difference itself does. The grid has FLOW_N × FLOW_N columns and repeats: a column keeps its texel while the middle goes on with the body, and the sampler that repeats does the rest. Counted is a trapezoid down the current (flowShape), as large as the waves of the body are seen in this wind; at its edges the difference fades. The page knows the trapezoid and lays it out in pieces of 1 m (tiles; flowTiles, webgpu/scene/flow.js): the passes over the columns go only there, a group to a piece.
   A step: mainPlace; mainWall — where the hull is and how the water would have to move on it; mainMove — velocities go on with the water (the filter of the card, a cubic one for the upper two layers); mainSplit, mainCoarse — how open the faces are, in bytes, for five grids; mainNeed — what has to be made good; then the pressure on the five
   grids, a column at once (mainRed, mainBlack, mainDown, mainUp; the two coarsest in mainDeep); mainPush — velocities without divergence; mainRise — the height. Then what the water reads of it (common/wakeat.wgsl): mainBends and mainSeen for the mesh, mainStream and mainFine for the light. Places are from the home of the body, m */
struct Flow { home: vec2f, path: vec2f, part: vec2f, dt: f32, first: u32, fresh: u32, fore: f32, long: f32, wide: f32, reach: f32, fine: i32, streak: f32, small: f32, along: vec2f }   /* place of the body, local; how far the current has carried the water, m; which step of this frame it is, from 0, and how many; step, s; number of its pose; 1 — all anew; the trapezoid: before the body, behind it, half its width at the near end, at the far one twice that, m (flowSize, webgpu/scene/flow.js); so far from the middle a pass goes, whole m; points of the light to a side of a column, 4, 2 or 1; how much of the streaks and of the smaller ripples is shown (flowLight, there too); where the trapezoid points */
struct Place { at: vec2i, body: vec2f, mid: vec2f, fresh: u32, now: Pose, was: Pose, from_: Pose }   /* middle of the grid, cells; rest point of the body less the path; the same for the trapezoid, which never goes farther in a step than its pieces allow; poses of the hull now, a step before, at the end of the last frame */
struct Grid { n: i32, from_: i32, size: f32, nextN: i32, nextFrom: i32 }   /* one of the five: columns to a side, number of its first one, side of a cell, m; the next coarser one */
const FLOW_N: i32 = 256; const FLOW_K: i32 = 4; const FLOW_CELL: f32 = 0.125;   /* as in webgpu/scene/flow.js */
const LAYER = array<f32, 4>(0.08, 0.17, 0.47, 1.45);        /* thickness, m */
const LAYER_AT = array<f32, 4>(0.04, 0.165, 0.485, 1.445);   /* depth of the middle, m */
const FLOW_G: f32 = 10.71;      /* gravity for these waves, m/s²: 9 % more than it is, for in so few layers they run 4 % too slow. So those of 1–8 m keep within 2 % of their true speed, those of 0.5 m are 7 % slower */
const FLOW_MOST: f32 = 15.5;    /* no farther than this from the middle, or the two sides of the grid would meet, m */
const FLOW_FADE: f32 = 3.0;     /* so far from the sides the waves begin to fade; before the body there is less room, and it all goes faster, m */
const FLOW_STEEP: f32 = 0.35;   /* slope of the difference from which it breaks; by eye */
const FLOW_DRAG: f32 = 2.0;     /* how fast the hull takes the water beside it along, 1/s; by eye */
@group(0) @binding(AUTO) var<uniform> flow: Flow;
@group(0) @binding(AUTO) var<uniform> grid: Grid;
@group(0) @binding(AUTO) var<storage, read> flowPoses: array<Pose>;
@group(0) @binding(AUTO) var<storage, read_write> place: Place;
@group(0) @binding(AUTO) var<storage, read> orbit: array<vec2u>;
@group(0) @binding(AUTO) var<storage, read_write> orbitAt: array<vec4i>;   /* first of the 32 × 32 points of each tile that orbit holds */
@group(0) @binding(AUTO) var wallT: texture_2d_array<f32>;      /* velocity of the hull less that of the sea there, x, z, up; how far the hull is, m, below 0 inside */
@group(0) @binding(AUTO) var wallOut: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(AUTO) var velT: texture_2d_array<f32>;       /* the difference in velocity, on the lower faces across x and z and on the upper face, up */
@group(0) @binding(AUTO) var velOut: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(AUTO) var riseT: texture_2d<f32>;            /* how much higher the water stands, m; where its waves run to, their energy along x and z; how much they stir the water, slopes squared; the last two on the mean of about a second */
@group(0) @binding(AUTO) var riseOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(AUTO) var<storage, read_write> opens: array<vec4u>;   /* one for a column, a number for a cell: how open its faces across x, across z and the upper one are; is it counted */
@group(0) @binding(AUTO) var<storage, read_write> press: array<vec2u>;   /* pressure over density times the step, m²/s: one for a column, four numbers of 16 bits, good to some hundredths of a millimetre of the height in a step */
@group(0) @binding(AUTO) var<storage, read_write> need: array<vec2u>;    /* what the pressure has to make good, in the same way */
/* The motion of the sea at the rest point q (mainOrbit, simulation/wavesx.wgsl), a cubic B-spline: twelve pairs, 3 × depth + what, two in each of the six */
fn orbitSum(q: vec2f) -> array<vec4f, 6> {
  let P = flow.home + q; var o: array<vec4f, 6>;
  for (var c = 0; c < 3; c++) {
    var u = P / TILE1_M; if (c == 1) { u = tile2(P); } else if (c == 2) { u = tile3(P); } let x = u * 256.0 - 0.5; let b = vec2i(floor(x)) - 1 - orbitAt[c].xy; let f = x - floor(x); let X = cubicW(f.x); let Y = cubicW(f.y);
    for (var j = 0; j < 4; j++) { for (var i = 0; i < 4; i++) { let at = min((b + vec2i(i, j)) & vec2i(255), vec2i(31)); for (var p = 0; p < 6; p++) { let v = orbit[1024 * (6 * c + p) + 32 * at.y + at.x]; o[p] += X[i] * Y[j] * vec4f(unpack2x16float(v.x), unpack2x16float(v.y)); } } }
  }
  return o;
}
fn orbitOne(o: ptr<function, array<vec4f, 6>>, m: i32) -> vec2f { let v = (*o)[m / 2]; return select(v.xy, v.zw, (m & 1) == 1); }
const DEEPS = array<f32, 4>(0.0, 0.3, 0.8, 1.6);   /* m, as in simulation/wavesx.wgsl */
/* The hull: xyz — the way out of it at the place p, w — how far its side is, m, below 0 inside. Its sections are round there (common/hull.wgsl) */
fn poseBack(q: Pose, p: vec3f) -> vec3f { let v = p - vec3f(q.m0.w, q.m1.w, q.m2.w); return vec3f(q.m0.x * v.x + q.m1.x * v.y + q.m2.x * v.z, q.m0.y * v.x + q.m1.y * v.y + q.m2.y * v.z, q.m0.z * v.x + q.m1.z * v.y + q.m2.z * v.z); }
fn hullNear(q: Pose, p: vec3f) -> vec4f {
  let b = poseBack(q, p); let r = length(b.xz); let j = u32(round(atan2(b.z, b.x) / 6.2831853 * f32(HULL_DIRS)) + f32(HULL_DIRS)) % HULL_DIRS; let n = u32(hullShape[0].x);
  var best = 1e9; var to = vec2f(1.0, 0.0); var inside = false; var a = vec2f(hullCut(0u, j).x, 0.0);   /* height, radius; closed by its bottom and its top */
  for (var s = 0u; s <= n; s++) {
    var c = vec2f(hullCut(n - 1u, j).x, 0.0); if (s < n) { c = hullCut(s, j); }
    let e = c - a; let t = clamp(dot(vec2f(b.y, r) - a, e) / max(dot(e, e), 1e-9), 0.0, 1.0); let d = vec2f(b.y, r) - a - t * e; if (dot(d, d) < best) { best = dot(d, d); to = d; }
    if (b.y >= min(a.x, c.x) && b.y < max(a.x, c.x) && r < mix(a.y, c.y, (b.y - a.x) / (c.x - a.x))) { inside = true; }
    a = c;
  }
  let d = sqrt(best); let w = select(to, -to, inside) / max(d, 1e-5); let o = vec3f(w.y * b.x / max(r, 1e-5), w.x, w.y * b.z / max(r, 1e-5)); return vec4f(poseTurn(q, o), select(d, -d, inside));
}
fn hullV(p: vec3f) -> vec3f { let b = poseBack(place.now, p); return clamp((p - posePoint(place.was, b)) / max(flow.dt, 1e-3), vec3f(-8.0), vec3f(8.0)); }
fn sound(x: f32) -> bool { return (bitcast<u32>(x) & 0x7F800000u) != 0x7F800000u; }   /* a number, not an overflow */
fn texel(c: vec2i) -> vec2i { return c & vec2i(FLOW_N - 1); }
/* The cell that the texel i holds */
fn cellOf(i: vec2i) -> vec2i { return place.at + ((i - place.at + FLOW_N / 2) & vec2i(FLOW_N - 1)) - FLOW_N / 2; }
fn restOf(c: vec2i) -> vec2f { return (vec2f(c) + 0.5) * FLOW_CELL; }   /* less the path */
const WALL_FAR: f32 = 2.5;   /* the hull is looked for so far from the middle of the body, m */
/* No face of the column i touches the hull, all are open: there nobody asks for the hull or the faces */
fn openSea(i: vec2i) -> bool { return distance(restOf(cellOf(i)), place.body) > WALL_FAR + 0.25; }
/* How far the edge of the trapezoid is, m, below 0 outside */
fn flowShape(c: vec2i) -> f32 {
  let d = restOf(c) - place.mid; let s = dot(d, flow.along); let n = abs(d.x * flow.along.y - d.y * flow.along.x); let sides = flow.wide * (1.0 + (s + flow.fore) / (flow.long + flow.fore)) - n;
  return min(min(min((s + flow.fore) * FLOW_FADE / 1.2, flow.long - s), sides), FLOW_MOST - length(d - 0.5 * (flow.long - flow.fore) * flow.along));
}
@group(0) @binding(AUTO) var<storage, read> tiles: array<vec2i>;   /* the pieces, 8 × 8 columns each, from that of the middle */
/* The first column of the piece, and that of an invocation of a pass over them, one group to each */
fn tileAt(t: u32) -> vec2i { return 8 * (((place.at >> vec2u(3u)) + tiles[t]) & vec2i(FLOW_N / 8 - 1)); }
fn flowTexel(g: vec2u) -> vec2i { return tileAt(g.x / 8u) + vec2i(vec2u(g.x % 8u, g.y)); }
/* The same for the light: flow.fine² groups to a piece */
fn fineTexel(g: vec2u) -> vec2i { let n = u32(flow.fine); let sub_ = g.y / 8u; return flow.fine * tileAt(g.x / 8u) + vec2i(8u * vec2u(sub_ % n, sub_ / n) + vec2u(g.x % 8u, g.y % 8u)); }
/* The coarser grids: the first column of a pass over n of them a side, each step columns wide: the groups within flow.reach of the middle, over the seam of the grid too. flowGroups (webgpu/scene/flow.js) counts them in the same way */
fn firstOf(n: i32, step: i32) -> vec2i { let half = i32(ceil(flow.reach / (f32(8 * step) * FLOW_CELL))); if (2 * half + 1 >= n / 8) { return vec2i(0); } return 8 * (vec2i(floor(vec2f(place.at) / f32(8 * step))) - half); }
fn gridCell(g: vec2u) -> vec2i { return (firstOf(grid.n, FLOW_N / grid.n) + vec2i(g)) & vec2i(grid.n - 1); }
fn nextCell(g: vec2u) -> vec2i { return (firstOf(grid.nextN, FLOW_N / grid.nextN) + vec2i(g)) & vec2i(grid.nextN - 1); }
fn fading(edge: f32) -> f32 { let e = clamp(1.0 - edge / FLOW_FADE, 0.0, 1.0); return select(exp(-flow.dt * 8.0 * e * e), 0.0, edge <= 0.0); }
fn driftAt(d: f32) -> vec2f { return sea.drift * (0.1 + 0.9 * exp(-d / (1.0 + 0.5 * sea.hs))); }

@compute @workgroup_size(1) fn mainPlace() {
  var q = flowPoses[flow.first]; q.m0.w -= flow.home.x; q.m2.w -= flow.home.y; let fresh = flow.fresh == 1u; let rest = restUnder(flow.home + vec2f(q.m0.w, q.m2.w), sea.windD) - flow.home - flow.path;
  if (fresh) { place.mid = rest; place.now = q; place.was = q; place.from_ = q; }
  else {
    let go = rest - place.mid; place.mid += go * min(1.0, 0.15 / max(length(go), 1e-6));
    if (flow.part.x == 0.0) { place.from_ = place.now; } place.was = place.now; let k = (flow.part.x + 1.0) / flow.part.y; place.now = Pose(mix(place.from_.m0, q.m0, k), mix(place.from_.m1, q.m1, k), mix(place.from_.m2, q.m2, k));
  }
  place.body = rest; place.fresh = flow.fresh; place.at = vec2i(floor((place.mid + 0.5 * (flow.long - flow.fore) * flow.along) / FLOW_CELL));
  let P = flow.home + rest + flow.path; let first = array<vec2f, 3>(P / TILE1_M, tile2(P), tile3(P)); for (var c = 0; c < 3; c++) { orbitAt[c] = vec4i(vec2i(floor(first[c] * 256.0 - 0.5)) - 15, 0, 0); }
}
/* Only the groups around the body, and with a new one all: farther there is never a hull. It goes 1 m farther than the hull is looked for, to clear what the body has left */
const WALL_REACH: i32 = 4;   /* groups to each side, as in webgpu/scene/flow.js */
@compute @workgroup_size(8, 8) fn mainWall(@builtin(global_invocation_id) g: vec3u) {
  let i = (8 * (vec2i(floor(place.body / (8.0 * FLOW_CELL))) - WALL_REACH) + vec2i(g.xy)) & vec2i(FLOW_N - 1); let c = cellOf(i); let far = distance(restOf(c), place.body);
  if (far > WALL_FAR) { for (var k = 0; k < FLOW_K; k++) { textureStore(wallOut, i, k, vec4f(0.0, 0.0, 0.0, 1.0)); } return; }
  let q = restOf(c) + flow.path; var all = orbitSum(q); var at: array<vec3f, 4>; var v: array<vec3f, 4>; let more = textureLoad(riseT, i, 0).x;
  for (var k = 0; k < 4; k++) { let s = orbitOne(&all, 3 * k); let h = orbitOne(&all, 3 * k + 1); let u = orbitOne(&all, 3 * k + 2); let w = driftAt(DEEPS[k]); at[k] = vec3f(q.x + s.x, h.x - DEEPS[k] + more, q.y + s.y); v[k] = vec3f(u.x + w.x, h.y, u.y + w.y); }
  for (var k = 0; k < FLOW_K; k++) {
    let d = LAYER_AT[k]; var j = 0; if (d > DEEPS[1]) { j = 1; } if (d > DEEPS[2]) { j = 2; } let t = (d - DEEPS[j]) / (DEEPS[j + 1] - DEEPS[j]); let p = mix(at[j], at[j + 1], t); let u = hullV(p) - mix(v[j], v[j + 1], min(t, 1.0));
    textureStore(wallOut, i, k, vec4f(u.x, u.z, u.y, clamp(hullNear(place.now, p).w, -1.0, 1.0)));
  }
}
/* Catmull and Rom over 16 texels by nine fetches of the filter, kept between the four nearest: what it throws beyond them grows from step to step */
fn cubicAt(p: vec2f, k: i32, rise: bool) -> vec4f {
  let b = floor(p - 0.5) + 0.5; let f = p - b; let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f); let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f); let m = w1 + w2;
  let X = vec3f(b.x - 1.0, b.x + w2.x / m.x, b.x + 2.0) / f32(FLOW_N); let Y = vec3f(b.y - 1.0, b.y + w2.y / m.y, b.y + 2.0) / f32(FLOW_N); let U = vec3f(w0.x, m.x, w3.x); let V = vec3f(w0.y, m.y, w3.y); var o = vec4f(0.0);
  for (var j = 0; j < 3; j++) { for (var i = 0; i < 3; i++) { let at = vec2f(X[i], Y[j]); if (rise) { o += U[i] * V[j] * textureSampleLevel(riseT, wrapS, at, 0.0); } else { o += U[i] * V[j] * textureSampleLevel(velT, wrapS, at, k, 0.0); } } }
  let c = vec2i(b); var lo = vec4f(1e9); var hi = vec4f(-1e9); for (var j = 0; j < 4; j++) { let q = texel(c + vec2i(j & 1, j >> 1u)); var t = vec4f(0.0); if (rise) { t = textureLoad(riseT, q, 0); } else { t = textureLoad(velT, q, k, 0); } lo = min(lo, t); hi = max(hi, t); }
  return clamp(o, lo, hi);
}
fn riseAt(c: vec2i) -> f32 { return textureLoad(riseT, texel(c), 0).x; }
/* How much of a wave breaks here in a step, 0…1: by the steepest way to a neighbour, or a saw from column to column would go unseen. Above a half the saw would turn over in place of dying away, and grow */
fn breaksAt(c: vec2i) -> f32 {
  let h = riseAt(c); let m = max(max(abs(riseAt(c + vec2i(1, 0)) - h), abs(riseAt(c - vec2i(1, 0)) - h)), max(abs(riseAt(c + vec2i(0, 1)) - h), abs(riseAt(c - vec2i(0, 1)) - h))); return 0.45 * smoothstep(FLOW_STEEP, 2.0 * FLOW_STEEP, m / FLOW_CELL);
}
fn velAt(c: vec2i, k: i32) -> vec4f { return textureLoad(velT, texel(c), k, 0); }
@compute @workgroup_size(8, 8) fn mainMove(@builtin(global_invocation_id) g: vec3u) {
  let i = flowTexel(g.xy); let k = i32(g.z); let keep = fading(flowShape(cellOf(i))); if (keep == 0.0 || place.fresh == 1u) { textureStore(velOut, i, k, vec4f(0.0)); return; }
  let own = velAt(i, k); let u = 0.5 * (own.xy + vec2f(velAt(i + vec2i(1, 0), k).x, velAt(i + vec2i(0, 1), k).y)) + driftAt(LAYER_AT[k]) - sea.drift; let p = vec2f(i) + 0.5 - u * flow.dt / FLOW_CELL;
  var v: vec3f; if (k < 2) { v = cubicAt(p, k, false).xyz; let b = breaksAt(i); if (b > 0.0) { v = mix(v, 0.25 * (velAt(i + vec2i(1, 0), k) + velAt(i - vec2i(1, 0), k) + velAt(i + vec2i(0, 1), k) + velAt(i - vec2i(0, 1), k)).xyz, b); } } else { v = textureSampleLevel(velT, wrapS, p / f32(FLOW_N), k, 0.0).xyz; }
  let w = textureLoad(wallT, i, k, 0); v = mix(v * keep, w.xyz, select(select(0.0, 1.0 - exp(-FLOW_DRAG * flow.dt), w.w < 1.5 * FLOW_CELL), 1.0, w.w < 0.0)); if (!sound(dot(v, v))) { v = vec3f(0.0); } textureStore(velOut, i, k, vec4f(clamp(v, vec3f(-6.0), vec3f(6.0)), 0.0));
}
/* How open a face between two cells is, by how far the hull is from both */
fn openOf(a: f32, b: f32) -> f32 { let o = clamp(0.5 + 0.5 * (a + b) / FLOW_CELL, 0.0, 1.0); return select(o, 0.0, o < 0.1); }
@compute @workgroup_size(8, 8) fn mainSplit(@builtin(global_invocation_id) g: vec3u) {
  let i = flowTexel(g.xy); var o = vec4u(0u); let n = i.x + FLOW_N * i.y;
  if (flowShape(cellOf(i)) > 0.0) { if (openSea(i)) { opens[n] = vec4u(0xFFFFFFFFu); return; } var above = 1.0; for (var k = 0; k < FLOW_K; k++) {
    let a = textureLoad(wallT, i, k, 0).w; if (k == 0) { above = a; } let f = vec3f(openOf(a, textureLoad(wallT, texel(i - vec2i(1, 0)), k, 0).w), openOf(a, textureLoad(wallT, texel(i - vec2i(0, 1)), k, 0).w), openOf(a, above)); above = a;
    o[k] = pack4x8unorm(vec4f(f, 1.0));
  } }
  opens[n] = o;
}
var<private> lev: Grid;   /* the one of the grids that is at work */
fn colNo(c: vec2i) -> i32 { let q = c & vec2i(lev.n - 1); return lev.from_ + q.x + lev.n * q.y; }
fn four(v: vec2u) -> vec4f { return vec4f(unpack2x16float(v.x), unpack2x16float(v.y)); }
fn halves(a: vec4f) -> vec2u { return vec2u(pack2x16float(a.xy), pack2x16float(a.zw)); }
fn openAt(n: i32, k: i32) -> vec4f { return unpack4x8unorm(opens[n][k]); }
/* A coarse cell counts when three of its four do: with fewer it reaches over the edge, and the search for the pressure runs away there */
@compute @workgroup_size(8, 8) fn mainCoarse(@builtin(global_invocation_id) g: vec3u) {
  lev = grid; let i = nextCell(g.xy); let a = colNo(2 * i); let b = colNo(2 * i + vec2i(1, 0)); let c = colNo(2 * i + vec2i(0, 1)); let d = colNo(2 * i + 1); var o: vec4u;
  for (var k = 0; k < FLOW_K; k++) { let A = openAt(a, k); let B = openAt(b, k); let C = openAt(c, k); let D = openAt(d, k); o[k] = pack4x8unorm(vec4f(0.5 * (A.x + C.x), 0.5 * (A.y + B.y), 0.25 * (A.z + B.z + C.z + D.z), select(0.0, 1.0, A.w + B.w + C.w + D.w > 2.5))); }
  opens[grid.nextFrom + i.x + grid.nextN * i.y] = o;
}
/* Between the middles of the layers k − 1 and k; over the first one — to the surface */
fn apart(k: i32) -> f32 { if (k == 0) { return 0.5 * LAYER[0]; } return 0.5 * (LAYER[k - 1] + LAYER[k]); }
@compute @workgroup_size(8, 8) fn mainNeed(@builtin(global_invocation_id) g: vec3u) {
  lev = grid; let i = flowTexel(g.xy); let n = colNo(i); if (openAt(n, 0).w == 0.0) { need[n] = vec2u(0u); press[n] = vec2u(0u); return; }
  let X = colNo(i + vec2i(1, 0)); let Z = colNo(i + vec2i(0, 1)); var o = vec4f(0.0); var up: array<f32, 5>; up[4] = 0.0;
  if (openSea(i)) {
    var here: array<vec3f, 4>; for (var k = 0; k < FLOW_K; k++) { here[k] = velAt(i, k).xyz; up[k] = here[k].z; }
    for (var k = 0; k < FLOW_K; k++) { o[k] = LAYER[k] * (velAt(i + vec2i(1, 0), k).x - here[k].x + velAt(i + vec2i(0, 1), k).y - here[k].y) + FLOW_CELL * (up[k] - up[k + 1]); }
    o.x -= FLOW_CELL / apart(0) * FLOW_G * flow.dt * textureLoad(riseT, i, 0).x; need[n] = halves(o); return;
  }
  for (var k = 0; k < FLOW_K; k++) { let a = openAt(n, k).z; let w = textureLoad(wallT, i, k, 0); var s = w.z; if (k > 0) { s = 0.5 * (s + textureLoad(wallT, i, k - 1, 0).z); } up[k] = a * velAt(i, k).z + (1.0 - a) * s; }
  for (var k = 0; k < FLOW_K; k++) {
    let a = openAt(n, k); var ax = openAt(X, k).x; var az = openAt(Z, k).y; if (openAt(X, 0).w == 0.0) { ax = 1.0; } if (openAt(Z, 0).w == 0.0) { az = 1.0; }
    let w = textureLoad(wallT, i, k, 0).xy; let wx = textureLoad(wallT, texel(i + vec2i(1, 0)), k, 0).x; let wz = textureLoad(wallT, texel(i + vec2i(0, 1)), k, 0).y; let bx = textureLoad(wallT, texel(i - vec2i(1, 0)), k, 0).x; let bz = textureLoad(wallT, texel(i - vec2i(0, 1)), k, 0).y; let v = velAt(i, k).xy;
    let out = ax * velAt(i + vec2i(1, 0), k).x + (1.0 - ax) * 0.5 * (w.x + wx) - a.x * v.x - (1.0 - a.x) * 0.5 * (w.x + bx) + az * velAt(i + vec2i(0, 1), k).y + (1.0 - az) * 0.5 * (w.y + wz) - a.y * v.y - (1.0 - a.y) * 0.5 * (w.y + bz);
    var open = a.x + a.y + ax + az + a.z; if (k < FLOW_K - 1) { open += openAt(n, k + 1).z; } if (open > 0.0) { o[k] = LAYER[k] * out + FLOW_CELL * (up[k] - up[k + 1]); }   /* inside the hull there is nothing to be made good */
  }
  o.x -= FLOW_CELL / apart(0) * openAt(n, 0).z * FLOW_G * flow.dt * textureLoad(riseT, i, 0).x; need[n] = halves(o);
}
/* A column: what its neighbours and need make of it. side — through the faces, over — through the upper face of each cell, sum — what the neighbours bring */
struct Column { side: array<f32, 4>, over: array<f32, 5>, sum: array<f32, 4> }
fn columnAt(i: vec2i) -> Column {
  var o: Column; let n = colNo(i); let X = colNo(i + vec2i(1, 0)); let Z = colNo(i + vec2i(0, 1)); let x = colNo(i - vec2i(1, 0)); let z = colNo(i - vec2i(0, 1)); let wide = lev.size * lev.size / FLOW_CELL;
  let px = four(press[x]); let pz = four(press[z]); let pX = four(press[X]); let pZ = four(press[Z]);
  if (lev.n == FLOW_N && openSea(i)) {
    let s = px + pz + pX + pZ;
    for (var k = 0; k < FLOW_K; k++) { let f = LAYER[k] / FLOW_CELL; o.side[k] = 4.0 * f; o.sum[k] = f * s[k]; o.over[k] = wide / apart(k); } o.over[4] = 0.0; return o;
  }
  for (var k = 0; k < FLOW_K; k++) {
    let a = openAt(n, k); var b = openAt(X, k); var c = openAt(Z, k); if (b.w == 0.0) { b.x = 1.0; } if (c.w == 0.0) { c.y = 1.0; } let f = LAYER[k] / FLOW_CELL;
    o.side[k] = f * (a.x + a.y + b.x + c.y); o.sum[k] = f * (a.x * px[k] + a.y * pz[k] + b.x * pX[k] + c.y * pZ[k]); o.over[k] = wide * a.z / apart(k);
  }
  o.over[4] = 0.0; return o;
}
/* 1e-3 on the diagonal: in water that the hull has locked in the pressure is not determined, and without it the division there is by nearly 0 */
fn solveAt(i: vec2i) {
  let n = colNo(i); if (openAt(n, 0).w == 0.0) { return; }
  let c = columnAt(i); let q = four(need[n]); var e: array<f32, 4>; var f: array<f32, 4>;
  for (var k = 0; k < FLOW_K; k++) { var a = 0.0; var b = 0.0; var d = c.side[k] + c.over[k] + c.over[k + 1] + 1e-3; var r = c.sum[k] - q[k]; if (k > 0) { a = c.over[k]; d -= a * e[k - 1]; r += a * f[k - 1]; } b = c.over[k + 1]; e[k] = b / d; f[k] = r / d; }
  var p = 0.0; var o: vec4f; for (var k = FLOW_K - 1; k >= 0; k--) { p = f[k] + e[k] * p; o[k] = p; } if (sound(dot(o, o))) { press[n] = halves(o); } else { press[n] = vec2u(0u); }
}
fn solve(g: vec3u, odd: u32) {
  lev = grid; let x = (g.y + odd) & 1u; if (grid.n == FLOW_N) { solveAt(tileAt(g.x / 4u) + vec2i(vec2u(2u * (g.x % 4u) + x, g.y))); } else { solveAt(gridCell(vec2u(2u * g.x + x, g.y))); }
}
@compute @workgroup_size(4, 8) fn mainRed(@builtin(global_invocation_id) g: vec3u) { solve(g, 0u); }
@compute @workgroup_size(4, 8) fn mainBlack(@builtin(global_invocation_id) g: vec3u) { solve(g, 1u); }
/* What is still missing goes to the coarser grid. Columns whose x and y add up to an odd number were solved last (sweep with odd 1): there nothing is missing */
fn downAt(i: vec2i) {
  var o = vec4f(0.0);
  for (var j = 0; j < 4; j++) {
    let q = 2 * i + vec2i(j & 1, j >> 1u); let n = colNo(q); if (((q.x + q.y) & 1) == 1 || openAt(n, 0).w == 0.0) { continue; } let c = columnAt(q); let P = four(press[n]); let N = four(need[n]);
    for (var k = 0; k < FLOW_K; k++) { let p = P[k]; var s = c.sum[k] - (c.side[k] + c.over[k] + c.over[k + 1]) * p; if (k > 0) { s += c.over[k] * P[k - 1]; } if (k < FLOW_K - 1) { s += c.over[k + 1] * P[k + 1]; } o[k] += N[k] - s; }
  }
  let n = lev.nextFrom + i.x + lev.nextN * i.y; need[n] = halves(o); press[n] = vec2u(0u);
}
@compute @workgroup_size(8, 8) fn mainDown(@builtin(global_invocation_id) g: vec3u) { lev = grid; downAt(nextCell(g.xy)); }
fn upAt(i: vec2i) {
  let n = colNo(i); if (openAt(n, 0).w == 0.0) { return; } let b = i >> vec2u(1u); let to = 2 * (i & vec2i(1)) - 1;
  var s = four(press[n]);
  for (var m = 0; m < 4; m++) { let e = vec2i(m & 1, m >> 1u); let q = (b + e * to) & vec2i(lev.nextN - 1); let w = select(0.25, 0.75, e.x == 0) * select(0.25, 0.75, e.y == 0); s += w * four(press[lev.nextFrom + q.x + lev.nextN * q.y]); }
  press[n] = halves(s);
}
@compute @workgroup_size(8, 8) fn mainUp(@builtin(global_invocation_id) g: vec3u) { lev = grid; if (grid.n == FLOW_N) { upAt(flowTexel(g.xy)); } else { upAt(gridCell(g.xy)); } }
/* The two coarsest grids, 32 and 16 columns a side, in one call: they are so small that the card would wait between their calls longer than it counts. grid — the finer of them, gridNext — the other */
@group(0) @binding(AUTO) var<uniform> gridNext: Grid;
fn sweep(j: u32, odd: u32) { let w = u32(lev.n) / 2u; for (var q = j; q < 2u * w * w; q += 256u) { let y = q / w; solveAt(vec2i(vec2u(2u * (q % w) + ((y + odd) & 1u), y))); } }
@compute @workgroup_size(256) fn mainDeep(@builtin(local_invocation_index) j: u32) {
  lev = grid; sweep(j, 0u); storageBarrier(); sweep(j, 1u); storageBarrier(); downAt(vec2i(vec2u(j % 16u, j / 16u))); storageBarrier();
  lev = gridNext; for (var n = 0; n < 6; n++) { sweep(j, 0u); storageBarrier(); sweep(j, 1u); storageBarrier(); }
  lev = grid; for (var q = j; q < 1024u; q += 256u) { upAt(vec2i(vec2u(q % 32u, q / 32u))); } storageBarrier(); sweep(j, 0u); storageBarrier(); sweep(j, 1u);
}
/* A column at once: each of its neighbours is read once for all the layers */
@compute @workgroup_size(8, 8) fn mainPush(@builtin(global_invocation_id) g: vec3u) {
  lev = grid; let i = flowTexel(g.xy); let x = i - vec2i(1, 0); let z = i - vec2i(0, 1); let n = colNo(i); let nx = colNo(x); let nz = colNo(z); let here = openAt(n, 0).w > 0.0;
  if (!here && openAt(nx, 0).w == 0.0 && openAt(nz, 0).w == 0.0) { for (var k = 0; k < FLOW_K; k++) { textureStore(velOut, i, k, vec4f(0.0)); } return; }
  let p = four(press[n]); let px = four(press[nx]); let pz = four(press[nz]); let free = !here || openSea(i); var over = FLOW_G * flow.dt * textureLoad(riseT, i, 0).x;
  for (var k = 0; k < FLOW_K; k++) {
    var a = vec3f(1.0); var w = vec3f(0.0); if (!free) { a = openAt(n, k).xyz; w = textureLoad(wallT, i, k, 0).xyz; } var v = velAt(i, k).xyz; let q = p[k];
    if (a.x > 0.0) { v.x -= (q - px[k]) / FLOW_CELL; } else { v.x = 0.5 * (w.x + textureLoad(wallT, texel(x), k, 0).x); } if (a.y > 0.0) { v.y -= (q - pz[k]) / FLOW_CELL; } else { v.y = 0.5 * (w.y + textureLoad(wallT, texel(z), k, 0).y); }
    if (!here) { v.z = 0.0; } else if (a.z > 0.0) { v.z -= (over - q) / apart(k); } else { v.z = w.z; } over = q; if (!sound(dot(v, v))) { v = vec3f(0.0); } textureStore(velOut, i, k, vec4f(clamp(v, vec3f(-6.0), vec3f(6.0)), 0.0));
  }
}
@compute @workgroup_size(8, 8) fn mainRise(@builtin(global_invocation_id) g: vec3u) {
  let i = flowTexel(g.xy); let keep = fading(flowShape(cellOf(i))); if (keep == 0.0 || place.fresh == 1u) { textureStore(riseOut, i, vec4f(0.0)); return; }
  let e = riseAt(i + vec2i(1, 0)); let w = riseAt(i - vec2i(1, 0)); let n = riseAt(i + vec2i(0, 1)); let s = riseAt(i - vec2i(0, 1)); let mean = 0.25 * (e + w + n + s); let wall = textureLoad(wallT, i, 0, 0).w; if (wall < 0.0) { textureStore(riseOut, i, vec4f(mean, textureLoad(riseT, i, 0).yzw)); return; }   /* under the hull it only closes the hole */
  let v = velAt(i, 0); let u = 0.5 * (v.xy + vec2f(velAt(i + vec2i(1, 0), 0).x, velAt(i + vec2i(0, 1), 0).y)); let p = vec2f(i) + 0.5 - u * flow.dt / FLOW_CELL; var h = cubicAt(p, 0, true).x + flow.dt * v.z;
  h = mix(h, mean, 0.01 + breaksAt(i));   /* between the two and never beyond them */
  if (!sound(h)) { h = mean; }
  let slope = vec2f(e - w, n - s) / (2.0 * FLOW_CELL); let was = mix(textureSampleLevel(riseT, wrapS, p / f32(FLOW_N), 0.0), 0.25 * (textureLoad(riseT, texel(i + vec2i(1, 0)), 0) + textureLoad(riseT, texel(i - vec2i(1, 0)), 0) + textureLoad(riseT, texel(i + vec2i(0, 1)), 0) + textureLoad(riseT, texel(i - vec2i(0, 1)), 0)), 0.2);
  let way = mix(was.yz, clamp(-v.z * slope, vec2f(-1.0), vec2f(1.0)), 1.0 - exp(-1.2 * flow.dt)); let stir = min(dot(slope, slope) + v.z * v.z / 6.0, 1.0); textureStore(riseOut, i, vec4f(clamp(h * keep, -1.5, 1.5), way, mix(was.w, stir, 1.0 - exp(-flow.dt * select(0.5, 5.0, stir > was.w)))));
}

/* What the water reads (common/wakeat.wgsl) */
struct FlowSeen { from_: vec2f, middle: vec2f, on: f32, bend: f32, tall: f32, spare: f32 }   /* as there */
@group(0) @binding(AUTO) var<storage, read_write> seenOut: FlowSeen;
@group(0) @binding(AUTO) var<storage, read_write> bendsOut: array<vec2f>;
@compute @workgroup_size(8, 8) fn mainBends(@builtin(global_invocation_id) g: vec3u) {
  var o = vec2f(0.0); for (var j = 0; j < 64; j++) { let c = 8 * vec2i(g.xy) + vec2i(j & 7, j >> 3u); let h = riseAt(c); o = max(o, vec2f(max(abs(riseAt(c + vec2i(1, 0)) + riseAt(c - vec2i(1, 0)) - 2.0 * h), abs(riseAt(c + vec2i(0, 1)) + riseAt(c - vec2i(0, 1)) - 2.0 * h)) / (FLOW_CELL * FLOW_CELL), abs(h))); }
  bendsOut[32u * g.y + g.x] = o;
}
var<workgroup> mosts: array<vec2f, 64>;
@compute @workgroup_size(64) fn mainSeen(@builtin(local_invocation_index) i: u32) {
  var o = vec2f(0.0); for (var j = i; j < 1024u; j += 64u) { o = max(o, bendsOut[j]); } mosts[i] = o; workgroupBarrier(); if (i != 0u) { return; }
  for (var j = 1u; j < 64u; j++) { o = max(o, mosts[j]); } seenOut = FlowSeen(flow.home + flow.path, vec2f(place.at) * FLOW_CELL, 1.0, o.x, o.y, 0.0);
}
/* For the light, up to four times finer than the columns, as the pixels are there (flowLight, webgpu/scene/flow.js). Streaks: noise drawn out along the crests (mainStream), so they follow every bend of them; and the ripples of the ocean, its tile with the waves of 14–62 cm, 1.4 and 2.8 times smaller, turned by steps of FINE_TURN so that their crests lie along those too, and drawn out a little.
   Both are as steep as the water there is stirred; by eye */
fn fineN() -> i32 { return flow.fine * FLOW_N; }
fn fineCell() -> f32 { return FLOW_CELL / f32(flow.fine); }
const STREAK_CELL: f32 = 0.065;  /* of the noise, m: how wide a streak is */
const STREAK_STEP: f32 = 0.055;  /* and so far apart are the 13 places that it is taken from along it, m */
const STREAK_TALL: f32 = 0.013;  /* m */
const FINE_TURN: f32 = 6.2831853 / 12.0;
const FINE_STEEP: f32 = 0.12;    /* rms of the slopes of each of the two sizes */
const FINE_ALONG: f32 = 0.45;    /* they are so many times longer along their crests */
@group(0) @binding(AUTO) var<storage, read_write> streamOut: array<f32>;
@group(0) @binding(AUTO) var<storage, read> streamIn: array<f32>;
@group(0) @binding(AUTO) var fineOut: texture_storage_2d<rgba16float, write>;
fn finePlace(i: vec2i) -> vec2f { let at = flow.fine * place.at; return (vec2f(at + ((i - at + fineN() / 2) & vec2i(fineN() - 1)) - fineN() / 2) + 0.5) * fineCell(); }   /* less the path */
fn riseNear(m: vec2f) -> vec4f { return textureSampleLevel(riseT, wrapS, m / (f32(FLOW_N) * FLOW_CELL), 0.0); }
/* The slopes of the height along x and z by a cubic B-spline, that of the mesh: its 16 columns by four gathers */
fn riseSlope(m: vec2f) -> vec2f {
  let x = m / FLOW_CELL - 0.5; let i = floor(x); let f = x - i; let n = f32(FLOW_N); let X = cubicW(f.x); let Y = cubicW(f.y); let g = 1.0 - f;
  let U = vec4f(-0.5 * g.x * g.x, f.x * (1.5 * f.x - 2.0), 0.5 + f.x * (1.0 - 1.5 * f.x), 0.5 * f.x * f.x); let V = vec4f(-0.5 * g.y * g.y, f.y * (1.5 * f.y - 2.0), 0.5 + f.y * (1.0 - 1.5 * f.y), 0.5 * f.y * f.y);
  let a = textureGather(0, riseT, wrapS, i / n); let b = textureGather(0, riseT, wrapS, (i + vec2f(2.0, 0.0)) / n); let c = textureGather(0, riseT, wrapS, (i + vec2f(0.0, 2.0)) / n); let d = textureGather(0, riseT, wrapS, (i + 2.0) / n);
  let r0 = vec4f(a.wz, b.wz); let r1 = vec4f(a.xy, b.xy); let r2 = vec4f(c.wz, d.wz); let r3 = vec4f(c.xy, d.xy);
  return vec2f(dot(U, Y.x * r0 + Y.y * r1 + Y.z * r2 + Y.w * r3), dot(X, V.x * r0 + V.y * r1 + V.z * r2 + V.w * r3)) / FLOW_CELL;
}
/* How much the ripples of the body stand out there, 0…1 */
fn stirred(m: vec2f) -> f32 { return smoothstep(0.0012, 0.02, riseNear(m).w) * clamp(flowShape(vec2i(floor(m / FLOW_CELL))) / FLOW_FADE, 0.0, 1.0); }
/* Across the crests: the way the waves run, from the body where there are none */
fn acrossAt(m: vec2f) -> vec2f { let z = m - place.body; let w = riseNear(m).yz + 2e-4 * z / max(length(z), 1e-3); return w / max(length(w), 1e-9); }
@compute @workgroup_size(8, 8) fn mainStream(@builtin(global_invocation_id) g: vec3u) {
  let i = fineTexel(g.xy); let m0 = finePlace(i); var o = 0.0;
  if (stirred(m0) > 0.0) {
    let a0 = acrossAt(m0); let along = vec2f(-a0.y, a0.x);
    for (var side = -1.0; side < 2.0; side += 2.0) {
      var m = m0; var way = along * side;
      for (var n = 0; n < 7; n++) { o += select(1.0, 0.5, n == 0) * (1.0 - f32(n) / 8.0) * (noiseAt(m / (64.0 * STREAK_CELL), 0.0).r - 0.5); m += way * STREAK_STEP; let a = acrossAt(m); let next = vec2f(-a.y, a.x); way = select(-next, next, dot(next, way) > 0.0); }   /* a line has no sign */
    }
  }
  streamOut[fineN() * i.y + i.x] = o;
}
fn turnedRipple(z: vec2f, turn: f32, size: f32) -> vec2f {
  let way = vec2f(cos(turn), sin(turn)); let side = vec2f(-way.y, way.x); let q = vec2f(dot(z, way), FINE_ALONG * dot(z, side)) * size; let t = vec2f(cos(sea.ripTurn[1]), sin(sea.ripTurn[1]));
  let g = 12.0 * (textureSampleLevel(ripMT, wrapS, vec2f(q.x * t.x + q.y * t.y, q.y * t.x - q.x * t.y) / sea.ripT[1], 1, max(log2(fineCell() * size * 512.0 / sea.ripT[1]), 0.0)).rg - 0.5);
  return way * (g.x * t.x - g.y * t.y) + side * (FINE_ALONG * (g.x * t.y + g.y * t.x));
}
@compute @workgroup_size(8, 8) fn mainFine(@builtin(global_invocation_id) g: vec3u) {
  let i = fineTexel(g.xy); let m = finePlace(i); if (flowShape(vec2i(floor(m / FLOW_CELL))) < -0.5) { textureStore(fineOut, i, vec4f(0.0)); return; }
  var o = riseSlope(m); let stir = stirred(m);
  if (stir > 0.0) {
    let a = acrossAt(m); let turn = atan2(a.y, a.x) / FINE_TURN; let b = floor(turn); let t = smoothstep(0.2, 0.8, turn - b); var s = vec2f(0.0);
    for (var n = 0; n < 2; n++) { let much = sqrt(select(1.0 - t, t, n == 1)); if (much > 0.0) { let w = (b + f32(n)) * FINE_TURN; s += much * turnedRipple(m, w, 1.4); if (flow.small > 0.0) { s += much * flow.small * turnedRipple(m + 3.7, w, 2.8); } } }
    let k = vec2i(fineN() - 1); let c = i & k; let X = vec2i((i.x + 1) & k.x, (i.x - 1) & k.x); let Y = vec2i((i.y + 1) & k.y, (i.y - 1) & k.y);
    o += stir * FINE_STEEP * s; if (flow.streak > 0.0) { o += stir * flow.streak * STREAK_TALL / (2.0 * fineCell()) * vec2f(streamIn[fineN() * c.y + X.x] - streamIn[fineN() * c.y + X.y], streamIn[fineN() * Y.x + c.x] - streamIn[fineN() * Y.y + c.x]); }
  }
  textureStore(fineOut, i, vec4f(o, 0.0, stir));
}
