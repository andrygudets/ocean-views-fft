/* The map of the reef: a hump of sand ~300 × 190 m, on which the rocks with corals stand (src/objects/corals), its middle at (30, -20) in the world, so (0, 0), where the camera starts, is on its top. The top lies 7–11 m under the water, uneven; its rim is cut by winding
   grooves of different length that run down the slope; within ~90 m the ground falls to LOW, and around it is level there. Heights in metres from the depth of the sea, the tile adds ~2 m */
const float SIDE = 768.0, LOW = -30.0, HIGH = 1.5;   /* as in floor.json */
/* The other reefs of the sea, uMapForm 1…4, are each of a form of its own, 200 to 420 m long */
float oval(vec2 p, vec2 c, vec2 r){ return min(r.x, r.y) * (1.0 - length((p - c) / r)); }   /* metres from the edge of an oval, to the inside, about: middle, half sizes, m */
/* metres from the rim, to the inside. The first: an oval with capes and bays of ~50 and ~15 m. 1 — a horseshoe open to the south-east; 2 — a ring around a lagoon, with a pass in the east; 3 — a chain of three humps;
   4 — a steep small one with three still smaller beside it */
float rim(vec2 p){
  float d = 95.0 * (1.0 - length(p / vec2(150.0, 95.0)));
  if (uMapForm == 1) d = min(oval(p, vec2(0.0), vec2(170.0, 130.0)), -2.0 * oval(p, vec2(150.0, 120.0), vec2(165.0, 120.0)));
  if (uMapForm == 2) d = min(oval(p, vec2(0.0), vec2(150.0, 132.0)), max(abs(p.y - 12.0 * sin(p.x / 28.0)) - 11.0, 45.0 - p.x));
  if (uMapForm == 3) d = max(max(oval(p, vec2(-128.0, 24.0), vec2(84.0, 56.0)), oval(p, vec2(2.0, -18.0), vec2(72.0, 60.0))), oval(p, vec2(126.0, 28.0), vec2(82.0, 50.0)));
  if (uMapForm == 4) d = max(max(oval(p, vec2(0.0), vec2(82.0, 68.0)), oval(p, vec2(112.0, 58.0), vec2(36.0))), max(oval(p, vec2(-98.0, 78.0), vec2(29.0)), oval(p, vec2(18.0, -128.0), vec2(33.0))));
  vec2 o = 37.0 * float(uMapForm) * vec2(1.0, 1.7);   /* its own capes and bays */
  return d + 12.0 * (vnoise(p / 50.0 + 5.1 + o) - 0.5) + 3.0 * (vnoise(p / 15.0 + 1.7 + o) - 0.5);
}
/* a groove between two spurs, 0…1. It runs down the slope, so it goes by the direction from the middle, but that direction is taken at a place moved aside by up to ~20 m, by bends of ~45 and ~18 m: the groove winds.
   Each has its own length: one is a notch in the rim, another reaches 50 m into the reef; the farther in, the narrower it is, down to nothing. d — metres from the rim */
float groove(vec2 p, float d){
  float o = 53.0 * float(uMapForm);
  vec2 q = p + 40.0 * (vec2(vnoise(p / 45.0 + 61.3 + o), vnoise(p / 45.0 + 87.9 + o)) - 0.5) + 12.0 * (vec2(vnoise(p / 18.0 + 13.7), vnoise(p / 18.0 + 44.1)) - 0.5);
  vec2 n = normalize(q / vec2(150.0, 95.0) + 1e-4);
  float in0 = mix(-8.0, 52.0, smoothstep(0.25, 0.75, vnoise(n * 4.3 + 7.0 + o))), out0 = mix(-62.0, -28.0, vnoise(n * 5.1 + 70.0 + o));   /* where it ends inside and down the slope */
  float narrow = 0.17 * smoothstep(in0 - 45.0, in0, d);
  return smoothstep(0.55 + narrow, 0.72 + narrow, vnoise(n * 8.0 + 20.0 + o)) * smoothstep(in0, in0 - 16.0, d) * smoothstep(out0 - 14.0, out0 + 14.0, d);
}
float heightAt(vec2 p, float d){
  float o = 29.0 * float(uMapForm), top = -1.5 + 2.0 * (vnoise(p / 28.0 + 8.3 + o) - 0.4) + 1.1 * (vnoise(p / 9.0 + 2.9 + o) - 0.5);
  if (uMapForm == 2) top -= 6.5 * smoothstep(38.0, 64.0, oval(p, vec2(0.0), vec2(150.0, 132.0)));   /* the lagoon */
  return mix(LOW, top - 2.2 * groove(p, d), smoothstep(-78.0, 14.0, d));
}
float mapHeight(vec2 u){ vec2 p = (u - 0.5) * SIDE; return (heightAt(p, rim(p)) - LOW) / (HIGH - LOW); }
