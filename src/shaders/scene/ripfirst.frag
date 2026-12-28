/* First pass of the inverse FFT of the ripples along X, with the shift in time: slopes in rg, displacement toward the crests in ba (complex sums of two real fields).
   The fourth picture: rg — steepness of the waves of 3.5–9 cm as a complex wave (its modulus is a·k, its angle the phase, 0 on the crest, growing forward); ba — the same times the sine of the angle
   between the wave and the wind */
uniform sampler2D uH0;
uniform vec3 uRipT;
uniform vec4 uRipShape[3];   /* for each tile: the lean along the wind in its axes, m per m of height, and the sharpness of the crests (rippleSharp, js/ocean/spectrum.js) */
uniform vec2 uRipW;      /* the wind in the axes of the third tile */
uniform vec2 uRipD[3];   /* drift by the current in shares of the tile, modulo 1 */
uniform uint uTimeQ;     /* ticks of 1/4096 s modulo 2^24 */
out vec4 frag;
const int RN = 256;
const float TAU = 6.283185307179586;
vec4 wave(ivec2 ij, int col){
  int c = min(col, 2);
  vec4 h0 = texelFetch(uH0, ivec2(c * RN + ij.x, ij.y), 0);
  vec2 mk = vec2(ij) - vec2(greaterThan(ij, ivec2(RN / 2))) * float(RN), K = mk * (TAU / uRipT[c]);
  float k = max(length(K), 1e-6), w = sqrt(9.81 * k + 7.4e-5 * k * k * k);   /* gravity and surface tension */
  uint n = uint(floor(w * (4096.0 / TAU) + 0.5));
  float ph = float((n * uTimeQ) & 0xFFFFFFu) * (TAU / 16777216.0), pd = TAU * dot(mk, uRipD[c]);
  vec2 e = vec2(cos(ph), sin(ph));
  vec2 h = cmul(cmul(h0.xy, vec2(e.x, -e.y)) + cmul(h0.zw, e), vec2(cos(pd), -sin(pd))), ih = vec2(-h.y, h.x);
  if (col == 3){
    float up = dot(K, uRipW);
    vec2 q = 2.0 * k * h * smoothstep(66.0, 74.0, k) * (1.0 - smoothstep(160.0, 200.0, k));
    return up > 0.0 ? vec4(q, q * (uRipW.x * K.y - uRipW.y * K.x) / k) : vec4(0.0);
  }
  /* the slopes are divided by what the cubic B-spline of the near fetch keeps of the wave, as the displacement of the sea (simulation/fft_first.frag) */
  vec2 sx = ih * K.x, sz = ih * K.y, s = sx + vec2(-sz.y, sz.x), cs = (2.0 + cos(mk * (TAU / float(RN)))) / 3.0, cf = (2.0 + cos(mk * (0.5 * TAU / float(RN)))) / 3.0;   /* cs — the spline of ripmap.frag, cf — that of the near fetch, on a grid twice as fine */
  vec4 sh = uRipShape[c];
  s /= cs.x * cs.y; h /= cs.x * cs.y;
  return vec4(s / (cf.x * cf.y), s * (sh.z / k) + sh.x * h + sh.y * vec2(-h.y, h.x));
}
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy);
  int c = p.x / RN, idx = p.x % RN, base = fftBase(idx, 4);
  vec2 w1, w2, w3;
  fftTw(idx, 4, w1, w2, w3);
  frag = fftB(wave(ivec2(base, p.y), c), wave(ivec2(base + RN / 4, p.y), c), wave(ivec2(base + RN / 2, p.y), c), wave(ivec2(base + 3 * RN / 4, p.y), c), w1, w2, w3);
}
