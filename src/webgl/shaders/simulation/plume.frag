uniform sampler2D uPrev;        /* previous plume field: R — density, G — age, s (weighted by density) */
uniform sampler2D uSprayTex;    /* spray field (0..1): where the wind tears the sea spray haze from */
uniform float uDt, uInj, uTexel;   /* step, s; injection strength (the «Spray» and «Droplets ↔ haze» sliders); field cell, m */
uniform vec2 uDrift;            /* drift along the wind, fractions of the tile per second */
out vec4 frag;

/* Sea spray haze plumes on the coarse cascade tile (like foam, rest coordinates uv = xz / L1).
   Drift along the wind (semi-Lagrangian step), strong dispersion, decay; injection from the spray field.
   Tuned for a wind of 20–30 m/s: the plume at the crest is dense and narrow (not narrower than ~2 cells, ~3 m), in 5–10 m
   it spreads over several metres, by 15–20 m it is a light veil, by 25–30 m it has almost vanished:
   dispersion coefficient K = 3 + 12*age, m²/s; decay exp(-t/0.5 s); in the haze another 1/(1 + 1.5*age). */
const float K0 = 3.0, K1 = 12.0, TAU = 0.5, RATE = 6.0;
void main(){
  vec2 n = vec2(textureSize(uPrev, 0));
  vec2 uv = gl_FragCoord.xy / n;
  vec2 src = uv - uDrift * uDt;                              /* where the air came from during the step */
  vec2 c0 = plumeSample(uPrev, src);
  /* dispersion: 5 samples, the radius grows with age; the weight of the neighbours sets the coefficient K per step:
     variance per step (w/2)*r^2 = 2*K*dt along each axis */
  float a0 = c0.g;
  float rm = uTexel * clamp(0.75 + 1.5 * a0, 0.75, 3.0);     /* radius, m */
  float w = min(0.8, 4.0 * (K0 + K1 * a0) * uDt / (rm * rm));
  vec2 o = vec2(rm / uTexel) / n;
  vec2 s1 = plumeSample(uPrev, src + vec2(o.x, 0.0)), s2 = plumeSample(uPrev, src - vec2(o.x, 0.0));
  vec2 s3 = plumeSample(uPrev, src + vec2(0.0, o.y)), s4 = plumeSample(uPrev, src - vec2(0.0, o.y));
  float wn = 0.25 * w;
  float d = (1.0 - w) * c0.r + wn * (s1.r + s2.r + s3.r + s4.r);
  float da = (1.0 - w) * c0.r * c0.g + wn * (s1.r * s1.g + s2.r * s2.g + s3.r * s3.g + s4.r * s4.g);
  float a = da / max(d, 1e-5);
  d *= exp(-uDt / TAU);                                      /* decay */
  /* In the 8-bit fallback format the density step is 4/255: without an explicit subtraction the exponential
     gets stuck at a few cells and the plume never reaches zero. */
  if (uPlumeEnc > 0.5) d = max(d - 0.6 * (4.0 / 255.0), 0.0);
  float inj = uInj * textureLod(uSprayTex, uv, 0.0).r * RATE * uDt;   /* fresh injection, age 0 */
  float dn = d + inj;
  float an = a * d / max(dn, 1e-5) + uDt;
  if (!(dn >= 0.0) || dn > 1e3) dn = 0.0;
  if (!(an >= 0.0) || an > 1e6) an = 0.0;
  dn = min(dn, 4.0);
  an = dn > 1e-5 ? min(an, 30.0) : 0.0;
  if (uPlumeEnc > 0.5){
    /* 8-bit fallback format: density / 4, age / 10; below half a cell — exactly zero,
       so that the decay reaches zero and does not get stuck at 1/255 */
    float de = dn < (0.5 / 255.0) * 4.0 ? 0.0 : dn;
    frag = vec4(de * 0.25, de > 0.0 ? min(an, 10.0) / 10.0 : 0.0, 0.0, 1.0);
  } else {
    frag = vec4(dn, an, 0.0, 1.0);
  }
}
