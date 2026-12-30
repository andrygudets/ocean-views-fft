/* The camera of the frame, counted on the card right after the waves: it stands on the water of this very frame, and nothing is read back. In: what the user asked for (sea.eye, sea.look …, js/webgpu/scene/camera.js); out: cam, which every
   other shader of the frame reads, the state of the boat, and how much there is to draw and to count (args). In JavaScript the place of the camera is known only without the waves.
   Off the boat the eye goes where it is asked to, but never nearer than EYE_AIR over the water: a wave that comes lifts it. On the boat it stands on a mast, and the boat follows the surface under it by springs */
@group(0) @binding(AUTO) var<storage, read_write> made: Cam;
@group(0) @binding(AUTO) var<storage, read_write> boat: array<vec4f, 4>;   /* place and slope: xyz, slope x; slope z; then their speeds in the same order */
@group(0) @binding(AUTO) var<storage, read_write> args: array<u32, 10>;    /* vertices of the mesh of the water and three numbers more of an indirect call; workgroups of the nodes; of the cells */
const EYE_AIR: f32 = 0.5;

/* Rotates v as (0, 1, 0) turns into the normal n (tiltToNormal, js/engine/math.js) */
fn tilted(v: vec3f, n: vec3f) -> vec3f {
  let s = length(n.xz);
  if (s < 1e-6) { return v; }
  let k = vec3f(n.z, 0.0, -n.x) / s;
  return v * n.y + cross(k, v) * s + k * dot(k, v) * (1.0 - n.y);
}
/* A spring to c with the stiffness w and no swing: x — place, y — speed */
fn spring(s: vec2f, c: f32, w: f32) -> vec2f { let u = s.y + (w * w * (c - s.x) - 2.0 * w * s.y) * sea.dtBoat; return vec2f(s.x + u * sea.dtBoat, u); }
fn boatStep() {
  let p = sea.boatAt; let u2 = tile2(p);
  let d = textureSampleLevel(disp1T, wrapS, p / sea.l1, 0.0).xyz + textureSampleLevel(disp2T, wrapS, u2, LODJ).xyz;
  let g = textureSampleLevel(wavesT, wrapS, p / sea.l1, 0, 0.0).xy + textureSampleLevel(wavesT, wrapS, u2, 1, LODJ).xy;
  if (sea.boatNew > 0.5) { boat[0] = vec4f(d, g.x); boat[1] = vec4f(g.y, 0.0, 0.0, 0.0); boat[2] = vec4f(0.0); boat[3] = vec4f(0.0); return; }
  let x = spring(vec2f(boat[0].x, boat[2].x), d.x, 2.5); let y = spring(vec2f(boat[0].y, boat[2].y), d.y, 4.0); let z = spring(vec2f(boat[0].z, boat[2].z), d.z, 2.5);
  let a = spring(vec2f(boat[0].w, boat[2].w), g.x, 2.5); let b = spring(vec2f(boat[1].x, boat[3].x), g.y, 2.5);
  boat[0] = vec4f(x.x, y.x, z.x, a.x); boat[1].x = b.x; boat[2] = vec4f(x.y, y.y, z.y, a.y); boat[3].x = b.y;
}

