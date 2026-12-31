/* The scattered light spread over the screen, at a quarter of its size: the farther its way, the wider. The contrast that water leaves of a pattern of ψ periods in a radian after a way of τ = b·s scatterings is exp(−τ·(1 − P(ψ))), P — the Hankel
   transform of the phase function (Wells 1973; Hou et al. 2008); the phase function is that of Fournier and Forand for the particles of Petzold, n 1.10, μ 3.5835 (Mobley, Sundman, Boss 2002). Five levels of the mips, their texels in radians,
   their weights and how they grow with τ are fitted to it for ψ of 0.6–220 and τ up to 6: the contrast is right within 0.017 on the mean, 0.1 at most. A near thing has hardly any scattered light and gives none to the far one beside it */
const float SIZE[5] = float[5](0.0025, 0.0162, 0.0506, 0.1274, 0.3774), PART[5] = float[5](0.061, 0.137, 0.316, 0.268, 0.218);
uniform sampler2D uSmall;
uniform highp sampler2D uDepthT;
uniform float uTexels;         /* texels of uSmall in a radian */
in vec2 vUV;
out vec4 frag;
vec4 level(vec2 uv, int l){    /* cubic B-spline by four fetches: a plain filter shows the texels of the coarse levels */
  vec2 n = vec2(textureSize(uSmall, l)), q = uv * n - 0.5, i = floor(q), f = q - i, g = 1.0 - f, a = g * g * g / 6.0, b = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), d = f * f * f / 6.0, c = 1.0 - a - b - d, k = a + b, m = c + d, u = (i - 0.5 + b / k) / n, v = (i + 1.5 + d / m) / n;
  float e = float(l);
  return k.y * (k.x * textureLod(uSmall, u, e) + m.x * textureLod(uSmall, vec2(v.x, u.y), e)) + m.y * (k.x * textureLod(uSmall, vec2(u.x, v.y), e) + m.x * textureLod(uSmall, v, e));
}
void main(){
  vec2 uv = 0.5 * vUV + 0.5;
  /* How far the light has come: by the shares around, where it comes from, or into the empty water far away the light of the near sand would be spread as if it had come from there */
  float around = level(uv, min(5, int(log2(float(max(textureSize(uSmall, 0).x, textureSize(uSmall, 0).y)))))).a;
  float t = -log(1.0 - clamp(min(level(uv, 0).a, around), 0.0, 0.998)) / 0.924, r = (1.0 + 0.383 * pow(t, 1.489)) * uTexels, most = floor(log2(float(max(textureSize(uSmall, 0).x, textureSize(uSmall, 0).y))));   /* 0.924 — WATER_GP */
  vec4 s = vec4(0.0);
  for (int i = 0; i < 5; i++){
    float l = clamp(log2(max(r * SIZE[i], 1.0)), 0.0, most);
    int a = int(l);
    s += PART[i] * mix(level(uv, a), level(uv, min(a + 1, int(most))), l - float(a));
  }
  /* with the water itself, by the share here: where the share is small, on a near thing, it hardly counts for the pixels of the far one beside it */
  ivec2 n = textureSize(uDepthT, 0), at = min(4 * ivec2(gl_FragCoord.xy) + 1, n - 1);
  vec2 q = (vec2(at) + 0.5) / vec2(n) * 2.0 - 1.0;
  float top, way = softWay(q, texelFetch(uDepthT, at, 0).r, top);
  vec4 m = softMurk(q);
  vec3 body = softBody(q, m);
  float here = softShare(softB(q, way, m), way);
  frag = here * vec4(max(s.rgb / max(s.a, 1e-4) + body, vec3(0.0)), 1.0);
}
