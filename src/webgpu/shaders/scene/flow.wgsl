/* What a body changes in the water around it, only the difference from the sea without the body: where it has changed nothing that is 0 and stays 0. Three things:
   its waves — each piece of the hull under the water pushes the water away as fast as it moves against the sea there (mainHull), at its own depth; the map of the waves (scene/flowmap.wgsl) makes of it the waves that run away;
   the calm — the turbulence that the hull and the breaking crests make takes the ripples of the sea away, the wind brings them back (mainChurn);
   its own ripples, from what the breaking crests lose (mainRise). FLOW_OWN — does the body make them.
   All stand on rest points of the sea that the current carries along, so neither the waves of the sea nor the current move anything through the grid. The grids hold FLOW_SIDE metres and repeat: a column keeps its texel while the middle goes on with the body, and the sampler that repeats does the rest. What is drawn is an egg down the current, the body in the middle of its small circle
   (edgeAt), as large as the waves of the body are seen in this wind; to its edges all fades to 0. The page knows the egg and lists its columns for the calm and the ripples (columns; flowColumns, webgpu/scene/flow.js). mainAsk tells the page how strong the waves at the body are. Then what the water reads of it (common/wakeat.wgsl): mainShow — brought down to 0 at the edge, mainBends and mainSeen for the mesh, mainFine for the light.
   Places are from the home of the body, m */
