/* What a body changes in the surface of the water around it (scene/flow.wgsl), as whoever draws the water asks for it. p — a rest point of the water, local, m; fp — how coarse it is wanted, m. Its textures stand on the rest points that the current carries along and repeat every FLOW_SIDE metres */
const FLOW_SIDE: f32 = 32.0;   /* as FLOW_METRES in webgpu/scene/flow.js */
struct FlowSeen { from_: vec2f, middle: vec2f, on: f32, bend: f32, tall: f32, pieces: f32, half: vec2f, along: vec2f, mid: vec2f }   /* rest point where they begin, local; the middle of the strip that holds all of it, from there, m; 0 — there is no body, else 1 and the strength of its ripples; the strongest bend, 1/m, and the largest height of all, m; pieces to a side in flowBends; half the length and half the width of the strip, m; where it points; the place of the body in the egg that is counted, from there, m (scene/zones.wgsl) */
@group(0) @binding(AUTO) var<storage, read> flowSeen: FlowSeen;
@group(0) @binding(AUTO) var<storage, read> flowBends: array<u32>;   /* the same in each piece, in halves */
@group(0) @binding(AUTO) var flowT: texture_2d<f32>;       /* height, m; where the waves of the body run to, their energy along x and z; its ripples, variance of their slopes */
@group(0) @binding(AUTO) var flowFineT: texture_2d<f32>;   /* a map of that strip alone, along it and across: slopes along x and z; by how much the variance of the ripples of the sea is less there, 0…1: of those of 14–62 cm and of the shorter ones */
/* May a body change anything within far metres of the point? Only there the rest is asked for */
fn waveAt(p: vec2f) -> vec2f { let d = p - flowSeen.from_ - flowSeen.middle; return vec2f(dot(d, flowSeen.along), d.y * flowSeen.along.x - d.x * flowSeen.along.y); }   /* along the strip and across, m */
fn waveNear(p: vec2f, far: f32) -> bool { return flowSeen.on > 0.5 && all(abs(waveAt(p)) < flowSeen.half + far); }
/* For the mesh: height, m, added to that of the sea. Where its cells are too large for these waves there are none. Its 16 texels by four gathers, by the cubic of Catmull and Rom, which goes through all the points */
fn sharpW(f: f32) -> vec4f { return 0.5 * vec4f(f * (-1.0 + f * (2.0 - f)), 2.0 + f * f * (-5.0 + 3.0 * f), f * (1.0 + f * (4.0 - 3.0 * f)), f * f * (f - 1.0)); }
fn wakeLift(p: vec2f, fp: f32) -> f32 {
  let much = 1.0 - smoothstep(0.8, 3.0, fp); if (much <= 0.0 || !waveNear(p, 0.0)) { return 0.0; } let n = vec2f(textureDimensions(flowT)); let x = (p - flowSeen.from_) / FLOW_SIDE * n - 0.5; let i = floor(x); let f = x - i; let X = sharpW(f.x); let Y = sharpW(f.y);
  let a = textureGather(0, flowT, wrapS, i / n); let b = textureGather(0, flowT, wrapS, (i + vec2f(2.0, 0.0)) / n); let c = textureGather(0, flowT, wrapS, (i + vec2f(0.0, 2.0)) / n); let d = textureGather(0, flowT, wrapS, (i + 2.0) / n);
  return much * (Y.x * dot(X, vec4f(a.wz, b.wz)) + Y.y * dot(X, vec4f(a.xy, b.xy)) + Y.z * dot(X, vec4f(c.wz, d.wz)) + Y.w * dot(X, vec4f(c.xy, d.xy)));
}
/* For the light: slopes along x and z, added to those of the sea; by how much the variance of its ripples is less there */
fn wakeWave(p: vec2f, fp: f32) -> vec4f {
  if (!waveNear(p, 0.0)) { return vec4f(0.0); } let n = 0.5 * vec2f(textureDimensions(flowFineT)) / flowSeen.half; return textureSampleLevel(flowFineT, clampS, 0.5 * waveAt(p) / flowSeen.half + 0.5, log2(max(fp * max(n.x, n.y), 1.0)));
}
/* The most that it bends and rises within R metres of the point, for the mesh (worth, scene/split.wgsl): it never grows when the disc shrinks */
fn wakeBend(p: vec2f, R: f32) -> vec2f {
  if (R > 2.0) { return vec2f(flowSeen.bend, flowSeen.tall); } let n = i32(flowSeen.pieces); let m = (p - flowSeen.from_) * flowSeen.pieces / FLOW_SIDE; let r = R * flowSeen.pieces / FLOW_SIDE; let from_ = vec2i(floor(m - r)); let to = vec2i(floor(m + r)); var o = vec2f(0.0);
  for (var y = from_.y; y <= to.y; y++) { for (var x = from_.x; x <= to.x; x++) { o = max(o, unpack2x16float(flowBends[n * (((y % n) + n) % n) + ((x % n) + n) % n])); } } return o;
}
/* Height of the drawn water with it: for the eye, not for the bodies, or one would rock itself */
fn waterDrawnAt(P: vec2f, wd: vec2f) -> f32 {
  let h = waterHeightAt(P, wd); if (!waveNear(P, sea.hs + 1.0)) { return h; }
  return h + wakeLift(restUnder(P, wd), 0.0);
}
