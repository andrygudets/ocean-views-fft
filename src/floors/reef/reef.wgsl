/* The map of the reef: a hump of sand ~300 × 190 m, on which the rocks with corals stand (src/objects/corals), its middle at (30, -20) in the world, so (0, 0), where the camera starts, is on its top. The top lies 7–11 m under the water, uneven; its rim is cut by winding
   grooves of different length that run down the slope; within ~90 m the ground falls to LOW, and around it is level there. Heights in metres from the depth of the sea, the tile adds ~2 m */
const SIDE: f32 = 768.0; const LOW: f32 = -30.0; const HIGH: f32 = 1.5;   /* as in floor.json */
/* The other reefs of the sea, mapOne.form 1…4, are each of a form of its own, 200 to 420 m long */
fn oval(p: vec2f, c: vec2f, r: vec2f) -> f32 { return min(r.x, r.y) * (1.0 - length((p - c) / r)); }   /* metres from the edge of an oval, to the inside, about: middle, half sizes, m */
/* metres from the rim, to the inside. The first: an oval with capes and bays of ~50 and ~15 m. 1 — a horseshoe open to the south-east; 2 — a ring around a lagoon, with a pass in the east; 3 — a chain of three humps;
   4 — a steep small one with three still smaller beside it */
fn rim(p: vec2f) -> f32 {
  var d = 95.0 * (1.0 - length(p / vec2f(150.0, 95.0)));
  if (mapOne.form == 1) { d = min(oval(p, vec2f(0.0), vec2f(170.0, 130.0)), -2.0 * oval(p, vec2f(150.0, 120.0), vec2f(165.0, 120.0))); }
  if (mapOne.form == 2) { d = min(oval(p, vec2f(0.0), vec2f(150.0, 132.0)), max(abs(p.y - 12.0 * sin(p.x / 28.0)) - 11.0, 45.0 - p.x)); }
  if (mapOne.form == 3) { d = max(max(oval(p, vec2f(-128.0, 24.0), vec2f(84.0, 56.0)), oval(p, vec2f(2.0, -18.0), vec2f(72.0, 60.0))), oval(p, vec2f(126.0, 28.0), vec2f(82.0, 50.0))); }
  if (mapOne.form == 4) { d = max(max(oval(p, vec2f(0.0), vec2f(82.0, 68.0)), oval(p, vec2f(112.0, 58.0), vec2f(36.0))), max(oval(p, vec2f(-98.0, 78.0), vec2f(29.0)), oval(p, vec2f(18.0, -128.0), vec2f(33.0)))); }
  let o = 37.0 * f32(mapOne.form) * vec2f(1.0, 1.7);   /* its own capes and bays */
  return d + 12.0 * (vnoise(p / 50.0 + 5.1 + o) - 0.5) + 3.0 * (vnoise(p / 15.0 + 1.7 + o) - 0.5);
}
/* a groove between two spurs, 0…1. It runs down the slope, so it goes by the direction from the middle, but that direction is taken at a place moved aside by up to ~20 m, by bends of ~45 and ~18 m: the groove winds.
   Each has its own length: one is a notch in the rim, another reaches 50 m into the reef; the farther in, the narrower it is, down to nothing. d — metres from the rim */
fn groove(p: vec2f, d: f32) -> f32 {
  let o = 53.0 * f32(mapOne.form);
  let q = p + 40.0 * (vec2f(vnoise(p / 45.0 + 61.3 + o), vnoise(p / 45.0 + 87.9 + o)) - 0.5) + 12.0 * (vec2f(vnoise(p / 18.0 + 13.7), vnoise(p / 18.0 + 44.1)) - 0.5);
  let n = normalize(q / vec2f(150.0, 95.0) + 1e-4);
  let in0 = mix(-8.0, 52.0, smoothstep(0.25, 0.75, vnoise(n * 4.3 + 7.0 + o))); let out0 = mix(-62.0, -28.0, vnoise(n * 5.1 + 70.0 + o));   /* where it ends inside and down the slope */
  let narrow = 0.17 * smoothstep(in0 - 45.0, in0, d);
  return smoothstep(0.55 + narrow, 0.72 + narrow, vnoise(n * 8.0 + 20.0 + o)) * smoothstep(in0, in0 - 16.0, d) * smoothstep(out0 - 14.0, out0 + 14.0, d);
}
fn heightAt(p: vec2f, d: f32) -> f32 {
  let o = 29.0 * f32(mapOne.form); var top = -1.5 + 2.0 * (vnoise(p / 28.0 + 8.3 + o) - 0.4) + 1.1 * (vnoise(p / 9.0 + 2.9 + o) - 0.5);
  if (mapOne.form == 2) { top -= 6.5 * smoothstep(38.0, 64.0, oval(p, vec2f(0.0), vec2f(150.0, 132.0))); }   /* the lagoon */
  return mix(LOW, top - 2.2 * groove(p, d), smoothstep(-78.0, 14.0, d));
}
fn mapHeight(u: vec2f) -> f32 { let p = (u - 0.5) * SIDE; return (heightAt(p, rim(p)) - LOW) / (HIGH - LOW); }
