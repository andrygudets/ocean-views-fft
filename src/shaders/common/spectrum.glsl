const int N = 256;
const float PI = 3.14159265359;
const float G = 9.81;
uniform float uL, uDepth;
vec2 cmul(vec2 a, vec2 b){ return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 imul(vec2 z){ return vec2(-z.y, z.x); }
vec2 kvec(ivec2 ij){
  ivec2 m = ivec2(ij.x < N / 2 ? ij.x : ij.x - N, ij.y < N / 2 ? ij.y : ij.y - N);
  return vec2(m) * (2.0 * PI / uL);
}
float omega(float k){ return sqrt(G * k * tanh(min(k * uDepth, 20.0))); }   /* дисперсия с учётом глубины */
