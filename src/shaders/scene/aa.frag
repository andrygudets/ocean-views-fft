uniform sampler2D uFrame;    /* finished frame after tone mapping, RGBA8 */
uniform sampler2D uDepthT;   /* its depth */
uniform float uAll;          /* 1 — smooth every contrast edge (wire mode), 0 — only the edges of the geometry */
out vec4 frag;
/* Edge smoothing of the finished frame, once per frame: FXAA (Lottes 2009, the short console variant) only where the
   geometry has an edge — a crest against the water behind it or the sky. Edges come from the depth: 1 − d is proportional to
   1/z and is linear over any plane on the screen, so its second difference is zero on a surface and jumps at an
   edge. Elsewhere the pixel is copied: sun glitter, ripples and foam texture keep their sharpness, as with multisampling. */
float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
float iz(ivec2 p, ivec2 m){ return 1.0 - texelFetch(uDepthT, clamp(p, ivec2(0), m), 0).r; }
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(uFrame, 0) - 1;
  vec3 c = texelFetch(uFrame, p, 0).rgb;
  frag = vec4(c, 1.0);
  float z = iz(p, m), zl = iz(p - ivec2(1, 0), m), zr = iz(p + ivec2(1, 0), m), zd = iz(p - ivec2(0, 1), m), zu = iz(p + ivec2(0, 1), m);
  float e = max(abs(zl + zr - 2.0 * z), abs(zd + zu - 2.0 * z)), zm = max(z, max(max(zl, zr), max(zd, zu)));
  if (uAll < 0.5 && e <= 0.02 * zm) return;
  vec2 r = 1.0 / vec2(m + 1), uv = gl_FragCoord.xy * r;
  float a = luma(textureLod(uFrame, uv + r * vec2(-0.5, -0.5), 0.0).rgb), b = luma(textureLod(uFrame, uv + r * vec2(0.5, -0.5), 0.0).rgb);
  float g = luma(textureLod(uFrame, uv + r * vec2(-0.5, 0.5), 0.0).rgb), h = luma(textureLod(uFrame, uv + r * vec2(0.5, 0.5), 0.0).rgb);
  float l = luma(c), lo = min(l, min(min(a, b), min(g, h))), hi = max(l, max(max(a, b), max(g, h)));
  if (hi - lo < max(0.03, 0.1 * hi)) return;
  /* along the edge: across the luma gradient */
  vec2 d = vec2((g + h) - (a + b), (a + g) - (b + h));
  d = clamp(d / (min(abs(d.x), abs(d.y)) + max((a + b + g + h) * 0.03125, 0.0078)), -8.0, 8.0) * r;
  vec3 A = 0.5 * (textureLod(uFrame, uv - d / 6.0, 0.0).rgb + textureLod(uFrame, uv + d / 6.0, 0.0).rgb);
  vec3 B = 0.5 * A + 0.25 * (textureLod(uFrame, uv - 0.5 * d, 0.0).rgb + textureLod(uFrame, uv + 0.5 * d, 0.0).rgb);
  float lb = luma(B);
  frag.rgb = (lb < lo || lb > hi) ? A : B;
}