/* The mesh of the water for this view: the law of its rows and its width (common/fan.wgsl). RAD_EDGE — margin of the angles; RAD_AWAY, RAD_LOW — how far aside and how low in shares of Hs the waves may carry the water at the edges */
const RAD_EDGE: f32 = 0.05;
const RAD_AWAY: f32 = 0.8;
const RAD_LOW: f32 = 0.5;
var<private> eT: f32; var<private> eA: f32; var<private> eK: f32;   /* edge of the even part: its tangent, its angle, 1 / slope of the tangent there */
fn rowOf(x: f32) -> f32 { return select(sign(x) * (eT + (abs(x) - eA) / eK), tan(x), abs(x) < eA); }
fn angleAt(hm: f32, ang: f32, h: f32, off: f32) -> f32 { return atan2(hm, h / tan(ang) + off); }
fn sumOf(a: f32) -> f32 { return -asinh(FAN_K * tan(0.5 * a)); }
fn footprint(eye: vec3f, F: vec3f, R: vec3f, U: vec3f, surf: f32) {
  let th = sea.th; let asp = sea.asp; let m = 1.0 + RAD_EDGE; let hs = sea.hs; let height = eye.y;
  let h = length(F.xz); let f = select(normalize(U.xz), F.xz / max(h, 1e-6), h >= 1e-3);
  let pitch = asin(clamp(-F.y, -1.0, 1.0)); let hm = max(height, 0.7 * hs + 0.9);
  eA = min(atan(th * m), 1.2); eT = tan(eA); eK = 1.0 / (1.0 + eT * eT);
  var hi = 0.0; var lo = PI; var wide = 0.0;
  for (var i = 0; i < 9; i++) {
    let c = vec2f(f32(i % 3 - 1), f32(i / 3 - 1));
    if (i == 4) { continue; }
    let d = F + R * (c.x * th * asp * m) + U * (c.y * th * m); let ahead = dot(d.xz, f); let side = d.z * f.x - d.x * f.y; let ang = atan2(-d.y, ahead);
    hi = max(hi, ang); lo = min(lo, ang); wide = max(wide, abs(side) / length(vec2f(d.y, ahead)) / max(cos(ang - pitch), cos(eA)));
  }
  let low0 = atan(hm / sea.fanR); let top = PI - 0.02; let over = max(abs(eye.y - surf), 0.02 * hm); let feet = min(over, max(height - 0.6 * hs, 0.02 * hm));
  hi = min(hi, top);
  let far = rowOf(select(max(angleAt(hm, lo, max(hm, over) + RAD_LOW * hs, RAD_AWAY * hs), low0), low0, lo <= low0) - pitch);
  /* The near edge stands for a camera that looks down a little (STEADY) even when it does not: tilted, it would move the rows */
  const STEADY = 0.25;
  let near0 = min(hi + max(STEADY - pitch, 0.0), top); let nearA = min(angleAt(hm, near0, feet, -RAD_AWAY * hs), 3.1); let nearT = rowOf(nearA - pitch);
  let along = 1.0 - smoothstep(0.3, 0.8, pitch); let s0 = sumOf(min(angleAt(hm, min(hi + STEADY - pitch, top), feet, -RAD_AWAY * hs), 3.1));
  let square = (rowOf(max(min(angleAt(hm, hi, feet, 0.0), top), lo + 0.02) - pitch) - rowOf(max(lo, low0) - pitch)) * asp / sea.across;
  let near = far + sea.lines * max(max((nearT - far) / sea.lines, square * (1.0 - along)), 1e-4);
  /* Columns more on both sides, of the same step, for the water that the waves bring into the frame */
  let low = over + RAD_LOW * hs; let away = RAD_AWAY * hs; let slant = length(vec2f(low, over / tan(hi))); let half_ = max(wide * slant, 1e-3);
  let more = min(8.0 * ceil(max(0.5 * sea.across * away / half_, 0.0) / 8.0), floor(0.5 * (sea.most - sea.across))); let cols = sea.across + 2.0 * more;
  let need = (half_ + away) / (half_ * cols / sea.across);
  made.eyeXZ = eye.xz; made.fanH = eye.y; made.fanF = f; made.fan = vec4f(hm, pitch, near, far); made.fanG = vec4f(eT, eA, eK, wide * cols / sea.across);
  made.fanW = low * max(need, 1.0); made.fanS = vec3f(s0, sumOf(low0), sumOf(nearA) - s0); made.fanL = 6.0 * hs + 10.0;
  made.grid = vec2f(cols, sea.lines); made.nodesW = cols + 1.0;
}
/* The waves move the water under the camera aside: where the water that stands there came from, less the place of the camera */
fn shiftAt(eye: vec2f) -> vec2f {
  var c = eye;
  for (var i = 0; i < 10; i++) {
    let d = textureSampleLevel(disp1T, wrapS, c / sea.l1, 0.0).xz + textureSampleLevel(disp2T, wrapS, tile2(c), 0.0).xz + lipAtQ(c, sea.windD);
    c = mix(c, eye - d, 0.6);
  }
  return c - eye;
}
@compute @workgroup_size(1) fn main() {
  boatStep();
  var eye = sea.eye; var F = sea.look; var up = vec3f(0.0, 1.0, 0.0);
  if (sea.onBoat > 0.5) {
    let n = normalize(vec3f(-boat[0].w, 1.0, -boat[1].x));
    eye = vec3f(sea.boatAt.x, 0.0, sea.boatAt.y) + boat[0].xyz + n * sea.mast; F = normalize(tilted(sea.look, n)); up = n;
  }
  var surf = waterHeightAt(eye.xz, sea.windD);
  /* the larger of the two heights with a soft change from one to the other */
  let d = eye.y - surf - EYE_AIR; eye.y = surf + EYE_AIR + 0.5 * (d + sqrt(d * d + 0.04));
  let R = normalize(cross(F, up)); let U = cross(R, F);
  footprint(eye, F, R, U, surf);
  made.eye = eye; made.fwd = F; made.right = R * sea.th * sea.asp; made.up = U * sea.th; made.above = max(eye.y - surf, 0.0); made.isUnder = 0.0; made.nearSurf = 0.0; made.depth = 0.0; made.shift = shiftAt(eye.xz);
  /* To the frame: x, y from −1 to 1 with y down, as the rows of the frame are stored from the lowest one; depth 0…1 */
  let a = sea.farZ / (sea.farZ - sea.nearZ); let x = R / (sea.th * sea.asp); let y = -U / sea.th;
  made.vp = mat4x4f(vec4f(x.x, y.x, a * F.x, F.x), vec4f(x.y, y.y, a * F.y, F.y), vec4f(x.z, y.z, a * F.z, F.z),
                    vec4f(-dot(x, eye), -dot(y, eye), -a * (dot(F, eye) + sea.nearZ), -dot(F, eye)));
  let g = vec2u(made.grid);
  args = array<u32, 10>(6u * g.x * g.y, 1u, 0u, 0u, (g.x + 8u) / 8u, (g.y + 8u) / 8u, 1u, (g.x + 7u) / 8u, (g.y + 7u) / 8u, 1u);
}
