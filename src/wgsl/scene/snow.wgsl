/* A particle: a soft spot lit by the light of its depth, brighter against the sun (particles scatter forward) and in the shafts of light. A particle and a flash have no size: every scattering takes the light
   out of such a point, the forward one too */
var<private> vRel: vec3f;
var<private> vK: vec3f; var<private> vLamp: vec3f;
var<private> frag: vec4f;
fn paint(q: vec2f) {
  let a = 1.0 - smoothstep(0.35, 1.0, dot(q, q));
  let dist = length(vRel);
  let d = vRel / max(dist, 1e-3);
  if (a <= 0.0 || !rayStartsUnder(d)) { discard; }
  underInit(dist);
  let z = max(cam.depth - vRel.y, 0.0); let f = 0.5 + 0.5 * max(-dot(d, sea.sunTr), 0.0);
  let L = sea.edUp * exp(-sea.kdT * z) * 0.31831 * 0.7 * vK.z * (0.6 + 2.2 * f * f * f * f * gShaft * sea.beam) + vLamp * 0.31831 * 0.7 * vK.z;
  let thr = exp(-(waterCt(0.5) + WATER_GP * waterBp(0.5)) * dist);   /* what the water leaves of a point: a + b_w + b_p. It dims a flash and takes its colour towards its own */
  let al = a * thr.g * vK.x; let fl = a * vK.y;
  /* premultiplied: the flash only adds light */
  frag = toneLay(vec4f(toneCurve(underFog(L, d, dist)) * al + toneCurve(sea.flashC * 2.5 * fl * thr), al));
}
@fragment fn fs(@builtin(position) at: vec4f, @location(0) way: vec2f, @location(1) rel: vec3f, @location(2) k: vec3f, @location(3) lamp: vec3f) -> @location(0) vec4f { pixel = at; vRel = rel; vK = k; vLamp = lamp; paint(way); return frag; }
