uniform float uMassOn;   /* 1 — the water has particle scattering (water mass patches change the colour), 0 — it does not */
/* Water patches at the point xM carried by the current: 0 — more particles, 1 — fewer; fp — metres per pixel */
float waterMass(vec2 xM, float fp){
  if (uMassOn < 0.5) return 0.5;
  float l = noiseLod(fp);
  float n = (0.5 + 0.7 * fnoiseL(xM / 180.0 + vec2(3.1, 7.7), l - log2(180.0))
           + 0.6 * (0.5 + 0.7 * fnoiseL(xM / 48.0 + vec2(11.3, 1.9), l - log2(48.0)))
           + 0.3 * (0.5 + 0.7 * fnoiseL(xM / 9.0 + vec2(5.3, 17.1), l - log2(9.0))) * (1.0 - smoothstep(0.12, 0.35, fp / 9.0))) / 1.9;
  float mass = (n - 0.5) * 1.35;
  return mass / (abs(mass) + 0.55) * 0.5 + 0.5;
}
