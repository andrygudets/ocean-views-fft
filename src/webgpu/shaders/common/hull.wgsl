/* A hull in the water (common/objects/hull.js, webgpu/scene/bodies.js): how much of it is under, and the line of the water on it. That line is counted once a frame, by mainLine, right after the body has made its step; whoever needs it only reads it.
   hullShape: 0 — number of sections, widest radius, height of the rim of the deck, volume under the waterline in calm water, m³; from 2 on five for each section: its height, then its radii in HULL_DIRS directions, from the x of the body to its z */
const HULL_DIRS: u32 = 16u;   /* as in common/objects/hull.js */
@group(0) @binding(AUTO) var<storage, read> hullShape: array<vec4f>;
struct Afloat {
  line: array<vec4f, HULL_DIRS>,   /* where the water stands on it: place from home, m, height, m, distance from its axis, m, 0 — in this direction it is under the water as a whole or over it */
  run: array<vec4f, HULL_DIRS>,    /* the water at its widest there, less the hull: velocity aside, m/s, how fast it rises on it, m/s, how deep it stands over the rim of the deck, m; below 0 — the deck is dry */
  keep: array<vec4f, HULL_DIRS>,   /* rest point of the water there, from home, and its height on the hull, m */
  centre: vec3f, volume: f32,      /* of what is under the water: its middle, from home, m; m³ */
  r: f32, rate: f32,               /* radius of a circle as large as the line of the water, m; how fast the volume grows, m³/s */
  deep: f32, widest: f32,          /* the water over the middle of what is under, m; the widest radius of the hull, m */
  rest: vec2f, born: f32, how: u32,   /* rest point of the water at the body, from home; number of its beginning; 0 — in the air, 1 — it floats, 2 — the water is on its deck, 3 — it is under */
  foot: array<vec2f, HULL_DIRS>,   /* rest points of the water at the line, from home, m: its outline among them */
}
fn hullDir(j: u32) -> vec2f { let a = 6.2831853 / f32(HULL_DIRS) * f32(j); return vec2f(cos(a), sin(a)); }
/* Section s in the direction j: height, radius */
fn hullCut(s: u32, j: u32) -> vec2f { return vec2f(hullShape[2u + 5u * s].x, hullShape[3u + 5u * s + (j >> 2u)][j & 3u]); }
/* What is under the water of one of the wedges around the axis: the moments, m⁴, in the axes of the body, and the volume. The water is the plane top + slope·(p − at), taken at two thirds of the radius, where the middle of a wedge is */
fn hullWedge(q: Pose, j: u32, top: f32, slope: vec2f, at: vec2f) -> vec4f {
  let d = hullDir(j); let n = u32(hullShape[0].x); var o = vec4f(0.0); var a = hullCut(0u, j); var A = posePoint(q, vec3f(0.6667 * a.y * d.x, a.x, 0.6667 * a.y * d.y)); var sa = top + dot(slope, A.xz - at) - A.y;
  for (var s = 1u; s < n; s++) {
    let b = hullCut(s, j); let B = posePoint(q, vec3f(0.6667 * b.y * d.x, b.x, 0.6667 * b.y * d.y)); let sb = top + dot(slope, B.xz - at) - B.y;
    if (b.x > a.x && max(sa, sb) > 0.0) {
      let c = sa / select(sa - sb, 1.0, sa == sb); let u = mix(a, b, select(c, 0.0, sa >= 0.0)); let v = mix(a, b, select(c, 1.0, sb >= 0.0)); let m = 0.5 * (u + v); let k = 6.2831853 / f32(HULL_DIRS) * (v.x - u.x) / 6.0;
      let aside = k / 3.0 * (u.y * u.y * u.y + 4.0 * m.y * m.y * m.y + v.y * v.y * v.y);
      o += vec4f(aside * d.x, 0.5 * k * (u.x * u.y * u.y + 4.0 * m.x * m.y * m.y + v.x * v.y * v.y), aside * d.y, 0.5 * k * (u.y * u.y + 4.0 * m.y * m.y + v.y * v.y));
    }
    a = b; sa = sb;
  }
  return o;
}
/* Volume under the water, m³, for the physics of a body: the water is a plane there */
fn hullWet(q: Pose, top: f32, slope: vec2f, at: vec2f) -> f32 { var v = 0.0; for (var j = 0u; j < HULL_DIRS; j++) { v += hullWedge(q, j, top, slope, at).w; } return v; }

