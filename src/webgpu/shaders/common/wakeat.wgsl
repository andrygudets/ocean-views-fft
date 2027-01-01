/* What a body changes in the surface of the water around it (scene/flow.wgsl), as whoever draws the water asks for it. p — a rest point of the water, local, m; fp — how coarse it is wanted, m. Its textures stand on the rest points that the current carries along and repeat every FLOW_SIDE metres */
const FLOW_SIDE: f32 = 32.0;   /* as FLOW_N · FLOW_CELL in scene/flow.wgsl */
struct FlowSeen { from_: vec2f, middle: vec2f, on: f32, bend: f32, tall: f32, spare: f32 }   /* rest point where they begin, local; the middle of what is counted, from there, m; 0 — there is no body; the strongest bend, 1/m, and the largest height of all, m */
@group(0) @binding(AUTO) var<storage, read> flowSeen: FlowSeen;
@group(0) @binding(AUTO) var<storage, read> flowBends: array<vec2f>;   /* the same in each of 32 × 32 pieces */
@group(0) @binding(AUTO) var flowT: texture_2d<f32>;       /* height, m */
@group(0) @binding(AUTO) var flowFineT: texture_2d<f32>;   /* slopes along x and z, those of its ripples too; how much the water is stirred, 0…1 */
/* May a body change anything within far metres of the point? Only there the rest is asked for */
fn waveNear(p: vec2f, far: f32) -> bool { let d = abs(p - flowSeen.from_ - flowSeen.middle); return flowSeen.on > 0.5 && max(d.x, d.y) < 0.49 * FLOW_SIDE + far; }
/* A cubic B-spline by four fetches of the filter: under a bilinear fetch its texels would be seen */
fn flowSpline(T: texture_2d<f32>, u: vec2f) -> vec4f {
  let n = vec2f(textureDimensions(T)); let x = u * n - 0.5; let i = floor(x); let f = x - i; let X = cubicW(f.x); let Y = cubicW(f.y); let s = vec2f(X.x + X.y, Y.x + Y.y); let b = (i - 0.5 + vec2f(X.y, Y.y) / s) / n; let c = (i + 1.5 + vec2f(X.w, Y.w) / (1.0 - s)) / n;
  return mix(mix(textureSampleLevel(T, wrapS, c, 0.0), textureSampleLevel(T, wrapS, vec2f(b.x, c.y), 0.0), s.x), mix(textureSampleLevel(T, wrapS, vec2f(c.x, b.y), 0.0), textureSampleLevel(T, wrapS, b, 0.0), s.x), s.y);
}
/* For the mesh: height, m, added to that of the sea. Where its cells are too large for these waves there are none */
fn wakeLift(p: vec2f, fp: f32) -> f32 { let much = 1.0 - smoothstep(0.8, 3.0, fp); if (much <= 0.0 || !waveNear(p, 0.0)) { return 0.0; } return much * flowSpline(flowT, (p - flowSeen.from_) / FLOW_SIDE).x; }
/* For the light, with the ripples: slopes along x and z, added to those of the sea; how much the water is stirred there: the ripples of the wind give way to those of the body */
fn wakeWave(p: vec2f, fp: f32) -> vec3f {
  if (!waveNear(p, 0.0)) { return vec3f(0.0); } let u = (p - flowSeen.from_) / FLOW_SIDE; let l = log2(max(fp * f32(textureDimensions(flowFineT).x) / FLOW_SIDE, 1.0)); var o: vec4f; if (l > 0.5) { o = textureSampleLevel(flowFineT, wrapS, u, l); } else { o = flowSpline(flowFineT, u); } return o.xyw;
}
/* The most that it bends and rises within R metres of the point, for the mesh (worth, scene/split.wgsl): it never grows when the disc shrinks */
fn wakeBend(p: vec2f, R: f32) -> vec2f {
  if (R > 2.0) { return vec2f(flowSeen.bend, flowSeen.tall); } let m = (p - flowSeen.from_) * 32.0 / FLOW_SIDE; let r = R * 32.0 / FLOW_SIDE; let from_ = vec2i(floor(m - r)); let to = vec2i(floor(m + r)); var o = vec2f(0.0);
  for (var y = from_.y; y <= to.y; y++) { for (var x = from_.x; x <= to.x; x++) { o = max(o, flowBends[32 * (y & 31) + (x & 31)]); } } return o;
}
/* Height of the drawn water with it: for the eye, not for the bodies, or one would rock itself */
fn waterDrawnAt(P: vec2f, wd: vec2f) -> f32 {
  let h = waterHeightAt(P, wd); if (!waveNear(P, sea.hs + 1.0)) { return h; }
  return h + wakeLift(restUnder(P, wd), 0.0);
}
