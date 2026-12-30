/* Water patches at the point xM carried by the current: 0 — more particles, 1 — fewer; fp — metres per pixel */
fn waterMass(xM: vec2f, fp: f32) -> f32 {
  if (sea.massOn < 0.5) { return 0.5; }
  let l = noiseLod(fp);
  let n = (0.5 + 0.7 * fnoiseL(xM / 180.0 + vec2f(3.1, 7.7), l - log2(180.0))
           + 0.6 * (0.5 + 0.7 * fnoiseL(xM / 48.0 + vec2f(11.3, 1.9), l - log2(48.0)))
           + 0.3 * (0.5 + 0.7 * fnoiseL(xM / 9.0 + vec2f(5.3, 17.1), l - log2(9.0))) * (1.0 - smoothstep(0.12, 0.35, fp / 9.0))) / 1.9;
  let mass = (n - 0.5) * 1.35;
  return mass / (abs(mass) + 0.55) * 0.5 + 0.5;
}
