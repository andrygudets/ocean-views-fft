/* Общее для спектра: волновой вектор клетки и дисперсия с учётом глубины. */
const N: i32 = 256;
const PI: f32 = 3.14159265359;
const G: f32 = 9.81;
/* волновой вектор клетки ij для плитки размером L, м */
fn kvecL(ij: vec2<i32>, L: f32) -> vec2<f32> {
  let m = vec2<i32>(select(ij.x - N, ij.x, ij.x < N / 2), select(ij.y - N, ij.y, ij.y < N / 2));
  return vec2<f32>(m) * (2.0 * PI / L);
}
fn omegaK(k: f32, depth: f32) -> f32 { return sqrt(G * k * tanh(min(k * depth, 20.0))); }   /* дисперсия с учётом глубины */
