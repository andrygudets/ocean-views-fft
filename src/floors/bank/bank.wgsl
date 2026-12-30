/* The map of the bank: shallow sand ~1.4 km across. The middle of the map lies at (630, 0) in the world, so (0, 0), where the camera starts and the objects of the Caribbean stand, is near its western edge: there the
   camera looks when the sea is chosen, and the slope begins ~120 m away. Heights in metres from the level of the bank: the shoals rise to +3, the channels go 3.5 m down, beyond the edge the ground falls to LOW
   within 95 m; at the border of the map it is level there. Around (0, 0) it is exactly 0 to 68 m, the 60 m of the scene and the cells that are read with them */
const SIDE: f32 = 2048.0; const LOW: f32 = -31.5; const HIGH: f32 = 4.305;   /* as in floor.json */
/* a round shoal: middle, m; radius, m; height, m */
fn shoal(w: vec2f, c: vec2f, r: f32, h: f32) -> f32 { let d = (w - c) / r; return h * exp(-dot(d, d)); }
/* a winding channel along x: z of its axis, m; how far it winds, m; half its width, m */
fn channel(w: vec2f, z: f32, bend: f32, r: f32) -> f32 { let d = (w.y - z - bend * sin(w.x / 85.0)) / r; return -3.5 * exp(-d * d); }
/* The other banks of the sea, mapOne.form 1…4, 1.3 to 1.5 km across, each of a form of its own. Metres from the edge, to the inside: 1 — a bean; 2 — a horseshoe around a deep bay; 3 — three lobes grown together; 4 — a round one with a deep hole */
fn disc(p: vec2f, c: vec2f, r: f32) -> f32 { return r - length(p - c); }
fn edge(p: vec2f) -> f32 {
  if (mapOne.form == 1) { return max(disc(p, vec2f(-250.0, 90.0), 500.0), disc(p, vec2f(290.0, -130.0), 440.0)); }
  if (mapOne.form == 2) { return min(disc(p, vec2f(0.0), 700.0), -disc(p, vec2f(480.0, -390.0), 330.0)); }
  if (mapOne.form == 3) { return max(max(disc(p, vec2f(-300.0, -210.0), 420.0), disc(p, vec2f(330.0, -170.0), 390.0)), disc(p, vec2f(20.0, 290.0), 440.0)); }
  return min(disc(p, vec2f(0.0), 670.0), -disc(p, vec2f(-130.0, 100.0), 125.0));
}
fn bankOf(p: vec2f) -> f32 {
  let o = 41.0 * f32(mapOne.form); let d = edge(p) + 90.0 * (vnoise(p / 300.0 + 3.7 + o) - 0.5) + 24.0 * (vnoise(p / 95.0 + 11.3 + o) - 0.5); var h = 0.0;
  for (var i = 0; i < 7; i++){   /* shoals, each at its own place; where two meet, the higher one */
    let a = hash22I(vec2i(mapOne.form, i)); let b = hash22I(vec2i(mapOne.form + 20, i));
    h = max(h, shoal(p, 1300.0 * (a - 0.5), 34.0 + 50.0 * b.x, 2.0 + b.y));
  }
  let t = hash22I(vec2i(mapOne.form, 40)); let k = vec2f(cos(3.1416 * t.x), sin(3.1416 * t.x)); let w = vec2f(dot(p, k), dot(p, vec2f(-k.y, k.x)));   /* the channels run each their own way */
  h += channel(w, -260.0 + 180.0 * t.y, 22.0, 18.0) + channel(w, 190.0 + 160.0 * t.y, 14.0, 13.0) + 1.2 * (vnoise(p / 60.0 + o) - 0.5);
  return mix(LOW, h * smoothstep(-20.0, 60.0, d), smoothstep(-95.0, 0.0, d));
}
fn mapHeight(u: vec2f) -> f32 {
  if (mapOne.form > 0) { return (bankOf((u - 0.5) * SIDE) - LOW) / (HIGH - LOW); }
  let p = (u - 0.5) * SIDE; let w = p + vec2f(630.0, 0.0);   /* from the middle of the map; in the world */
  /* metres from the edge, to the inside: a circle with bays and capes of ~300 and ~95 m */
  let d = 720.0 - length(p) + 90.0 * (vnoise(p / 300.0 + 3.7) - 0.5) + 24.0 * (vnoise(p / 95.0 + 11.3) - 0.5);
  let bank = smoothstep(-95.0, 0.0, d); let inside = smoothstep(-20.0, 60.0, d) * smoothstep(68.0, 110.0, length(w));
  let h = shoal(w, vec2f(-65.0, 125.0), 36.0, 3.0) + shoal(w, vec2f(-70.0, -105.0), 32.0, 2.6) + shoal(w, vec2f(150.0, -95.0), 55.0, 3.0) + shoal(w, vec2f(260.0, 130.0), 80.0, 3.0)
          + channel(w, 72.0, 9.0, 13.0) + channel(w, -210.0, 26.0, 22.0) + 1.2 * (vnoise(p / 60.0) - 0.5);
  return (LOW * (1.0 - bank) + h * inside - LOW) / (HIGH - LOW);
}
