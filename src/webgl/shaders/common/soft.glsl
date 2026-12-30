/* What the water does to the outlines of all that is seen in it from the water (webgl/scene/soften.js). Particles scatter the light mostly forward: it is not lost and comes to the eye, but a little from aside (waterCt, imageKeep). The haze of the
   passes takes only the contrast from a far thing; here a share of its light leaves its place on the screen and is spread around. uF, uR, uU — the ray of a place on the screen, uObjQ — two numbers of the projection */
uniform vec3 uF, uR, uU, uCam;
uniform vec2 uObjQ;
uniform float uSoftTop;        /* the lowest troughs, m */
/* The mean silt on the way from the camera to x: it hangs where the waves reach the ground, over the shoals (gSilt, common/lighting.glsl) */
float softSilt(vec2 x){ return siltPlace(uFloorDepth + uFloorDrop + max(2.0 - floorGround(x + uOrg, 1.0).x, 0.0)); }
/* The share of the light that was scattered on the way to the place q, −1…1, of the depth z. body — the water itself in this direction, as if nothing stood there and there were no ground (underIn): it is even, so no blur changes it, and light scattered many times is in it already.
   Only what differs from it is spread. top — 1 on the surface of the sea seen from below, which has a blur of its own (imageKeep), 0 a little under it and far away, where it passes into the body */
float softShare(vec2 q, float z, out float top, out vec3 body){
  vec3 r = uF + uR * q.x + uU * q.y;
  float l = length(r);
  top = 0.0; body = vec3(0.0); gSilt = 0.0;
  if (!rayStartsUnder(r / l)) return 0.0;
  vec4 s = uShaftOn > 0.5 ? textureLod(uShaft, q * 0.5 + 0.5, 0.0) : vec4(1.0);   /* the shafts and the clouds of plankton along this ray: for the water itself to the end of the ray */
  float open = r.y > 0.0 ? min(uCamDepth * l / max(r.y, 1e-4 * l), 1e4) : 1e4;   /* the way to the surface */
  gShaft = s.r; gPlk = murkTo(s.gba, open);
  float far = 1.0 / waterCt(0.5).g, way = 4.0 * far;
  if (z < 1.0){ way = uObjQ.y / (2.0 * z - 1.0 + uObjQ.x) * l; top = smoothstep(uSoftTop - 0.5, uSoftTop, uCam.y + r.y / l * way) * (1.0 - smoothstep(far, 2.5 * far, way)); }
  body = underIn(r / l, uCamDepth, open);
  gPlk = s.a;   /* how much the water blurs goes by the clouds of the whole ray: by the water before a thing alone the far things stood sharp in the gaps between the clouds */
  if (uBottom > 0.5 && uFloorMapH.w > 0.5 && uSiltK.y > 0.0){ vec2 x = r.xz / l * way; gSilt = 0.5 * softSilt(uCam.xz + 0.5 * x) + 0.25 * softSilt(uCam.xz + x); }   /* at the camera it is 0 */
  /* Of the light scattered b·way times on the mean, exp(−b·way) has never been scattered (Wells 1973; Hou et al. 2008). What turns too far to come to the eye, 1 − WATER_GP of it, waterCt has already taken */
  return 1.0 - exp(-WATER_GP * max(waterBp(0.5).g, 0.0) * way);
}
