/* The camera of the frame, counted on the card right after the waves: it stands on the water of this very frame. In: what the user asked for (sea.eye, sea.look …, webgpu/scene/frame.js); out: cam, which every
   other shader of the frame reads, the state of the boat and of the water around the camera, and how much there is to draw and to count (args). In JavaScript the place of the camera is known only without the waves.
   On the boat the eye stands on a mast, and the boat follows the surface under it by springs. In the water the waves carry the eye, less than the water around it; over the ground it stays by GROUND_CLEAR */
@group(0) @binding(AUTO) var<storage, read_write> made: Cam;
/* 0, 1 — the boat: xyz, slope x; slope z; 2, 3 — their speeds; 4, 5 — shift of the water here by the long and by the short waves, xyz, m; 6, 7 — its speeds */
@group(0) @binding(AUTO) var<storage, read_write> state: array<vec4f, 10>;   /* 8, 9 — the shift by the long and by the short waves as it was a quarter of their period ago, by two steps of smoothing, xy and zw, m: with it a wave runs over what sways (src/objects/corals) */
/* Numbers of the indirect calls, by fours: the frame, for an eye in the air; the same in the water; the particles. From 12 on by threes, workgroups: nodes; cells; waterline. From 21 on by fours, all 0 while no water is in the frame: its surface from above; from below; from either side */
@group(0) @binding(AUTO) var<storage, read_write> args: array<u32, 33>;
@group(0) @binding(AUTO) var<storage, read> seenAsk: array<vec4u>; @group(0) @binding(AUTO) var<storage, read_write> seenOut: array<u32>;   /* what is counted only while the water is seen (webgpu/scene/seen.js) */
const GROUND_CLEAR: f32 = 1.0;   /* m: the near plane and what stands over the drawn floor */
const LIE: f32 = 1.0;            /* over how many metres above the ground the waves take hold of the camera: who lies there holds on */

/* Rotates v as (0, 1, 0) turns into the normal n (tiltToNormal, common/engine/math.js) */
fn tilted(v: vec3f, n: vec3f) -> vec3f {
  let s = length(n.xz);
  if (s < 1e-6) { return v; }
  let k = vec3f(n.z, 0.0, -n.x) / s;
  return v * n.y + cross(k, v) * s + k * dot(k, v) * (1.0 - n.y);
}
/* A spring to c with the stiffness w and no swing: x — place, y — speed */
fn spring(s: vec2f, c: f32, w: f32) -> vec2f { let u = s.y + (w * w * (c - s.x) - 2.0 * w * s.y) * sea.dtBoat; return vec2f(s.x + u * sea.dtBoat, u); }
fn springs(k: u32, to: vec3f, w: f32) {
  let x = spring(vec2f(state[k].x, state[k + 2u].x), to.x, w); let y = spring(vec2f(state[k].y, state[k + 2u].y), to.y, w); let z = spring(vec2f(state[k].z, state[k + 2u].z), to.z, w);
  state[k] = vec4f(x.x, y.x, z.x, 0.0); state[k + 2u] = vec4f(x.y, y.y, z.y, 0.0);
}
/* The boat and the water at its place, one step. The hull does not feel waves shorter than itself */
fn stateStep() {
  let p = sea.boatAt; let u2 = tile2(p);
  let long = textureSampleLevel(disp1T, wrapS, p / sea.l1, 0.0).xyz; let short = textureSampleLevel(disp2T, wrapS, u2, 0.0).xyz; let d = long + textureSampleLevel(disp2T, wrapS, u2, LODJ).xyz;
  let g = textureSampleLevel(wavesT, wrapS, p / sea.l1, 0, 0.0).xy + textureSampleLevel(wavesT, wrapS, u2, 1, LODJ).xy;
  if (sea.boatNew > 0.5) {
    state[0] = vec4f(d, g.x); state[1] = vec4f(g.y, 0.0, 0.0, 0.0); state[2] = vec4f(0.0); state[3] = vec4f(0.0);
    state[4] = vec4f(long, 0.0); state[5] = vec4f(short, 0.0); state[6] = vec4f(0.0); state[7] = vec4f(0.0); state[8] = long.xzxz; state[9] = short.xzxz;
    return;
  }
  let x = spring(vec2f(state[0].x, state[2].x), d.x, 2.5); let y = spring(vec2f(state[0].y, state[2].y), d.y, 4.0); let z = spring(vec2f(state[0].z, state[2].z), d.z, 2.5);
  let a = spring(vec2f(state[0].w, state[2].w), g.x, 2.5); let b = spring(vec2f(state[1].x, state[3].x), g.y, 2.5);
  state[0] = vec4f(x.x, y.x, z.x, a.x); state[1].x = b.x; state[2] = vec4f(x.y, y.y, z.y, a.y); state[3].x = b.y;
  /* long at 4, its speed at 6; short at 5, its speed at 7 */
  springs(4u, long, 7.0); springs(5u, short, 7.0);
  for (var i = 0u; i < 2u; i++){
    let e = 1.0 - exp(-sea.orbW[i] * sea.dtBoat); let to = select(long, short, i > 0u).xz; let late = state[8u + i].xy + (to - state[8u + i].xy) * e;
    state[8u + i] = vec4f(late, state[8u + i].zw + (late - state[8u + i].zw) * e);
  }
}
/* Share of the motion of the surface at the depth d, across and up, for a wave with the number k: orbitShare, common/ocean/spectrum.js */
fn orbitShare(k: f32, d: f32) -> vec2f {
  let a = exp(-k * d); let b = exp(-k * max(2.0 * sea.depth - d, sea.depth));
  return vec2f((a + b) / sea.chop, a - b) / (1.0 - exp(-2.0 * k * sea.depth));
}
/* The highest ground around p, m from the mean level */
fn groundUnder(p: vec2f) -> f32 {
  var h = floorHc(p, 0.0);
  for (var i = 0; i < 16; i++) { let a = 0.785398 * f32(i); h = max(h, floorHc(p + select(0.9, 0.45, i < 8) * vec2f(cos(a), sin(a)), 0.0)); }
  return h;
}

