@group(0) @binding(AUTO) var plumeOut: texture_storage_2d<FOAM_STORE, write>;

/* Sea spray haze plumes on the coarse cascade tile (like foam, rest coordinates uv = xz / L1).
   Drift along the wind (semi-Lagrangian step), strong dispersion, decay; injection from the spray field.
   Tuned for a wind of 20–30 m/s: the plume at the crest is dense and narrow (not narrower than ~2 cells, ~3 m), in 5–10 m
   it spreads over several metres, by 15–20 m it is a light veil, by 25–30 m it has almost vanished:
   dispersion coefficient K = 3 + 12*age, m²/s; decay exp(-t/0.5 s); in the haze another 1/(1 + 1.5*age). */
const K0: f32 = 3.0; const K1: f32 = 12.0; const TAU: f32 = 0.5; const RATE: f32 = 6.0;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) q: vec3u) {
  let n = vec2f(textureDimensions(plumeT, 0));
  let uv = (vec2f(q.xy) + 0.5) / n; let texel = TILE1_M / n.x;
  let src = uv - sea.plumeWind * sea.dt;                              /* where the air came from during the step */
  let c0 = plumeSample(plumeT, src);
  /* dispersion: 5 samples, the radius grows with age; the weight of the neighbours sets the coefficient K per step:
     variance per step (w/2)*r^2 = 2*K*dt along each axis */
  let a0 = c0.g;
  let rm = texel * clamp(0.75 + 1.5 * a0, 0.75, 3.0);     /* radius, m */
  let w = min(0.8, 4.0 * (K0 + K1 * a0) * sea.dt / (rm * rm));
  let o = vec2f(rm / texel) / n;
  let s1 = plumeSample(plumeT, src + vec2f(o.x, 0.0)); let s2 = plumeSample(plumeT, src - vec2f(o.x, 0.0));
  let s3 = plumeSample(plumeT, src + vec2f(0.0, o.y)); let s4 = plumeSample(plumeT, src - vec2f(0.0, o.y));
  let wn = 0.25 * w;
  var d = (1.0 - w) * c0.r + wn * (s1.r + s2.r + s3.r + s4.r);
  let da = (1.0 - w) * c0.r * c0.g + wn * (s1.r * s1.g + s2.r * s2.g + s3.r * s3.g + s4.r * s4.g);
  let a = da / max(d, 1e-5);
  d *= exp(-sea.dt / TAU);                                      /* decay */
  let inj = sea.sprayIn * textureSampleLevel(sprayT, wrapS, uv, 0.0).r * RATE * sea.dt;   /* fresh injection, age 0 */
  var dn = d + inj;
  var an = a * d / max(dn, 1e-5) + sea.dt;
  if (!(dn >= 0.0) || dn > 1e3) { dn = 0.0; }
  if (!(an >= 0.0) || an > 1e6) { an = 0.0; }
  dn = min(dn, 4.0);
  an = select(0.0, min(an, 30.0), dn > 1e-5);
  textureStore(plumeOut, q.xy, vec4f(dn, an, 0.0, 1.0));
}
