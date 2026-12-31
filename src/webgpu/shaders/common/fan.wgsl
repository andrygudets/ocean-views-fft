/* The mesh of the water in the frame (common/scene/radial.js): place in the mesh q, both from 0 to 1 — from the left edge of the frame to the right one, from the near edge to the far one — to a point of
   the mean level of the sea and back; there the water of the node comes after the shift by the waves (fanRest). A row is an angle th around the axis that goes across the view, 0 — the horizon ahead, π/2 — straight down, more — behind; so the rows are horizontal lines of the
   screen at any tilt of the camera, and there is no pole. How the rows stand — fanRow */

struct FanPlace { p: vec2f, across: f32, along: f32, }   /* point; sides of a cell of the whole mesh taken as one, m: divide by the number of the cells */
fn fanC(a: f32) -> f32 { return max(cos(a), cos(cam.fanG.y)); }
/* Half of the width of the row at the distance x along the view: of the frame there. Near the camera the water is cam.fanW under it, farther — as the mean level */
fn fanWide(x: f32) -> f32 {
  let h = mix(cam.fanW, cam.fan.x, x * x / (x * x + cam.fan.x * cam.fan.x));
  return cam.fanG.w * length(vec2f(h, x)) * fanC(atan2(h, x) - cam.fan.y);
}
/* The angle of the row y, below the horizon. Two laws between the same edges.
   Along the water: the step grows as the distance to the camera, and beyond about 9 heights of the camera as its square: there a row takes about two pixels of the screen — finer ones would run together.
   At the horizon itself the waves are smoothed and next to nothing moves: the last rows stand 2.5 times farther from each other, and all the others by FAN_THIN closer.
   The sum of such steps is −asinh(FAN_K·tan(θ/2)). cam.fanS — this sum at the near edge for a camera tilted by 14° (x), at the far one (y), how much farther the near edge is now (z): the more the camera looks down, the
   more rows it needs under itself, and they are taken from the near ones, the far ones hardly move.
   Looking down: even on the screen. The laws change over smoothly with the tilt, the far rows last: rows that run along the crests make them tremble */
const FAN_K: f32 = 18.0; const FAN_THIN: f32 = 0.09;
fn fanS(th: f32) -> f32 { return -asinh(FAN_K * tan(0.5 * th)); }
fn fanTh(y: f32) -> f32 {
  let t = mix(cam.fan.z, cam.fan.w, y); let e = abs(t) - cam.fanG.x; let a = select(sign(t) * (cam.fanG.y + e * cam.fanG.z), atan(t), e < 0.0);
  let r = clamp(y, 0.0, 1.0); let q = 1.0 - r; let even = smoothstep(0.3 + 0.25 * r * r, 0.8 + 0.3 * r * r, cam.fan.y);
  let r2 = r * r; let r4 = r2 * r2; let r16 = r4 * r4 * r4 * r4; let s = mix(cam.fanS.x, cam.fanS.y, y + FAN_THIN * (r16 * r2 - y)) + cam.fanS.z * q * q * q;
  return clamp(mix(2.0 * atan(sinh(-s) / FAN_K), cam.fan.y + a, even), atan2(cam.fan.x, sea.fanR), 3.12);
}
/* The angle and its change over the whole mesh */
fn fanRow(y: f32) -> vec2f {
  const E = 0.002;
  return vec2f(fanTh(y), (fanTh(min(y + E, 1.0)) - fanTh(max(y - E, 0.0))) / (min(y + E, 1.0) - max(y - E, 0.0)));
}
/* The margin around the frame is more columns and rows, laid by the same law (radFootprint). Not beyond the far radius sea.fanR */
fn fanAt(q: vec2f, r: vec2f) -> FanPlace {   /* r — fanRow(q.y) */
  let s = sin(r.x); let x = cam.fan.x * cos(r.x) / s; let w = fanWide(x);
  return FanPlace(cam.eyeXZ + x * cam.fanF + (2.0 * q.x - 1.0) * w * vec2f(-cam.fanF.y, cam.fanF.x), 2.0 * w, cam.fan.x / (s * s) * abs(r.y));
}
/* Back, the first of the two: how far across the row stands the point d, m from the camera */
fn fanAcross(d: vec2f) -> f32 { return 0.5 + 0.5 * dot(d, vec2f(-cam.fanF.y, cam.fanF.x)) / fanWide(dot(d, cam.fanF)); }
/* Back: the row is found by halves, the angle falls evenly from the near edge to the far one. scene/split.wgsl does the same by a table (rowOf): change them together */
fn fanOf(xz: vec2f) -> vec2f {
  let d = xz - cam.eyeXZ;
  let x = dot(d, cam.fanF); let th = atan2(cam.fan.x, x); var lo = 0.0; var hi = 1.0; var y: f32;
  if (th > fanTh(0.0)) { y = -0.01; } else if (th < fanTh(1.0)) { y = 1.01; } else {
    for (var i = 0; i < 7; i++){ y = 0.5 * (lo + hi); if (fanTh(y) > th) { lo = y; } else { hi = y; } }
    let a = fanTh(lo); let b = fanTh(hi);
    y = mix(lo, hi, clamp((a - th) / max(a - b, 1e-7), 0.0, 1.0));
  }
  return vec2f(fanAcross(d), y);
}