struct Flow { home: vec2f, path: vec2f, dt: f32, first: u32, fresh: u32, fore: f32, long: f32, wide: f32, along: vec2f, ripple: f32, widest: f32, stress: f32, eddies: f32, full: f32, lee: vec2f, dies: f32, light: vec2f, goes: vec2f, reach: f32 }   /* place of the body, local; how far the current has carried the water, m; the time since the last frame, s; number of its pose; 1 — all anew, 2 — it goes on after a rest; the egg: radius of the small circle, which has the body in its middle, from there to the far end, radius of the large circle, m (flowSize, webgpu/scene/flow.js); where the egg points; strength of its ripples, 1 — as counted; radius of the body, m; friction velocity of the wind, m/s; how slowly the turbulence dies, and the most variance of slopes that ripples have (flowWind, there too); half the width of the lee of the body and how long its calm part is, m; how fast the waves die, m²/s; half the length and half the width of the strip for the light, m; the current at the surface, m/s; so far from the middle of the egg there may be anything to show, m */
struct Place { at: vec2i, body: vec2f, mid: vec2f, middle: vec2f, path: vec2f, moved: vec2f, fresh: u32, now: Pose, was: Pose, sea: vec4f }   /* middle of the egg, a column; rest point of the body less the path; the same for the egg, which never goes farther in a step than its pieces allow; place.at as a rest point, m; the path that holds here, and by how much it is more than flow.path: so far went the body while nobody saw its waves, and they with it; poses of the hull now and in the last frame; the sea at the body: its velocity at the surface, m/s, and its height, m */
const FLOW_MOST: f32 = 15.5;    /* no farther than this from the middle, or the two sides of the grid would meet, m */
const FLOW_STEEP: f32 = 0.35;   /* slope from which a wave breaks; by eye */
@group(0) @binding(AUTO) var<uniform> flow: Flow;
@group(0) @binding(AUTO) var<storage, read> flowPoses: array<Pose>;
@group(0) @binding(AUTO) var<storage, read_write> place: Place;
@group(0) @binding(AUTO) var<storage, read> orbit: array<vec2u>;
@group(0) @binding(AUTO) var<storage, read_write> orbitAt: array<vec4i>;   /* first of the 32 × 32 points of each tile that orbit holds */
@group(0) @binding(AUTO) var riseT: texture_2d<f32>;            /* how much higher the water stands, m; where its waves run to, their energy along x and z; on the mean of about a second; the ripples of the body, variance of their slopes */
@group(0) @binding(AUTO) var riseOut: texture_storage_2d<rgba16float, write>;
/* The motion of the sea at the rest point q (mainOrbit, simulation/wavesx.wgsl), a cubic B-spline: eight pairs, 2 × depth + what, two in each of the four */
fn orbitSum(q: vec2f) -> array<vec4f, 4> {
  let P = flow.home + q; var o: array<vec4f, 4>;
  for (var c = 0; c < 3; c++) {
    var u = P / TILE1_M; if (c == 1) { u = tile2(P); } else if (c == 2) { u = tile3(P); } let x = u * 256.0 - 0.5; let b = vec2i(floor(x)) - 1 - orbitAt[c].xy; let f = x - floor(x); let X = cubicW(f.x); let Y = cubicW(f.y);
    for (var j = 0; j < 4; j++) { for (var i = 0; i < 4; i++) { let at = min((b + vec2i(i, j)) & vec2i(255), vec2i(31)); for (var p = 0; p < 4; p++) { let v = orbit[1024 * (4 * c + p) + 32 * at.y + at.x]; o[p] += X[i] * Y[j] * vec4f(unpack2x16float(v.x), unpack2x16float(v.y)); } } }
  }
  return o;
}
fn orbitOne(o: ptr<function, array<vec4f, 4>>, m: i32) -> vec2f { let v = (*o)[m / 2]; return select(v.xy, v.zw, (m & 1) == 1); }
const DEEPS = array<f32, 4>(0.0, 0.3, 0.8, 1.6);   /* m, as in simulation/wavesx.wgsl */
/* The hull: xyz — the way out of it at the place p, w — how far its side is, m, below 0 inside. Its sections are round there (common/hull.wgsl). Over the rim of its deck it goes on straight up */
fn poseBack(q: Pose, p: vec3f) -> vec3f { let v = p - vec3f(q.m0.w, q.m1.w, q.m2.w); return vec3f(q.m0.x * v.x + q.m1.x * v.y + q.m2.x * v.z, q.m0.y * v.x + q.m1.y * v.y + q.m2.y * v.z, q.m0.z * v.x + q.m1.z * v.y + q.m2.z * v.z); }
fn hullNear(q: Pose, p: vec3f) -> vec4f {
  let b = poseBack(q, p); let r = length(b.xz); let j = u32(round(atan2(b.z, b.x) / 6.2831853 * f32(HULL_DIRS)) + f32(HULL_DIRS)) % HULL_DIRS; let n = u32(hullShape[0].x);
  var best = 1e9; var to = vec2f(1.0, 0.0); var inside = false; var a = vec2f(hullCut(0u, j).x, 0.0);   /* height, radius; closed by its bottom, open upwards */
  for (var s = 0u; s <= n; s++) {
    var c = vec2f(hullCut(n - 1u, j).x, 0.0); if (s < n) { c = hullCut(s, j); } if (c.x > hullShape[0].z || s == n) { c = vec2f(20.0, a.y); } if (a.x > 19.0) { break; }
    let e = c - a; let t = clamp(dot(vec2f(b.y, r) - a, e) / max(dot(e, e), 1e-9), 0.0, 1.0); let d = vec2f(b.y, r) - a - t * e; if (dot(d, d) < best) { best = dot(d, d); to = d; }
    if (b.y >= min(a.x, c.x) && b.y < max(a.x, c.x) && r < mix(a.y, c.y, (b.y - a.x) / (c.x - a.x))) { inside = true; }
    a = c;
  }
  let d = sqrt(best); let w = select(to, -to, inside) / max(d, 1e-5); let o = vec3f(w.y * b.x / max(r, 1e-5), w.x, w.y * b.z / max(r, 1e-5)); return vec4f(poseTurn(q, o), select(d, -d, inside));
}
fn hullV(p: vec3f) -> vec3f { let b = poseBack(place.now, p); return clamp((p - posePoint(place.was, b)) / max(flow.dt, 1e-3), vec3f(-8.0), vec3f(8.0)); }
fn sound(x: f32) -> bool { return (bitcast<u32>(x) & 0x7F800000u) != 0x7F800000u; }
/* c within n, which repeats; folded — for one that is less than n beyond it */
fn wrapped(c: vec2i, n: i32) -> vec2i { return ((c % n) + n) % n; }
fn folded(c: vec2i, n: i32) -> vec2i { return c + select(vec2i(0), vec2i(n), c < vec2i(0)) - select(vec2i(0), vec2i(n), c >= vec2i(n)); }
fn texel(c: vec2i) -> vec2i { return folded(c, FLOW_N); }
/* The cell that the texel i holds */
fn cellOf(i: vec2i) -> vec2i { let m = vec2i(floor(place.middle / FLOW_CELL + 1e-3)); return m + wrapped(i - m + FLOW_N / 2, FLOW_N) - FLOW_N / 2; }
fn restOf(c: vec2i) -> vec2f { return (vec2f(c) + 0.5) * FLOW_CELL; }
/* How far the edge of the egg is, m, below 0 outside; o — from its middle, m. That is the middle of a column, place.at, so that the page knows which columns lie in it (flowColumns, webgpu/scene/flow.js: change them together) */
fn edgeAt(o: vec2f) -> f32 {
  let d = o + 0.5 * (flow.long - flow.fore) * flow.along; return min(eggEdge(vec2f(dot(d, flow.along), d.y * flow.along.x - d.x * flow.along.y), flow.fore, flow.wide, flow.long - flow.wide), FLOW_MOST - length(o));
}
fn flowShape(c: vec2i) -> f32 { return edgeAt(restOf(c) - place.middle); }
/* How much is left at o of what there is at the hull: 1 there, half of it half way, exactly 0 at the edge, level at both */
fn wayAt(o: vec2f) -> f32 { let e = edgeAt(o); if (e <= 0.0) { return 0.0; } return e / (e + max(length(o + 0.5 * (flow.long - flow.fore) * flow.along) - flow.widest, 0.0)); }   /* 1 at the hull, 0 at the edge */
fn waneAt(o: vec2f) -> f32 { let t = wayAt(o); return t * t * (3.0 - 2.0 * t); }
/* The same for a step: what runs away from the body at the speed v, m/s, and with the water that is carried past it has come from a place where more was left. So it goes down by the curve whatever the step is, nothing is cut off at the edge and nothing comes back from there */
fn wane(o: vec2f, v: f32, dt: f32) -> f32 {
  let now = waneAt(o); if (now <= 0.0) { return 0.0; } let d = o + 0.5 * (flow.long - flow.fore) * flow.along;
  return min(now / max(waneAt(o - (v * d / max(length(d), 1e-3) + flow.goes) * dt), 1e-6), 1.0);
}
/* Speed of a group of its waves, taken twice as long as the body is wide, as flowFar in webgpu/scene/flow.js, m/s */
fn waveSpeed() -> f32 { return 0.5 * sqrt(9.81 * 4.0 * flow.widest / 6.2831853); }
/* The columns that are counted, from that of the middle, x and z of 16 bits. The list is filled up with a column outside the egg */
@group(0) @binding(AUTO) var<storage, read> columns: array<u32>;
/* The column of an invocation of a pass over them: groups of 8 × 8 in one row */
fn flowTexel(g: vec2u) -> vec2i { let q = columns[64u * (g.x / 8u) + 8u * g.y + g.x % 8u]; return wrapped(place.at + vec2i(i32(q << 16u) >> 16u, i32(q) >> 16u), FLOW_N); }
fn driftAt(d: f32) -> vec2f { return sea.drift * (0.1 + 0.9 * exp(-d / (1.0 + 0.5 * sea.hs))); }

