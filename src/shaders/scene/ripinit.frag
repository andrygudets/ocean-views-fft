/* Initial spectrum of the ripples: random waves of the measured spectrum in three tiles side by side (js/scene/ripples.js). rg — h0(K), ba — conjugate of h0(−K) */
uniform vec3 uRipT, uRipLo, uRipHi;   /* of a tile: side, m; wave numbers of its waves, 1/m */
uniform vec3 uRipTurn;                /* angle of the tile to the wind */
uniform vec2 uRipTail;                /* of the waves above 0.8 m: slope variance per unit of ln k, and what cuts it at the peak */
uniform float uRipE[10];              /* slope variance per unit of ln k at the lengths 0.8 m / 1.6^j */
out vec4 frag;
const int RN = 256;
const float TAU = 6.283185307179586;
vec2 gauss(ivec2 ij, int c){
  uvec2 h = pcg2d(uvec2(ij) + uvec2(uint(c) * 977u + 41u, uint(c) * 7919u));
  vec2 u = (vec2(h) + 0.5) / 4294967296.0;
  return sqrt(-2.0 * log(u.x)) * vec2(cos(TAU * u.y), sin(TAU * u.y));
}
float energy(vec2 K, int c){
  float k = length(K);
  if (k < uRipLo[c] || k >= uRipHi[c]) return 0.0;
  float x = clamp(log2(k * 0.8 / TAU) / 0.6780719, 0.0, 8.999);
  int j = int(x);
  float e = k < TAU / 0.8 ? uRipTail.x * exp(-uRipTail.y / (k * k)) * smoothstep(1.9635, 3.1416, k) : mix(uRipE[j], uRipE[j + 1], x - float(j));
  /* waves run into the half-plane of the wind, evenly to all its sides, the shortest a little more across it: so the fine lines cross on the photographs from a platform (by them, not by a measured spectrum) */
  float a = atan(K.y, K.x) + uRipTurn[c], D = -0.2 * smoothstep(3.4, 5.0, log(k));
  if (cos(a) <= 0.0) return 0.0;
  return e * (1.0 + D * cos(2.0 * a)) / (0.5 * TAU) / (k * k * k * k);
}
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy);
  int c = p.x / RN;
  ivec2 ij = ivec2(p.x % RN, p.y), nj = (ivec2(RN) - ij) % RN;
  if (ij.x == RN / 2 || ij.y == RN / 2){ frag = vec4(0.0); return; }
  vec2 mk = vec2(ij) - vec2(greaterThan(ij, ivec2(RN / 2))) * float(RN);
  float dk = TAU / uRipT[c];
  vec2 K = mk * dk, a = gauss(ij, c) * sqrt(0.25 * energy(K, c)) * dk, b = gauss(nj, c) * sqrt(0.25 * energy(-K, c)) * dk;
  /* half of what the fetch smooths */
  vec2 f = mk * (TAU / float(RN)), cs = (2.0 + cos(f)) / 3.0;
  frag = vec4(a, b.x, -b.y);
}
