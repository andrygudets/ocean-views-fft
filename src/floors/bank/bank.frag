/* The map of the bank: shallow sand ~1.4 km across. The middle of the map lies at (630, 0) in the world, so (0, 0), where the camera starts and the objects of the Caribbean stand, is near its western edge: there the
   camera looks when the sea is chosen, and the slope begins ~120 m away. Heights in metres from the level of the bank: the shoals rise to +3, the channels go 3.5 m down, beyond the edge the ground falls to LOW
   within 95 m; at the border of the map it is level there. Around (0, 0) it is exactly 0 to 68 m, the 60 m of the scene and the cells that are read with them */
const float SIDE = 2048.0, LOW = -31.5, HIGH = 4.305;   /* as in floor.json */
/* a round shoal: middle, m; radius, m; height, m */
float shoal(vec2 w, vec2 c, float r, float h){ vec2 d = (w - c) / r; return h * exp(-dot(d, d)); }
/* a winding channel along x: z of its axis, m; how far it winds, m; half its width, m */
float channel(vec2 w, float z, float bend, float r){ float d = (w.y - z - bend * sin(w.x / 85.0)) / r; return -3.5 * exp(-d * d); }
float mapHeight(vec2 u){
  vec2 p = (u - 0.5) * SIDE, w = p + vec2(630.0, 0.0);   /* from the middle of the map; in the world */
  /* metres from the edge, to the inside: a circle with bays and capes of ~300 and ~95 m */
  float d = 720.0 - length(p) + 90.0 * (vnoise(p / 300.0 + 3.7) - 0.5) + 24.0 * (vnoise(p / 95.0 + 11.3) - 0.5);
  float bank = smoothstep(-95.0, 0.0, d), inside = smoothstep(-20.0, 60.0, d) * smoothstep(68.0, 110.0, length(w));
  float h = shoal(w, vec2(-65.0, 125.0), 36.0, 3.0) + shoal(w, vec2(-70.0, -105.0), 32.0, 2.6) + shoal(w, vec2(150.0, -95.0), 55.0, 3.0) + shoal(w, vec2(260.0, 130.0), 80.0, 3.0)
          + channel(w, 72.0, 9.0, 13.0) + channel(w, -210.0, 26.0, 22.0) + 1.2 * (vnoise(p / 60.0) - 0.5);
  return (LOW * (1.0 - bank) + h * inside - LOW) / (HIGH - LOW);
}
