/* A particle: a soft spot lit by the light of its depth, brighter against the sun (particles scatter forward) and in the shafts of light. A particle and a flash have no size: every scattering takes the light
   out of such a point, the forward one too */
in vec3 vRel;
in vec3 vK;
uniform vec3 uBioC;
/* 1 — with the light of the lamps of a host, counted at the vertex (snow.vert) */
#define SNOW_LAMPS 0
#if SNOW_LAMPS
flat in vec3 vLamp;
#endif
out vec4 frag;
void main(){
  vec2 q = 2.0 * gl_PointCoord - 1.0;
  float a = 1.0 - smoothstep(0.35, 1.0, dot(q, q));
  float dist = length(vRel);
  vec3 d = vRel / max(dist, 1e-3);
  if (a <= 0.0 || !rayStartsUnder(d)) discard;
  underInit(dist);
  float z = max(uCamDepth - vRel.y, 0.0), f = 0.5 + 0.5 * max(-dot(d, uSunTr), 0.0);
  vec3 L = uEdUp * exp(-uKdT * z) * 0.31831 * 0.7 * vK.z * (0.6 + 2.2 * f * f * f * f * gShaft * uBeam);
#if SNOW_LAMPS
  L += vLamp * 0.31831 * 0.7 * vK.z;
#endif
  vec3 thr = exp(-(waterCt(0.5) + WATER_GP * waterBp(0.5)) * dist);   /* what the water leaves of a point: a + b_w + b_p. It dims a flash and takes its colour towards its own */
  float al = a * thr.g * vK.x, fl = a * vK.y;
  /* premultiplied: the flash only adds light */
  frag = toneLay(vec4(toneCurve(underFog(L, d, dist)) * al + toneCurve(uBioC * 2.5 * fl * thr), al));
}