@compute @workgroup_size(1) fn mainPlace() {
  atomicStore(&wetPieces, 0u);
  var q = flowPoses[flow.first]; q.m0.w -= flow.home.x; q.m2.w -= flow.home.y; let fresh = flow.fresh == 1u; let at = restUnder(flow.home + vec2f(q.m0.w, q.m2.w), sea.windD) - flow.home;
  if (fresh) { place.moved = vec2f(0.0); } else if (flow.fresh == 2u) { place.moved = at - place.body - flow.path; } place.path = flow.path + place.moved; let rest = at - place.path;
  if (fresh) { place.mid = rest; } else { let go = rest - place.mid; place.mid += go * min(1.0, 0.15 / max(length(go), 1e-6)); }
  if (flow.fresh != 0u) { place.was = q; } else { place.was = place.now; }
  place.now = q; place.body = rest; place.fresh = flow.fresh; place.at = vec2i(floor((place.mid + 0.5 * (flow.long - flow.fore) * flow.along) / FLOW_CELL)); place.middle = restOf(place.at);
  let P = flow.home + rest + place.path; let first = array<vec2f, 3>(P / TILE1_M, tile2(P), tile3(P)); for (var c = 0; c < 3; c++) { orbitAt[c] = vec4i(vec2i(floor(first[c] * 256.0 - 0.5)) - 15, 0, 0); }
}
/* The hull pushes the water: its side in HULL_DIRS wedges, each section and the bottom in four strips. A piece that moves out of the hull at the speed v against the sea drives v times its area of water away in a second, one that moves inwards draws as much in; a hull that is carried along with the water does nothing. So each is a source in the water at its place and depth, and the map makes the waves of it: the deeper it is, the less of the short ones.
   That leaves out that the water flows round the hull from one piece to the other. Against the exact motion of low waves around a buoy those of 3–8 m come out 0.6–1.0 times as high when it sways and 1.1–1.6 times when it heaves */
