/* GPU random number generator (pcg2d) for the initial spectrum. */
fn pcg2d(v0: vec2u) -> vec2u {
  var v = v0;
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v ^= v >> vec2u(16u);
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v ^= v >> vec2u(16u);
  return v;
}