@group(0) @binding(AUTO) var<uniform> hullBody: Body;
@group(0) @binding(AUTO) var<storage, read> hullPoses: array<Pose>;
@group(0) @binding(AUTO) var<storage, read_write> afloatOut: Afloat;
var<workgroup> hullWedges: array<vec4f, HULL_DIRS>;
var<workgroup> hullTops: array<vec4f, HULL_DIRS>;    /* height of the water, distance of the line from the axis, 1 — all of the wedge is under, over the rim */
@compute @workgroup_size(16) fn mainLine(@builtin(local_invocation_index) j: u32) {
  let q = hullPoses[hullBody.first]; let d = hullDir(j); let n = u32(hullShape[0].x); let wide = hullShape[0].y; let dt = min(hullBody.dt, 0.05); let fresh = afloatOut.born != f32(hullBody.born);
  /* the water at the widest */
  let P = posePoint(q, vec3f(wide * d.x, 0.0, wide * d.y)); let rest = restUnder(P.xz, sea.windD) - hullBody.home; var top = waterHeightAt(P.xz, sea.windD); let first = top; let on = top - P.y;
  /* the line: from above down to the first piece of the side that the water crosses; once more with the water of that very place, for a mast stands far from the rim */
  var r = 0.0; var at = P; var whole = 0.0;
  for (var i = 0; i < 2; i++) {
    r = 0.0; whole = 0.0; var b = hullCut(n - 1u, j); var B = posePoint(q, vec3f(b.y * d.x, b.x, b.y * d.y)); if (top > B.y) { whole = 1.0; break; }
    for (var s = n - 1u; s > 0u; s--) {
      let a = hullCut(s - 1u, j); let A = posePoint(q, vec3f(a.y * d.x, a.x, a.y * d.y));
      if (top > A.y) { let t = clamp((B.y - top) / max(B.y - A.y, 1e-5), 0.0, 1.0); at = mix(B, A, t); r = mix(b.y, a.y, t); break; }
      b = a; B = A;
    }
    if (r == 0.0 || abs(r - wide) < 0.1 || i == 1) { break; }
    top = waterHeightAt(at.xz, sea.windD);
  }
  let rim = posePoint(q, vec3f(wide * d.x, hullShape[0].z, wide * d.y)); hullTops[j] = vec4f(top, r, whole, first - rim.y); hullWedges[j] = hullWedge(q, j, first, vec2f(0.0), vec2f(0.0));
  afloatOut.line[j] = vec4f(at.xz - hullBody.home, top, r);
  if (r > 0.0 && abs(r - wide) > 0.02) { afloatOut.foot[j] = restUnder(at.xz, sea.windD) - hullBody.home; } else { afloatOut.foot[j] = rest; }
  let was = afloatOut.keep[j];
  if (fresh) { afloatOut.run[j] = vec4f(0.0, 0.0, 0.0, first - rim.y); }
  else if (dt > 0.0) {
    var u = sea.drift - (rest - was.xy) / dt; u *= min(1.0, 6.0 / max(length(u), 1e-6));   /* a crest that falls over throws the rest point far in a frame */
    afloatOut.run[j] = vec4f(u, clamp((on - was.z) / dt, -5.0, 5.0), first - rim.y);
  }
  if (fresh || dt > 0.0) { afloatOut.keep[j] = vec4f(rest, on, 0.0); }
  workgroupBarrier(); storageBarrier();
  if (j != 0u) { return; }
  var w = vec4f(0.0); var area = 0.0; var under = 0.0; var over = -1e3; var mean = 0.0; var middle = vec2f(0.0);
  for (var i = 0u; i < HULL_DIRS; i++) { w += hullWedges[i]; let t = hullTops[i]; mean += t.x / f32(HULL_DIRS); area += t.y * t.y / f32(HULL_DIRS); under += t.z; over = max(over, t.w); middle += afloatOut.keep[i].xy / f32(HULL_DIRS); }
  let c = posePoint(q, w.xyz / max(w.w, 1e-6)); let before = afloatOut.volume;
  if (fresh) { afloatOut.rate = 0.0; } else if (dt > 0.0) { afloatOut.rate = (w.w - before) / dt; }
  afloatOut.centre = c - vec3f(hullBody.home.x, 0.0, hullBody.home.y); afloatOut.volume = w.w; afloatOut.r = sqrt(area); afloatOut.deep = select(0.0, mean - c.y, w.w > 0.0); afloatOut.widest = wide; afloatOut.rest = middle; afloatOut.born = f32(hullBody.born);
  afloatOut.how = select(select(select(1u, 2u, over > 0.0), 3u, under > f32(HULL_DIRS) - 0.5), 0u, w.w <= 0.0);
}
