/* What the water does to the outlines of all that is seen in it from the water (webgl/scene/soften.js). Particles scatter the light mostly forward: it is not lost and comes to the eye, but a little from aside (waterCt, imageKeep). The haze of the
   passes takes only the contrast from a far thing; here a share of its light leaves its place on the screen and is spread around. cam.fwd, cam.right, cam.up — the ray of a place on the screen */

/* The mean silt on the way from the camera to x: it hangs where the waves reach the ground, over the shoals (gSilt, common/lighting.wgsl) */
fn softSilt(x: vec2f) -> f32 { return siltPlace(sea.floorDepth + sea.floorDrop + max(2.0 - floorGround(x + sea.org, 1.0).x, 0.0)); }
/* The share of the light that was scattered on the way to the place q, −1…1, of the depth z. body — the water itself in this direction, as if nothing stood there and there were no ground (underIn): it is even, so no blur changes it, and light scattered many times is in it already.
   Only what differs from it is spread. top — 1 on the surface of the sea seen from below, which has a blur of its own (imageKeep), 0 a little under it and far away, where it passes into the body */
fn softShare(q: vec2f, z: f32, top: ptr<function, f32>, body: ptr<function, vec3f>) -> f32 {
  let r = cam.fwd + cam.right * q.x + cam.up * q.y;
  let l = length(r);
  (*top) = 0.0; (*body) = vec3f(0.0); gSilt = 0.0;
  if (!rayStartsUnder(r / l)) { return 0.0; }
  let far = 1.0 / waterCt(0.5).g; var way = 4.0 * far; let open = select(1e4, min(cam.depth * l / max(r.y, 1e-4 * l), 1e4), r.y > 0.0);   /* open — the way to the surface */
  if (z < 1.0){ way = depthWay(z) * l; (*top) = smoothstep(sea.softTop - 0.5, sea.softTop, cam.eye.y + r.y / l * way) * (1.0 - smoothstep(far, 2.5 * far, way)); }
  /* the shafts along this ray and the clouds of plankton, for the water itself to the end of the ray */
  var s = vec4f(1.0); if (sea.shaftOn > 0.5) { s = textureSampleLevel(shaftT, clampS, q * 0.5 + 0.5, 0.0); }
  gShaft = s.r; gPlk = murkTo(s.gba, open);
  (*body) = underIn(r / l, cam.depth, open);
  gPlk = s.a;   /* how much the water blurs goes by the clouds of the whole ray: by the water before a thing alone the far things stood sharp in the gaps between the clouds */
  if (sea.bottom > 0.5 && sea.floorMapH.w > 0.5 && sea.siltK.y > 0.0){ let x = r.xz / l * way; gSilt = 0.5 * softSilt(cam.eye.xz + 0.5 * x) + 0.25 * softSilt(cam.eye.xz + x); }   /* at the camera it is 0 */
  /* Of the light scattered b·way times on the mean, exp(−b·way) has never been scattered (Wells 1973; Hou et al. 2008). What turns too far to come to the eye, 1 − WATER_GP of it, waterCt has already taken */
  return 1.0 - exp(-WATER_GP * max(waterBp(0.5).g, 0.0) * way);
}
