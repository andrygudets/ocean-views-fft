/* Light in the water seen by a camera under water. A view ray from depth z along d gathers, over the path t:
   - the diffuse light of the body by the reflectance r_rs and the irradiance of its depth: along the ray the irradiance itself changes with depth, so the light
     adds up with c − Kd·d.y — looking down the water darkens sooner, looking up it stays bright;
   - the direct beam of the sun scattered forward by particles: a bright glow around the sun, and in it the shafts of light (uShaft). */
uniform highp sampler2D uShaft;     /* scene/undershaft.frag, a third of the width and height of the frame: R — beam light along the ray to its mean, GBA — plankton along the ray to its mean, up to the three distances MURK */
uniform float uShaftOn;
uniform vec2 uShaftK;         /* 1 / size of the frame */
uniform vec3 uSunTr;          /* the refracted beam of the light, down */
uniform float uBeam;          /* share of the light that enters the water as a direct beam (common/scene/env.js) */
uniform float uShaftP;        /* above 0 — uShaft is the third panel of the pictures of the objects (scene/objpack.frag), and this is the share of a panel in their width */
float gShaft = 1.0;
/* How dense the plankton is on the mean between the eye and a thing t metres away, to the mean of the sea. m — its values for the three distances MURK, m (scene/undershaft.frag) */
const float MURK[3] = float[3](6.0, 18.0, 45.0);
float murkTo(vec3 m, float t){ return t < MURK[1] ? mix(m.x, m.y, clamp((t - MURK[0]) / (MURK[1] - MURK[0]), 0.0, 1.0)) : mix(m.y, m.z, min((t - MURK[1]) / (MURK[2] - MURK[1]), 1.0)); }
/* values of this pixel; called once where the ray starts under water; t — metres to what stands in it */
void underInit(float t){
  if (uShaftOn < 0.5) return;
  vec2 uv = gl_FragCoord.xy * uShaftK;
  if (uShaftP > 0.0) uv.x = (uv.x + 2.0) * uShaftP;
  vec4 q = textureLod(uShaft, uv, 0.0);
  gShaft = q.r; gPlk = murkTo(q.gba, t);
}
/* ∫ exp(−k·s) ds from 0 to t; k may be below zero */
vec3 pathInt(vec3 k, float t){
  vec3 x = k * t;
  x = mix(x, vec3(1e-3), lessThan(abs(x), vec3(1e-3)));
  return t * (1.0 - exp(-x)) / x;
}
/* Even the clearest sea has some particles: b_p 0.02 1/m is chlorophyll 0.02 mg/m³ by the formula of Loisel and Morel. Type I of the tables has none */
vec3 beamB(){ return max(waterBp(0.5), vec3(0.02)); }
/* Henyey — Greenstein with the mean cosine of the particles, 1/sr: how much light of the beam s goes back along the view ray d; tau — b times the way of the light: each further scattering widens the glow */
float beamPhase(vec3 d, vec3 s, float tau){
  float g = max(WATER_GP * exp(-0.08 * tau), 0.6);
  return (1.0 - g * g) / (12.566 * pow(1.0 + g * g + 2.0 * g * dot(d, s), 1.5));
}
vec3 sunIn(vec3 d, float z, float t){
  if (uSun.y <= 0.0 || uScatK <= 0.0) return vec3(0.0);
  float mu = -uSunTr.y;
  vec3 c = waterCt(0.5), b = beamB();
  vec3 E = uSunE * uSun.y * (uBeam / mu) * (1.0 - uSurfLoss) * uScatK * exp(-c * z / mu);
  vec3 amt = 1.0 - exp(-b * pathInt(c * (1.0 - d.y / mu), t));
  return E * amt * beamPhase(d, uSunTr, b.g * (min(t, 1.0 / c.g) + z / mu)) * gShaft;
}
vec3 underIn(vec3 d, float z, float t){
  vec3 c = waterCt(0.5), k = c - uKdT * d.y;
  /* Source of the scattered light per metre of the path: straight down the whole ray must give r_rs·E, that is r_rs·(c + Kd)·E. Toward the horizon and above it
     the ray stays longer in lit water, and the light grows by itself, up to twice in clear water (Monte Carlo for type I, blue and green, depths of
     5, 20 and 60 m, view up to 40° above the horizon: 5–23 %). hp — what particles add to that: the factor h of waterRad less that growth */
  float v = min(d.y, 0.0);
  vec3 r = waterRrs(0.5), eta = 0.5 * uWaterBw / waterBb(0.5);
  vec3 hp = max((1.0 + (1.0 + v) * (0.45 * eta + 3.0 * (1.0 - eta) / (1.0 + 60.0 * r))) * (c - uKdT * v) / (c + uKdT), vec3(1.0));
  vec3 L = r * (c + uKdT) * hp * uEdUp * exp(-uKdT * z) * pathInt(k, t);
  /* the body scatters the direct beam too: the shafts show in it by the share of the sun in the light that entered the water */
  float sun = clamp(uBeam * uSunE.g * uSun.y * (1.0 - uSurfLoss) * uScatK / max(uEdUp.g, 1e-6), 0.0, 1.0) * exp(-beamB().g * z);
  return L * mix(1.0, gShaft, 0.7 * sun) + sunIn(d, z, t);
}
/* The whole ray d from depth z: to the surface, to the floor or to where nothing is seen */
vec3 underBody(vec3 d, float z){
  float D = uFloorHere, t = 1e4;
  if (d.y > 0.0) t = min(z / max(d.y, 1e-4), t);
  else if (uBottom > 0.5) t = min(max(D - z, 0.0) / max(-d.y, 1e-3), t);
  vec3 L = underIn(d, z, t);
  if (uBottom > 0.5 && d.y < 0.0) L += floorAlbMean() * uEdUp * exp(-uKdT * D - waterCt(0.5) * t) * 0.31831;
  return L;
}
/* A point at distance dist seen through the water: the image is attenuated, the light of the body is added */
vec3 underFog(vec3 col, vec3 d, float dist){ return col * exp(-waterCt(0.5) * dist) + underIn(d, uCamDepth, dist); }