struct Piece { at: vec2f, deep: f32, flows: f32 }   /* rest point less the path; how deep under the water, m; m³/s */
@group(0) @binding(AUTO) var<storage, read_write> pieces: array<Piece>;   /* only those under the water, in any order, */
@group(0) @binding(AUTO) var<storage, read_write> wetPieces: atomic<u32>;   /* and how many there are */
@compute @workgroup_size(64) fn mainHull(@builtin(global_invocation_id) g: vec3u) {
  let j = g.x & 15u; let strip = f32((g.x >> 4u) & 3u); let s = g.x >> 6u;
  if (g.x == 0u) { var all = orbitSum(place.body + place.path); let u = orbitOne(&all, 1); let h = orbitOne(&all, 0); let w = driftAt(0.0); place.sea = vec4f(u.x + w.x, h.y, u.y + w.y, h.x); }
  if (s >= u32(hullShape[0].x)) { return; }
  let b = hullCut(s, j); var a = vec2f(b.x, 0.0); if (s > 0u) { a = hullCut(s - 1u, j); } let m = mix(a, b, (strip + 0.5) / 4.0); let d = (b - a) / 4.0; let to = hullDir(j);   /* height, radius */
  let p = vec3f(m.y * to.x, m.x, m.y * to.y); let P = posePoint(place.now, p); let V = clamp((P - posePoint(place.was, p)) / max(flow.dt, 1e-3), vec3f(-8.0), vec3f(8.0)); let out = poseTurn(place.now, 6.2831853 / f32(HULL_DIRS) * m.y * vec3f(d.x * to.x, -d.y, d.x * to.y));
  let rest = place.body + P.xz - vec2f(place.now.m0.w, place.now.m2.w); var all = orbitSum(rest + place.path); let deep = orbitOne(&all, 0).x + mapTop(rest).x - P.y;
  let high = max(abs(poseTurn(place.now, vec3f(d.y * to.x, d.x, d.y * to.y)).y), 0.02); let wet = clamp(deep / high + 0.5, 0.0, 1.0); if (wet <= 0.0) { return; }
  var k = 0; if (deep > DEEPS[1]) { k = 1; } if (deep > DEEPS[2]) { k = 2; } let t = clamp((deep - DEEPS[k]) / (DEEPS[k + 1] - DEEPS[k]), 0.0, 1.0); let u = mix(orbitOne(&all, 2 * k + 1), orbitOne(&all, 2 * k + 3), t) + driftAt(max(deep, 0.0)); let up = mix(orbitOne(&all, 2 * k).y, orbitOne(&all, 2 * k + 2).y, t);
  let flows = wet * dot(V - vec3f(u.x, up, u.y), out); if (sound(flows) && flows != 0.0) { pieces[atomicAdd(&wetPieces, 1u)] = Piece(rest, max(deep, 0.0), flows); }
}
fn riseAt(c: vec2i) -> f32 { return textureLoad(riseT, texel(c), 0).x; }
/* How much a wave so steep breaks in a step, 0…1, by the steepest way to a neighbour: for the turbulence and the ripples that breaking makes. The wave itself loses what slides off it (mapSlides, scene/flowmap.wgsl) */
fn breaksAt(c: vec2i) -> f32 {
  let h = riseAt(c); let m = max(max(abs(riseAt(c + vec2i(1, 0)) - h), abs(riseAt(c - vec2i(1, 0)) - h)), max(abs(riseAt(c + vec2i(0, 1)) - h), abs(riseAt(c - vec2i(0, 1)) - h))); return 0.45 * smoothstep(FLOW_STEEP, 2.0 * FLOW_STEEP, m / FLOW_CELL);
}
fn nextTo(k: i32) -> vec2i { let d = vec2i(1 - (k & 2), 0); return select(d, d.yx, (k & 1) == 1); }
const BREAKS: f32 = 0.577;   /* tan 30°: so steep are the sides of the highest wave that runs (Stokes 1880, a crest of 120°) */
/* Catmull and Rom over 16 texels by nine fetches of the filter. what: 1 — the height, 2 — the turbulence, kept between the four nearest: none may come out below 0 */
fn cubicAt(p: vec2f, what: i32) -> vec4f {
  let b = floor(p - 0.5) + 0.5; let f = p - b; let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f); let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f); let m = w1 + w2;
  let X = vec3f(b.x - 1.0, b.x + w2.x / m.x, b.x + 2.0) / f32(FLOW_N); let Y = vec3f(b.y - 1.0, b.y + w2.y / m.y, b.y + 2.0) / f32(FLOW_N); let U = vec3f(w0.x, m.x, w3.x); let V = vec3f(w0.y, m.y, w3.y); var o = vec4f(0.0);
  for (var j = 0; j < 3; j++) { for (var i = 0; i < 3; i++) { let at = vec2f(X[i], Y[j]); if (what == 1) { o += U[i] * V[j] * textureSampleLevel(riseT, wrapS, at, 0.0); } else { o += U[i] * V[j] * textureSampleLevel(churnT, wrapS, at, 0.0); } } }
  if (what != 2) { return o; } let c = vec2i(b); var lo = vec4f(1e9); var hi = vec4f(-1e9); for (var j = 0; j < 4; j++) { let q = texel(c + vec2i(j & 1, j >> 1u)); var t = vec4f(0.0); t = textureLoad(churnT, q, 0); lo = min(lo, t); hi = max(hi, t); }
  return clamp(o, lo, hi);
}
/* Ripples in turbulent water. Turbulence of the velocity u takes energy from waves of the speed c and the frequency w at the rate CALMS·(u/c)²·w (Teixeira and Belcher 2002, eq. 3.24 with its constant 0.6 for the amplitude; laboratory data scatter widely about it), the wind gives it at GROWS·(f/c)²·w, f — its friction velocity (Plant 1982). Both go by w/c² alike: the ripples of any length die where u is above 0.18·f */
const CALMS: f32 = 1.2; const GROWS: f32 = 0.04;
const OWN_K: f32 = 126.0;                     /* wave number of the ripples of the body, 1/m: those of 2–14 cm, as they are drawn (wakeRipples, scene/watersurface.wgsl) */
const SEA_K = vec2f(21.0, 126.0);             /* of the ripples of the sea: 14–62 cm and 2–14 cm */
fn rateOf(k: f32) -> f32 { return k * k / sqrt(9.81 * k + 7.3e-5 * k * k * k); }   /* w / c² */
@group(0) @binding(AUTO) var churnT: texture_2d<f32>;      /* velocity of the turbulence squared, m²/s²; by how much the variance of the ripples of the sea is less there, 0…1: of the longer and of the shorter ones */
@group(0) @binding(AUTO) var churnOut: texture_storage_2d<rgba16float, write>;
/* Share of the wind behind the body, squared: none in the cavity, then it comes back, as behind a building (Röckle 1990) */
fn leeAt(d: vec2f) -> f32 {
  let s = dot(d, sea.windD) - flow.widest; let n = (d.x * sea.windD.y - d.y * sea.windD.x) / max(flow.lee.x, FLOW_CELL); if (s <= 0.0 || abs(n) >= 1.0) { return 1.0; }
  let cave = flow.lee.y * sqrt(1.0 - n * n); if (s > 3.0 * cave) { return 1.0; } let v = 1.0 - pow(min(cave / s, 1.0), 1.5); return v * v;
}
/* The share e of the variance after a step: it grows to what the wind there upholds, e' = e·(grow·(lee − e) − die) */
fn regrown(e: f32, k: f32, u2: f32, lee: f32) -> f32 {
  let r = rateOf(k) * flow.dt; let grow = GROWS * flow.stress * flow.stress * r; let a = clamp(grow * lee - CALMS * u2 * r, -20.0, 20.0); let was = max(e, 0.02); if (abs(a) < 1e-4) { return was / (1.0 + grow * was); }
  let x = exp(a); return clamp(was * x / (1.0 + grow * was * (x - 1.0) / a), 0.0, 1.0);
}
@compute @workgroup_size(8, 8) fn mainChurn(@builtin(global_invocation_id) g: vec3u) {
  let i = flowTexel(g.xy); let c = cellOf(i); if (flowShape(c) <= 0.0 || place.fresh == 1u) { textureStore(churnOut, i, vec4f(0.0)); return; }
  let p = vec2f(i) + 0.5 - surfaceAt(c).yz * flow.dt / FLOW_CELL; let was = cubicAt(p, 2);
  /* It dies as behind a grid, its energy as the time to the power −1.25 (Comte-Bellot and Corrsin 1966): du²/dt = −2/3·u³ / l, l growing as u falls */
  var u2 = max(was.x, 1e-8); u2 = pow(pow(u2, -0.8) + 0.5333 * flow.dt / flow.eddies, -1.25);
  /* It comes from the hull, 0.3 of its speed in the water, as close behind blunt bodies, and from what the breaking crests lose, in the upper quarter of a metre */
  let o = restOf(c) - place.body; if (length(o) < flow.widest + 1.0) { let P = vec3f(place.now.m0.w + o.x, place.sea.w + riseAt(i), place.now.m2.w + o.y); if (hullNear(place.now, P).w < 1.5 * FLOW_CELL) { let v = hullV(P) - place.sea.xyz; u2 = max(u2, 0.09 * dot(v, v)); } }
  let slope = vec2f(riseAt(i + vec2i(1, 0)) - riseAt(i - vec2i(1, 0)), riseAt(i + vec2i(0, 1)) - riseAt(i - vec2i(0, 1))) / (2.0 * FLOW_CELL); let breaks = breaksAt(i); u2 += 2.0 / 3.0 * 2.0 * 9.81 * breaks * FLOW_CELL * FLOW_CELL / 4.0 * dot(slope, slope) / 0.25;
  if (!sound(u2)) { u2 = 0.0; } u2 = min(u2, 4.0); let lee = leeAt(restOf(c) - place.body); textureStore(churnOut, i, vec4f(u2, (1.0 - regrown(1.0 - was.y, SEA_K.x, u2, lee)), (1.0 - regrown(1.0 - was.z, SEA_K.y, u2, lee)), 0.0));
}
/* For the size of the egg: mean square of the slopes on a ring of 1.5 m around the body */
@group(0) @binding(AUTO) var<storage, read_write> askOut: vec4f;
var<workgroup> asked: array<vec2f, 64>;
@compute @workgroup_size(64) fn mainAsk(@builtin(local_invocation_index) j: u32) {
  let R = flow.widest + 1.5; let n = min(2 * i32(ceil(R / FLOW_CELL)) + 1, FLOW_N); let from_ = vec2i(floor(place.body / FLOW_CELL)) - n / 2; var o = vec2f(0.0);
  for (var q = i32(j); q < n * n; q += 64) {
    let c = from_ + vec2i(q % n, q / n); let d = distance(restOf(c), place.body); if (d > R) { continue; } if (d < flow.widest + FLOW_CELL) { continue; }
    let s = vec2f(riseAt(c + vec2i(1, 0)) - riseAt(c - vec2i(1, 0)), riseAt(c + vec2i(0, 1)) - riseAt(c - vec2i(0, 1))) / (2.0 * FLOW_CELL); o += vec2f(dot(s, s), 1.0);
  }
  asked[j] = o; workgroupBarrier(); if (j != 0u) { return; } for (var k = 1u; k < 64u; k++) { o += asked[k]; } askOut = vec4f(o.x / max(o.y, 1.0), 0.0, 0.0, 0.0);
}
/* The height of the map for these columns, and the ripples of the body */
@compute @workgroup_size(8, 8) fn mainRise(@builtin(global_invocation_id) g: vec3u) {
  let i = flowTexel(g.xy); let c = cellOf(i); if (flowShape(c) <= 0.0 || place.fresh == 1u) { textureStore(riseOut, i, vec4f(0.0)); return; }
  let e = riseAt(i + vec2i(1, 0)); let w = riseAt(i - vec2i(1, 0)); let n = riseAt(i + vec2i(0, 1)); let s = riseAt(i - vec2i(0, 1)); let here = textureLoad(riseT, i, 0); let now = surfaceAt(c); let up = (now.x - here.x) / max(flow.dt, 1e-3); let p = vec2f(i) + 0.5 - now.yz * flow.dt / FLOW_CELL;
  var way = vec2f(0.0); var own = 0.0; if (FLOW_OWN) {
  let slope = vec2f(e - w, n - s) / (2.0 * FLOW_CELL); let was = mix(textureSampleLevel(riseT, wrapS, p / f32(FLOW_N), 0.0), 0.25 * (textureLoad(riseT, texel(i + vec2i(1, 0)), 0) + textureLoad(riseT, texel(i - vec2i(1, 0)), 0) + textureLoad(riseT, texel(i + vec2i(0, 1)), 0) + textureLoad(riseT, texel(i - vec2i(0, 1)), 0)), 0.2);
  let out = restOf(cellOf(i)) - place.body; way = mix(was.yz, clamp(-up * slope, vec2f(-1.0), vec2f(1.0)) + 2e-4 * out / max(length(out), 1e-3), 1.0 - exp(-1.2 * flow.dt));   /* where there are no waves it leads away from the body */
  /* What the breaking crests lose goes into the ripples, and only that: turbulence lifts the surface but makes no waves that run. It takes them away, and the wind does: those that run against it at the rate at which it raises those that run with it (Plant 1982, by the cosine of the angle), and all of them as its own ripples come back */
  let still = textureLoad(churnT, i, 0); let lost = 2.0 * breaksAt(i) * FLOW_CELL * FLOW_CELL / 4.0 * dot(slope, slope) * OWN_K * OWN_K; let along = dot(way, sea.windD) / max(length(way), 1e-9);
  let wind = GROWS * flow.stress * flow.stress * leeAt(out) * (max(-along, 0.0) + 1.0 - still.z); own = clamp(max(was.w, 0.0) * exp(-((CALMS * still.x + wind) * rateOf(OWN_K) + 4e-6 * OWN_K * OWN_K) * flow.dt) + lost, 0.0, flow.full);
  }
  textureStore(riseOut, i, vec4f(now.x, way, own));
}

