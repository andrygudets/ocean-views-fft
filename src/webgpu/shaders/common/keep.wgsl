/* Share of the contrast of a detail D metres large against what is around it that s metres of water leave; b — scattering of the particles, 1/m, that of green for all the colours, or details would take a tint.
   For the waves seen from below and for the pattern of the floor seen from above; the edges of things are blurred by their pictures (objMeet, scene/watersurface.wgsl; webgl/scene/soften.js).
   What is not scattered stays, and of the light scattered forward what turns by less than half the angular size of the detail: its share by the law of Fournier and Forand
   with the backward share of Petzold's particles, fitted within 0.03. That of Henyey and Greenstein will not do here: it has 0.17 of the light within 3° in place of 0.45, and the waves came out woolly. Every further scattering widens the angle.
   By the same law the limits of sight of the floor and of the things are counted (common/noticed.wgsl); imageKeepJS of common/scene/sight.js is its copy: change them together */
fn imageKeep(b: f32, s: f32, D: f32) -> f32 {
  let t = max(b * s, 1e-6); let sharp = exp(-t); let th = min(atan2(0.5 * D, s) * sqrt(3.0 / max(t, 1.0)), 3.14159265);
  return sharp + (1.0 - sharp) / (1.0 + pow(0.06 / th, 0.9));
}
