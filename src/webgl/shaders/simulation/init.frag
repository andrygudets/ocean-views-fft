uniform vec2 uTile;      /* tile of the cascade (common/config.js, TILES) */
uniform float uComp;     /* 1 — make up for the loss of the bilinear fetch: the shortest waves of the middle cascade have 4 cells */
uniform float uU, uFetch, uWindAng, uKmin, uKmax;
uniform vec4 uSwell;   /* swell: gain (0 — none), peak frequency, rad/s, direction of travel (common/ocean/spectrum.js, swellOf) */
uniform uint uSeed;
out vec4 frag;

vec2 gauss(ivec2 ij){
  uvec2 h = pcg2d(uvec2(ij) + uvec2(uSeed, uSeed * 7919u));
  vec2 u = (vec2(h) + 0.5) / 4294967296.0;
  float r = sqrt(-2.0 * log(u.x));
  return r * vec2(cos(2.0 * PI * u.y), sin(2.0 * PI * u.y));
}
float dwdk(float k){
  float kh = k * uDepth;
  float t = tanh(min(kh, 20.0));
  return G * (t + min(kh, 1e4) * (1.0 - t * t)) / (2.0 * max(omega(k), 1e-6));
}
/* What the depth leaves of a wind wave: a copy of shallowKeep (common/ocean/spectrum.js) */
float shallowKeep(float k){ float x = min(k * uDepth, 20.0), t = tanh(x); return t * t / (1.0 + 2.0 * x / sinh(2.0 * x)); }
float spectrum(vec2 K){
  float k = length(K);
  if (k < max(uKmin, 1e-6) || k >= uKmax) return 0.0;
  float w = omega(k);
  float wp = max(22.0 * pow(G * G / (uU * uFetch), 1.0 / 3.0), 0.877 * G / uU);
  float alpha = 0.076 * pow(uU * uU / (uFetch * G), 0.22);
  float S = alpha * G * G / pow(w, 5.0) * exp(-1.25 * pow(wp / w, 4.0));
  float sg = (w <= wp) ? 0.07 : 0.09;
  S *= pow(3.3, exp(-(w - wp) * (w - wp) / (2.0 * sg * sg * wp * wp)));
  float c = cos(atan(K.y, K.x) - uWindAng);
  /* Angular distribution: 90 % cos² around the wind and 10 % exactly over the half-plane ±90° from the wind (density 0.1/π:
     the total energy is the same as that of the former 0.1/(2π) over the whole circle). Against the wind there are no waves at all.
     The same distribution — in spectrumJS (common/ocean/spectrum.js). */
  float D = (c > 0.0) ? 0.1 / PI + 0.9 * (2.0 / PI) * c * c : 0.0;
  return S * D * shallowKeep(k) * dwdk(k) / k;
}
/* The same spectrum as swellJS (common/ocean/spectrum.js) */
float swell(vec2 K){
  float k = length(K);
  if (uSwell.x <= 0.0 || k < max(uKmin, 1e-6) || k >= uKmax) return 0.0;
  float x = (omega(k) - uSwell.y) / (0.1 * uSwell.y);
  return uSwell.x * exp(-0.5 * x * x + (dot(K, uSwell.zw) / k - 1.0) * 16.8) * dwdk(k) / k;
}
/* Swell gets a random phase with a fixed amplitude: a few waves carry all its energy, and random amplitudes would make the height a lottery */
vec2 phase(ivec2 ij){
  float p = float(pcg2d(uvec2(ij) + uvec2(uSeed * 31u + 977u, uSeed * 131u)).x >> 8u) * (2.0 * PI / 16777216.0);
  return 1.41421356 * vec2(cos(p), sin(p));
}
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy) % N;   /* its own index in the third of the atlas (the window is shifted by N per cascade) */
  if (ij.x == N / 2 || ij.y == N / 2){ frag = vec4(0.0); return; }
  float dk = 2.0 * PI * length(uTile) / TILE1_M;
  vec2 K = kvecT(ij, uTile);
  ivec2 nj = (ivec2(N) - ij) % N;
  vec2 a = (gauss(ij) * sqrt(spectrum(K) * 0.25) + phase(ij) * sqrt(swell(K) * 0.25)) * dk;
  vec2 b = (gauss(nj) * sqrt(spectrum(-K) * 0.25) + phase(nj) * sqrt(swell(-K) * 0.25)) * dk;
  vec2 f = PI * (vec2(ij) - vec2(greaterThan(ij, ivec2(N / 2))) * float(N)) / float(N);
  vec2 sc = vec2(f.x == 0.0 ? 1.0 : sin(f.x) / f.x, f.y == 0.0 ? 1.0 : sin(f.y) / f.y);
  float g = uComp > 0.5 ? 1.0 / (sc.x * sc.x * sc.y * sc.y) : 1.0;
  frag = g * vec4(a, b.x, -b.y);
}
