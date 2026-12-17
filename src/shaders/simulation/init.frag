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
  /* Угловое распределение: 90 % cos² вокруг ветра и 10 % ровно по полуплоскости ±90° от ветра (плотность 0,1/π:
     полная энергия та же, что у прежних 0,1/(2π) по всему кругу). Против ветра волн нет совсем.
     Для K против ветра spectrum = 0: в h0 одна из пар (h0(K) или conj(h0(-K))) равна нулю — делений на неё нет.
     То же распределение — в spectrumJS (js/ocean/spectrum.js). */
  float D = (c > 0.0) ? 0.1 / PI + 0.9 * (2.0 / PI) * c * c : 0.0;
  return S * D * dwdk(k) / k;
}
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy) % N;   /* свой индекс в половине атласа (окно сдвинуто на N для второго каскада) */
  if (ij.x == N / 2 || ij.y == N / 2){ frag = vec4(0.0); return; }
  float dk = 2.0 * PI / uL;
  vec2 K = kvec(ij);
  ivec2 nj = (ivec2(N) - ij) % N;
  vec2 a = gauss(ij) * sqrt(spectrum(K) * 0.25) * dk;
  vec2 b = gauss(nj) * sqrt(spectrum(-K) * 0.25) * dk;
  frag = vec4(a, b.x, -b.y);
}
