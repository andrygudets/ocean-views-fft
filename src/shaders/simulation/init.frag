uniform float uU, uFetch, uWindAng, uKmin, uKmax;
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
     For K against the wind spectrum = 0: in h0 one of the pair (h0(K) or conj(h0(-K))) is zero — there is no division by it.
     The same distribution — in spectrumJS (js/ocean/spectrum.js). */
  float D = (c > 0.0) ? 0.1 / PI + 0.9 * (2.0 / PI) * c * c : 0.0;
  return S * D * dwdk(k) / k;
}
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy) % N;   /* its own index in the half of the atlas (the window is shifted by N for the second cascade) */
  if (ij.x == N / 2 || ij.y == N / 2){ frag = vec4(0.0); return; }
  float dk = 2.0 * PI / uL;
  vec2 K = kvec(ij);
  ivec2 nj = (ivec2(N) - ij) % N;
  vec2 a = gauss(ij) * sqrt(spectrum(K) * 0.25) * dk;
  vec2 b = gauss(nj) * sqrt(spectrum(-K) * 0.25) * dk;
  frag = vec4(a, b.x, -b.y);
}
