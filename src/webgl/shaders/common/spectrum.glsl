const int N = 256;
const float PI = 3.14159265359;
const float G = 9.81;
uniform float uDepth;
/* world wave vector of cell ij of the tile (a, b) (common/config.js, TILES) */
vec2 kvecT(ivec2 ij, vec2 t){
  ivec2 m = ivec2(ij.x < N / 2 ? ij.x : ij.x - N, ij.y < N / 2 ? ij.y : ij.y - N);
  return vec2(t.x * float(m.x) - t.y * float(m.y), t.y * float(m.x) + t.x * float(m.y)) * (2.0 * PI / TILE1_M);
}
float omega(float k){ return sqrt(G * k * tanh(min(k * uDepth, 20.0))); }   /* dispersion with depth */
