/* What the water does to the outlines of all that is seen in it from the water (webgl/scene/soften.js). Particles scatter the light mostly forward: it is not lost and comes to the eye, but a little from aside (waterCt, imageKeep). The haze of the
   passes takes only the contrast from a far thing; here a share of its light leaves its place on the screen and is spread around. cam.fwd, cam.right, cam.up — the ray of a place on the screen */

/* The silt of the water at x: it hangs where the waves reach the ground, over the shoals (gSilt, common/lighting.wgsl) */
fn softSilt(x: vec2f) -> f32 { return siltPlace(sea.floorDepth + sea.floorDrop + max(2.0 - floorGround(x + sea.org, 1.0).x, 0.0)); }
fn softRay(q: vec2f) -> vec3f { return cam.fwd + cam.right * q.x + cam.up * q.y; }
/* The shafts and the clouds of plankton along the ray of the place q, −1…1 */
fn softMurk(q: vec2f) -> vec4f { if (sea.shaftOn > 0.5) { return textureSampleLevel(shaftT, clampS, q * 0.5 + 0.5, 0.0); } return vec4f(1.0); }
/* The way to what is seen at the place q of the depth z, m, 0 — the ray starts in the air. top — 1 on the surface of the sea seen from below, which has a blur of its own (imageKeep), 0 a little under it and far away, where it passes into the body */
fn softWay(q: vec2f, z: f32, top: ptr<function, f32>) -> f32 {
  let r = softRay(q); let l = length(r); (*top) = 0.0;
  if (!rayStartsUnder(r / l)) { return 0.0; }
  gSilt = 0.0; gPlk = 1.0; let far = 1.0 / waterCt(0.5).g; if (z >= 1.0) { return 4.0 * far; }
  let way = depthWay(z) * l; (*top) = smoothstep(sea.softTop - 0.5, sea.softTop, cam.eye.y + r.y / l * way) * (1.0 - smoothstep(far, 2.5 * far, way));
  return way;
}
/* The water itself in the direction of the place q, as if nothing stood there and there were no ground (underIn): it is even, so no blur changes it, and light scattered many times is in it already. Only what differs from it is spread. m — softMurk */
fn softBody(q: vec2f, m: vec4f) -> vec3f {
  let r = softRay(q); let l = length(r); let open = select(1e4, min(cam.depth * l / max(r.y, 1e-4 * l), 1e4), r.y > 0.0);   /* the way to the surface */
  gSilt = 0.0; gShaft = m.r; gPlk = murkTo(m.gba, open);
  return underIn(r / l, cam.depth, open);
}
/* The mean scattering of the water on the way to the place q, 1/m */
fn softB(q: vec2f, way: f32, m: vec4f) -> f32 {
  gPlk = m.a; gSilt = 0.0;   /* how much the water blurs goes by the clouds of the whole ray: by the water before a thing alone the far things stood sharp in the gaps between the clouds */
  if (sea.bottom > 0.5 && sea.siltOn > 0.5){ let r = softRay(q); let x = r.xz / length(r) * way; gSilt = 0.5 * softSilt(cam.eye.xz + 0.5 * x) + 0.25 * softSilt(cam.eye.xz + x); }   /* at the camera it is 0 */
  return max(waterBp(0.5).g, 0.0);
}
/* The share of the light that was scattered on so many metres.
   Of the light scattered b·way times on the mean, exp(−b·way) has never been scattered (Wells 1973; Hou et al. 2008). What turns too far to come to the eye, 1 − WATER_GP of it, waterCt has already taken */
fn softShare(b: f32, way: f32) -> f32 { return 1.0 - exp(-WATER_GP * b * way); }
