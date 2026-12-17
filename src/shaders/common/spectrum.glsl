const int N = 256;
const float PI = 3.14159265359;
const float G = 9.81;
uniform float uL, uDepth;
/* волновой вектор клетки ij для плитки размером L, м */
vec2 kvecL(ivec2 ij, float L){
  ivec2 m = ivec2(ij.x < N / 2 ? ij.x : ij.x - N, ij.y < N / 2 ? ij.y : ij.y - N);
  return vec2(m) * (2.0 * PI / L);
}
vec2 kvec(ivec2 ij){ return kvecL(ij, uL); }
float omega(float k){ return sqrt(G * k * tanh(min(k * uDepth, 20.0))); }   /* дисперсия с учётом глубины */