/* What the water reads (common/wakeat.wgsl) */
struct FlowSeen { from_: vec2f, middle: vec2f, on: f32, bend: f32, tall: f32, pieces: f32, half: vec2f, along: vec2f, mid: vec2f }   /* as there */
@group(0) @binding(AUTO) var<storage, read_write> seenOut: FlowSeen;
@group(0) @binding(AUTO) var<storage, read_write> bendsOut: array<u32>;
@compute @workgroup_size(8, 8) fn mainBends(@builtin(global_invocation_id) g: vec3u) {
  if (any(vec2i(g.xy) >= vec2i(FLOW_N / 8))) { return; } let no = u32(FLOW_N / 8) * g.y + g.x; if (edgeAt(mapRest(8 * vec2i(g.xy) + 4) - place.middle) < -8.0 * FLOW_CELL) { bendsOut[no] = 0u; return; }   /* far from the egg there is nothing */
  var o = vec2f(0.0); for (var j = 0; j < 64; j++) { let c = 8 * vec2i(g.xy) + vec2i(j & 7, j >> 3u); let h = riseAt(c); o = max(o, vec2f(max(abs(riseAt(c + vec2i(1, 0)) + riseAt(c - vec2i(1, 0)) - 2.0 * h), abs(riseAt(c + vec2i(0, 1)) + riseAt(c - vec2i(0, 1)) - 2.0 * h)) / (FLOW_CELL * FLOW_CELL), abs(h))); }
  bendsOut[no] = pack2x16float(o);
}
var<workgroup> mosts: array<vec2f, 64>;
@compute @workgroup_size(64) fn mainSeen(@builtin(local_invocation_index) i: u32) {
  var o = vec2f(0.0); for (var j = i; j < u32(FLOW_N * FLOW_N / 64); j += 64u) { o = max(o, unpack2x16float(bendsOut[j])); } mosts[i] = o; workgroupBarrier(); if (i != 0u) { return; }
  for (var j = 1u; j < 64u; j++) { o = max(o, mosts[j]); } let middle = place.middle; seenOut = FlowSeen(flow.home + place.path, middle, 1.0 + flow.ripple, o.x, o.y, f32(FLOW_N / 8), flow.light, flow.along, middle - 0.5 * (flow.long - flow.fore) * flow.along);
}
/* What is shown of it: the sea gets it only through this pass, on the points of the map. The waves go down on their way already (wane), but the water that the body pushes about goes on up to the edge, and so does what it has churned: here all comes to exactly 0 there, the height in the outer
   half of the way, the ripples and the calm (mainFine) by the whole curve. */
