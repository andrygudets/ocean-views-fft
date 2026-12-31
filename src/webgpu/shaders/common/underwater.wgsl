/* Light in the water seen by a camera under water. A view ray from depth z along d gathers, over the path t:
   - the diffuse light of the body by the reflectance r_rs and the irradiance of its depth: along the ray the irradiance itself changes with depth, so the light
     adds up with c − Kd·d.y — looking down the water darkens sooner, looking up it stays bright;
   - the direct beam of the sun scattered forward by particles: a bright glow around the sun, and in it the shafts of light (shaftT). */

var<private> gShaft: f32 = 1.0;
/* How dense the plankton is on the mean between the eye and a thing t metres away, to the mean of the sea. m — its values for the three distances MURK, m (scene/undershaft.wgsl) */
const MURK = array<f32, 3>(6.0, 18.0, 45.0);
fn murkTo(m: vec3f, t: f32) -> f32 { return select(mix(m.y, m.z, min((t - MURK[1]) / (MURK[2] - MURK[1]), 1.0)), mix(m.x, m.y, clamp((t - MURK[0]) / (MURK[1] - MURK[0]), 0.0, 1.0)), t < MURK[1]); }
/* values of this pixel; called once where the ray starts under water; t — metres to what stands in it */
fn underInit(t: f32) {
  if (sea.shaftOn < 0.5) { return; }
  var uv = pixelAnew() * sea.shaftK;
  if (sea.shaftP > 0.0) { uv.x = (uv.x + 2.0) * sea.shaftP; }
  let q = textureSampleLevel(shaftT, clampS, uv, 0.0); gShaft = q.r; gPlk = murkTo(q.gba, t);
}
/* ∫ exp(−k·s) ds from 0 to t; k may be below zero */
fn pathInt(k: vec3f, t: f32) -> vec3f {
  var x = k * t;
  x = select(x, vec3f(1e-3), (abs(x) < vec3f(1e-3)));
  return t * (1.0 - exp(-x)) / x;
}
/* Even the clearest sea has some particles: b_p 0.02 1/m is chlorophyll 0.02 mg/m³ by the formula of Loisel and Morel. Type I of the tables has none */
fn beamB() -> vec3f { return max(waterBp(0.5), vec3f(0.02)); }
/* Henyey — Greenstein with the mean cosine of the particles, 1/sr: how much light of the beam s goes back along the view ray d; tau — b times the way of the light: each further scattering widens the glow */
fn beamPhase(d: vec3f, s: vec3f, tau: f32) -> f32 {
  let g = max(WATER_GP * exp(-0.08 * tau), 0.6);
  return (1.0 - g * g) / (12.566 * pow(1.0 + g * g + 2.0 * g * dot(d, s), 1.5));
}
fn sunIn(d: vec3f, z: f32, t: f32) -> vec3f {
  if (sea.sun.y <= 0.0 || sea.scatK <= 0.0) { return vec3f(0.0); }
  let mu = -sea.sunTr.y;
  let c = waterCt(0.5); let b = beamB();
  let E = sea.sunE * sea.sun.y * (sea.beam / mu) * (1.0 - sea.surfLoss) * sea.scatK * exp(-c * z / mu);
  let amt = 1.0 - exp(-b * pathInt(c * (1.0 - d.y / mu), t));
  return E * amt * beamPhase(d, sea.sunTr, b.g * (min(t, 1.0 / c.g) + z / mu)) * gShaft;
}
fn underIn(d: vec3f, z: f32, t: f32) -> vec3f {
  let c = waterCt(0.5); let k = c - sea.kdT * d.y;
  /* Source of the scattered light per metre of the path: straight down the whole ray must give r_rs·E, that is r_rs·(c + Kd)·E. Toward the horizon and above it
     the ray stays longer in lit water, and the light grows by itself, up to twice in clear water (Monte Carlo for type I, blue and green, depths of
     5, 20 and 60 m, view up to 40° above the horizon: 5–23 %). hp — what particles add to that: the factor h of waterRad less that growth */
  let v = min(d.y, 0.0);
  let r = waterRrs(0.5); let eta = 0.5 * sea.waterBw / waterBb(0.5);
  let hp = max((1.0 + (1.0 + v) * (0.45 * eta + 3.0 * (1.0 - eta) / (1.0 + 60.0 * r))) * (c - sea.kdT * v) / (c + sea.kdT), vec3f(1.0));
  let L = r * (c + sea.kdT) * hp * sea.edUp * exp(-sea.kdT * z) * pathInt(k, t);
  /* the body scatters the direct beam too: the shafts show in it by the share of the sun in the light that entered the water */
  let sun = clamp(sea.beam * sea.sunE.g * sea.sun.y * (1.0 - sea.surfLoss) * sea.scatK / max(sea.edUp.g, 1e-6), 0.0, 1.0) * exp(-beamB().g * z);
  return L * mix(1.0, gShaft, 0.7 * sun) + sunIn(d, z, t);
}
/* The whole ray d from depth z: to the surface, to the floor or to where nothing is seen */
fn underBody(d: vec3f, z: f32) -> vec3f {
  let D = cam.floorHere; var t = 1e4;
  if (d.y > 0.0) { t = min(z / max(d.y, 1e-4), t); } else if (sea.bottom > 0.5) { t = min(max(D - z, 0.0) / max(-d.y, 1e-3), t); }
  var L = underIn(d, z, t);
  if (sea.bottom > 0.5 && d.y < 0.0) { L += floorAlbMean() * sea.edUp * exp(-sea.kdT * D - waterCt(0.5) * t) * 0.31831; }
  return L;
}
/* A point at distance dist seen through the water: the image is attenuated, the light of the body is added */
fn underFog(col: vec3f, d: vec3f, dist: f32) -> vec3f { return col * exp(-waterCt(0.5) * dist) + underIn(d, cam.depth, dist); }
