/* What the water does to the outlines of all that is seen in it from the water (webgl/scene/soften.js). Particles scatter the light mostly forward: it is not lost and comes to the eye, but a little from aside (waterCt, imageKeep). The haze of the
   passes takes only the contrast from a far thing; here a share of its light leaves its place on the screen and is spread around. uF, uR, uU — the ray of a place on the screen, uObjQ — two numbers of the projection */
uniform vec3 uF, uR, uU, uCam;
uniform vec2 uObjQ;
uniform float uSoftTop;        /* the lowest troughs, m */
uniform float uSiltOn;         /* 1 — the waves raise silt somewhere over the map of the floor (webgl/scene/render.js) */
/* The silt of the water at x: it hangs where the waves reach the ground, over the shoals (gSilt, common/lighting.glsl) */
float softSilt(vec2 x){ return siltPlace(uFloorDepth + uFloorDrop + max(2.0 - floorGround(x + uOrg, 1.0).x, 0.0)); }
vec3 softRay(vec2 q){ return uF + uR * q.x + uU * q.y; }
/* The shafts and the clouds of plankton along the ray of the place q, −1…1 */
vec4 softMurk(vec2 q){ return uShaftOn > 0.5 ? textureLod(uShaft, q * 0.5 + 0.5, 0.0) : vec4(1.0); }
/* The way to what is seen at the place q of the depth z, m, 0 — the ray starts in the air. top — 1 on the surface of the sea seen from below, which has a blur of its own (imageKeep), 0 a little under it and far away, where it passes into the body */
float softWay(vec2 q, float z, out float top){
  vec3 r = softRay(q);
  float l = length(r);
  top = 0.0;
  if (!rayStartsUnder(r / l)) return 0.0;
  gSilt = 0.0; gPlk = 1.0;
  float far = 1.0 / waterCt(0.5).g;
  if (z >= 1.0) return 4.0 * far;
  float way = uObjQ.y / (2.0 * z - 1.0 + uObjQ.x) * l;
  top = smoothstep(uSoftTop - 0.5, uSoftTop, uCam.y + r.y / l * way) * (1.0 - smoothstep(far, 2.5 * far, way));
  return way;
}
/* The water itself in the direction of the place q, as if nothing stood there and there were no ground (underIn): it is even, so no blur changes it, and light scattered many times is in it already. Only what differs from it is spread. m — softMurk */
vec3 softBody(vec2 q, vec4 m){
  vec3 r = softRay(q);
  float l = length(r), open = r.y > 0.0 ? min(uCamDepth * l / max(r.y, 1e-4 * l), 1e4) : 1e4;   /* the way to the surface */
  gSilt = 0.0; gShaft = m.r; gPlk = murkTo(m.gba, open);
  return underIn(r / l, uCamDepth, open);
}
/* The mean scattering of the water on the way to the place q, 1/m */
float softB(vec2 q, float way, vec4 m){
  gPlk = m.a; gSilt = 0.0;   /* how much the water blurs goes by the clouds of the whole ray: by the water before a thing alone the far things stood sharp in the gaps between the clouds */
  if (uBottom > 0.5 && uSiltOn > 0.5){ vec3 r = softRay(q); vec2 x = r.xz / length(r) * way; gSilt = 0.5 * softSilt(uCam.xz + 0.5 * x) + 0.25 * softSilt(uCam.xz + x); }   /* at the camera it is 0 */
  return max(waterBp(0.5).g, 0.0);
}
/* The share of the light that was scattered on so many metres.
   Of the light scattered b·way times on the mean, exp(−b·way) has never been scattered (Wells 1973; Hou et al. 2008). What turns too far to come to the eye, 1 − WATER_GP of it, waterCt has already taken */
float softShare(float b, float way){ return 1.0 - exp(-WATER_GP * b * way); }