/* The mesh of the water for this view: the law of its rows and its width (common/fan.wgsl). RAD_EDGE — margin of the angles; RAD_AWAY, RAD_LOW — how far aside and how low in shares of Hs the waves may carry the water at the edges */
const RAD_EDGE: f32 = 0.05;
const RAD_AWAY: f32 = 0.8;
const RAD_LOW: f32 = 0.5;
var<private> eT: f32; var<private> eA: f32; var<private> eK: f32;   /* edge of the even part: its tangent, its angle, 1 / slope of the tangent there */
fn rowOf(x: f32) -> f32 { return select(sign(x) * (eT + (abs(x) - eA) / eK), tan(x), abs(x) < eA); }
fn angleAt(hm: f32, ang: f32, h: f32, off: f32) -> f32 { return atan2(hm, h / tan(ang) + off); }
fn sumOf(a: f32) -> f32 { return -asinh(FAN_K * tan(0.5 * a)); }
/* Seen from the water the surface is that of a view mirrored in the mean level; with the lens in the surface the mesh covers both */
fn footprint(eye: vec3f, F: vec3f, R: vec3f, U: vec3f, surf: f32, near_: bool, under: bool) {
  let th = sea.th; let asp = sea.asp; let m = 1.0 + RAD_EDGE; let hs = sea.hs; let height = select(select(eye.y, -eye.y, under), abs(eye.y), near_); let one = select(1.0, -1.0, under);
  let h = length(F.xz); let f = select(normalize(U.xz), F.xz / max(h, 1e-6), h >= 1e-3);
  let pitch = asin(clamp(select(-F.y * one, abs(F.y), near_), -1.0, 1.0)); let hm = max(height, 0.7 * hs + 0.9);
  eA = min(atan(th * m), 1.2); eT = tan(eA); eK = 1.0 / (1.0 + eT * eT);
  var hi = 0.0; var lo = PI; var wide = 0.0;
  for (var i = 0; i < 18; i++) {
    let c = vec2f(f32(i % 3 - 1), f32((i % 9) / 3 - 1));
    if (i % 9 == 4 || (i > 8 && !near_)) { continue; }
    var d = F + R * (c.x * th * asp * m) + U * (c.y * th * m); d.y *= select(one, select(-1.0, 1.0, i > 8), near_); let ahead = dot(d.xz, f); let side = d.z * f.x - d.x * f.y; let ang = atan2(-d.y, ahead);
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
/* The matrix of a view: tangents of half its angles, m; the end of its depth. x and y from −1 to 1, y up; depth 0…1 */
fn viewOf(eye: vec3f, F: vec3f, R: vec3f, U: vec3f, t: vec2f, far: f32) -> mat4x4f {
  let a = far / (far - sea.nearZ); let x = R / t.x; let y = U / t.y;
  return mat4x4f(vec4f(x.x, y.x, a * F.x, F.x), vec4f(x.y, y.y, a * F.y, F.y), vec4f(x.z, y.z, a * F.z, F.z), vec4f(-dot(x, eye), -dot(y, eye), -a * (dot(F, eye) + sea.nearZ), -dot(F, eye)));
}
/* May the surface of the water be in the frame? An estimate from above: the waves stay between two levels, SEEN_HIGH of Hs over and under the mean one, and an eye between them always sees it. t — tangents of half the angles of the frame, far — how far one sees.
   How steep a ray of the frame goes up or down at most tells its corner; no ray is shorter than that of the middle, so none gets to the level sooner */
const SEEN_HIGH: f32 = 1.5;
fn waterSeen(eye: vec3f, F: vec3f, R: vec3f, U: vec3f, t: vec2f, far: f32) -> bool {
  let gap = abs(eye.y) - SEEN_HIGH * sea.hs - 0.5;
  if (gap <= 0.0) { return true; }
  let to = -sign(eye.y) * F.y + t.x * abs(R.y) + t.y * abs(U.y);
  return to > 0.0 && gap < to * far;
}
@compute @workgroup_size(1) fn main() {
  stateStep();
  var eye = sea.eye; var F = sea.look; var up = vec3f(0.0, 1.0, 0.0); var sway = vec3f(0.0); var pull = 0.0;
  let floored = sea.bottom > 0.5;
  if (sea.onBoat > 0.5) {
    let n = normalize(vec3f(-state[0].w, 1.0, -state[1].x));
    eye = vec3f(sea.boatAt.x, 0.0, sea.boatAt.y) + state[0].xyz + n * sea.mast; F = normalize(tilted(sea.look, n)); up = n;
  } else {
    pull = smoothstep(-0.4, 1.6, -eye.y);
    if (pull > 0.0) {   /* the depth is counted from the water, which goes with the waves too; the long ones reach deeper */
      let d = max(-eye.y, 0.0); let a = orbitShare(sea.orbK.x, d); let b = orbitShare(sea.orbK.y, d); let w = a.xyx * state[4].xyz + b.xyx * state[5].xyz;
      var hold = 1.0; if (floored) { hold = smoothstep(0.0, LIE, eye.y - groundUnder(eye.xz) - GROUND_CLEAR); }
      eye += w * (0.6 + 0.4 * exp(-0.25 / max(sea.hs, 0.1) * d)) * pull * hold; sway = w * pull;
    }
  }
  var ground = -1e4;
  if (floored) { ground = groundUnder(eye.xz); eye.y = max(eye.y, ground + GROUND_CLEAR); }
  let R = normalize(cross(F, up)); let U = cross(R, F); let t = vec2f(sea.th * sea.asp, sea.th);
  let surf = waterHeightAt(eye.xz, sea.windD); let under = eye.y < surf; let depth = max(surf - eye.y, 0.0);
  /* the near plane may touch the water: then each pixel is asked on which side its ray starts */
  let near = abs(eye.y - surf) < sea.nearZ * (abs(F.y) + t.x * abs(R.y) + t.y * abs(U.y)) + 0.2 + 0.05 * sea.hs; let wet = under || near; let dry = !under || near;
  footprint(eye, F, R, U, surf, near, under);
  made.eye = eye; made.fwd = F; made.right = R * t.x; made.up = U * t.y; made.above = max(eye.y - surf, 0.0); made.isUnder = select(0.0, 1.0, under); made.nearSurf = select(0.0, 1.0, near); made.depth = depth; made.shift = shiftAt(eye.xz);
  made.nearZ = sea.nearZ; made.farZ = select(sea.farZ, sea.range, under && !near);   /* in the water nothing is drawn beyond the range of sight */
  var vp = viewOf(eye, F, R, U, t, made.farZ);
  for (var i = 0; i < 4; i++) { vp[i].y = -vp[i].y; }   /* the rows of the frame are stored from the lowest one */
  made.vp = vp;
  made.ground = ground; made.floorHere = sea.floorDepth + sea.floorDrop; if (sea.floorMapH.w > 0.5) { made.floorHere = max(-ground, made.floorHere); }   /* over a map: as deep as the ground lies here, but never less than the sea is deep */
  /* The picture of the floor for the water: a wider view, for a ray bent at the edge of the frame leaves it (numpy: 1.1 times wider at 60 m above the water, 2.1 at 0.7 m), and all bent as by flat water */
  let k = 1.0 + 1.3 / (1.0 + 0.25 * abs(eye.y));
  made.vPa = viewOf(eye, F, R, U, t * k, sea.farZ); made.bendH = eye.y - select(min(0.0, eye.y - 0.5), max(0.0, eye.y + 0.5), under);
  /* and the mirrored camera of the reflections, its frame turned over */
  made.eyeB = vec3f(eye.x, -eye.y, eye.z); made.vPb = viewOf(made.eyeB, F * vec3f(1.0, -1.0, 1.0), R * vec3f(-1.0, 1.0, -1.0), U * vec3f(1.0, -1.0, 1.0), t * k, sea.farZ); made.objP = vec3f(sea.picN, 2.0 * k * t.y / sea.picN.y);
  /* What the water around the camera needs: the window of the map of the sun, laid by whole texels; places of the particles in their cubes; the waves that move them */
  made.sway = sway;
  let cell = 2.0 * sea.sunR / 256.0; made.sunWin = vec4f(round((eye.xz - depth * sea.sunTr.xz / max(-sea.sunTr.y, 0.1)) / cell) * cell, sea.sunR, 1.0 / 256.0);
  let cellL = 2.0 * min(sea.sunR, sea.range) / 256.0; made.lampWin = vec4f(round(eye.xz / cellL) * cellL, min(sea.sunR, sea.range), 1.0 / 256.0);
  let gone = vec3f(sea.plkSlow.x, 0.0, sea.plkSlow.y) + sway - eye; made.snowO = fract(gone / 6.0); made.bioO = fract(gone / 26.0);
  made.orb1 = vec4f(pull / (1.0 - exp(-2.0 * sea.orbK.x * sea.depth)) * state[4].xyz / vec3f(sea.chop, 1.0, sea.chop), sea.orbK.x);
  made.orb2 = vec4f(pull / (1.0 - exp(-2.0 * sea.orbK.y * sea.depth)) * state[5].xyz / vec3f(sea.chop, 1.0, sea.chop), sea.orbK.y);
  for (var i = 0u; i < 2u; i++){
    let g = 1.0 / (sea.chop * (1.0 - exp(-2.0 * sea.orbK[i] * sea.depth))); let v = vec4f(g * select(state[4], state[5], i > 0u).xz, 2.0 * g * state[8u + i].zw);
    if (i > 0u) { made.swell2 = v; } else { made.swell1 = v; }
  }
  let one = select(0u, 1u, waterSeen(eye, F, R, U, t, select(1.1 * sea.fanR, made.farZ, under && !near)));
  for (var i = 0u; i < arrayLength(&seenAsk); i++) { let s = seenAsk[i].xyz * one; seenOut[3u * i] = s.x; seenOut[3u * i + 1u] = s.y; seenOut[3u * i + 2u] = s.z; }
  let g = vec2u(made.grid); let air = select(0u, 3u, dry); let water = select(0u, 3u, wet);
  args = array<u32, 33>(air, 1u, 0u, 0u, water, 1u, 0u, 0u, 2u * water, sea.specks, 0u, 0u, one * (g.x + 8u) / 8u, (g.y + 8u) / 8u, 1u, one * (g.x + 7u) / 8u, (g.y + 7u) / 8u, 1u, select(0u, u32(sea.lineN.x + 7.0) / 8u, near), u32(sea.lineN.y + 7.0) / 8u, 1u,
    one * air, 1u, 0u, 0u, one * water, 1u, 0u, 0u, 3u * one, 1u, 0u, 0u);
}
