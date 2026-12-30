const N: i32 = 256;
const PI: f32 = 3.14159265359;
const G: f32 = 9.81;
/* world wave vector of cell ij of the tile (a, b) (common/config.js, TILES) */
fn kvecT(ij: vec2i, t: vec2f) -> vec2f {
  let m = vec2i(select(ij.x - N, ij.x, ij.x < N / 2), select(ij.y - N, ij.y, ij.y < N / 2));
  return vec2f(t.x * f32(m.x) - t.y * f32(m.y), t.y * f32(m.x) + t.x * f32(m.y)) * (2.0 * PI / TILE1_M);
}
fn omega(k: f32) -> f32 { return sqrt(G * k * tanh(min(k * sea.depth, 20.0))); }   /* dispersion with depth */