@group(0) @binding(AUTO) var shownOut: texture_storage_2d<rgba16float, write>;
/* The first of the groups of 8 × 8 points around the egg; flowRun (webgpu/scene/flow.js) counts in the same way how many they are. Those around it hold 0 already */
fn shownFrom() -> vec2i { if (flow.reach > 15.0) { return vec2i(0); } return vec2i(floor((place.middle - flow.reach) / (8.0 * MAP_CELL))); }
@compute @workgroup_size(8, 8) fn mainShow(@builtin(global_invocation_id) g: vec3u) {
  let i = wrapped(8 * shownFrom() + vec2i(g.xy), MAP_N); let m = mapRest(i); let o = m - place.middle; if (edgeAt(o) <= 0.0) { textureStore(shownOut, i, vec4f(0.0)); return; } let was = textureSampleLevel(riseT, wrapS, m / (f32(MAP_N) * MAP_CELL), 0.0); let h = mapNow[mapNo(i)].x;
  textureStore(shownOut, i, vec4f(h * smoothstep(0.0, 0.5, wayAt(o)), was.yz, was.w * waneAt(o)));
}
/* For the light: a map of the strip that holds the egg, along it and across, flow.light — half its length and half its width, m: as fine as the screen shows it (flowLight, webgpu/scene/flow.js). In it the slopes of the height by the cubic of Catmull and Rom, through every point, as the mesh has it, its 16 columns by four gathers, and how much the ripples of the sea are calmed there (mainChurn) */
@group(0) @binding(AUTO) var fineOut: texture_storage_2d<rgba16float, write>;
fn sharpW(f: f32) -> vec4f { return 0.5 * vec4f(f * (-1.0 + f * (2.0 - f)), 2.0 + f * f * (-5.0 + 3.0 * f), f * (1.0 + f * (4.0 - 3.0 * f)), f * f * (f - 1.0)); }   /* as in common/wakeat.wgsl */
fn sharpD(f: f32) -> vec4f { return 0.5 * vec4f(-1.0 + f * (4.0 - 3.0 * f), f * (-10.0 + 9.0 * f), 1.0 + f * (8.0 - 9.0 * f), f * (3.0 * f - 2.0)); }   /* and its slope */
fn riseSlope(m: vec2f) -> vec2f {
  let x = m / FLOW_CELL - 0.5; let i = floor(x); let f = x - i; let n = f32(FLOW_N); let X = sharpW(f.x); let Y = sharpW(f.y); let U = sharpD(f.x); let V = sharpD(f.y);
  let a = textureGather(0, riseT, wrapS, i / n); let b = textureGather(0, riseT, wrapS, (i + vec2f(2.0, 0.0)) / n); let c = textureGather(0, riseT, wrapS, (i + vec2f(0.0, 2.0)) / n); let d = textureGather(0, riseT, wrapS, (i + 2.0) / n);
  let r0 = vec4f(a.wz, b.wz); let r1 = vec4f(a.xy, b.xy); let r2 = vec4f(c.wz, d.wz); let r3 = vec4f(c.xy, d.xy);
  return vec2f(dot(U, Y.x * r0 + Y.y * r1 + Y.z * r2 + Y.w * r3), dot(X, V.x * r0 + V.y * r1 + V.z * r2 + V.w * r3)) / FLOW_CELL;
}
@compute @workgroup_size(8, 8) fn mainFine(@builtin(global_invocation_id) g: vec3u) {
  let i = vec2i(g.xy); let q = (2.0 * (vec2f(i) + 0.5) / vec2f(textureDimensions(fineOut)) - 1.0) * flow.light; let m = place.middle + q.x * flow.along + q.y * vec2f(-flow.along.y, flow.along.x);   /* less the path */
  if (flowShape(vec2i(floor(m / FLOW_CELL))) < -0.5) { textureStore(fineOut, i, vec4f(0.0)); return; }
  textureStore(fineOut, i, vec4f(riseSlope(m), waneAt(m - place.middle) * textureSampleLevel(churnT, wrapS, m / (f32(FLOW_N) * FLOW_CELL), 0.0).yz));
}
