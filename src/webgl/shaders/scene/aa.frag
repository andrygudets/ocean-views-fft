uniform sampler2D uFrame;    /* finished frame: after tone mapping, RGBA8, or linear for an engine (TONE_OUT 0) */
uniform highp sampler2D uDepthT;   /* its depth. highp: a sampler is lowp by default, and some drivers then read 16 bits: too few to tell a far crest from the water behind it */
uniform float uAll;          /* 1 — smooth every contrast edge (wire mode), 0 — only the edges of the geometry */
uniform float uHue;          /* 0…1: how far to keep the hue: under water, by day */
out vec4 frag;
/* Edge smoothing of the finished frame, once per frame, only where the geometry has an edge — a crest against the water behind it or the sky. Edges come from the depth: 1 − d is proportional to
   1/z and is linear over any plane on the screen, so its second difference is zero on a surface and jumps at an edge. Elsewhere the pixel is copied: sun glitter, ripples and foam texture keep their
   sharpness, as with multisampling.
   A crest is nearly horizontal and rises by a pixel in 10–20: the step is followed along the edge to both its ends, up to EDGE_FAR pixels, the edge goes as a straight line between them, and the pixel
   takes from its neighbour the share that lies beyond the line (morphological antialiasing, Reshetov 2009, but by the depth). In wire mode every contrast edge is smoothed: FXAA (Lottes 2009, the short console variant) */
/* Colours are compared and averaged as the eye sees them: linear brightness goes through the curve and back, or the lighter side of an edge wins */
vec3 seen(vec3 c){ return TONE_OUT < 0.5 ? toneCurve(c) : c; }
vec3 at(vec2 uv){
  if (TONE_OUT > 0.5) return textureLod(uFrame, uv, 0.0).rgb;
  ivec2 m = textureSize(uFrame, 0) - 1;
  vec2 q = uv * vec2(m + 1) - 0.5, f = fract(q);
  ivec2 i = ivec2(floor(q)), o = ivec2(0), z = clamp(i, o, m), w = clamp(i + 1, o, m);
  return mix(mix(seen(texelFetch(uFrame, z, 0).rgb), seen(texelFetch(uFrame, ivec2(w.x, z.y), 0).rgb), f.x),
             mix(seen(texelFetch(uFrame, ivec2(z.x, w.y), 0).rgb), seen(texelFetch(uFrame, w, 0).rgb), f.x), f.y);
}
float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
float iz(ivec2 p, ivec2 m){ return 1.0 - texelFetch(uDepthT, clamp(p, ivec2(0), m), 0).r; }
const int EDGE_FAR = 16;
/* How far the edge between p and q = p + side goes along dir, pixels (x), and where it steps there: +0.5 — to the far surface, −0.5 — to the near one, 0 — no end was found (y).
   jump — how much nearer p is than q, may be negative; mid — between the two */
vec2 edgeEnd(ivec2 p, ivec2 side, ivec2 dir, float jump, float mid, ivec2 m){
  for (int k = 1; k <= EDGE_FAR; k++){
    ivec2 a = p + dir * k;
    if (any(lessThan(a, ivec2(0))) || any(greaterThan(a, m))) return vec2(float(k) - 0.5, 0.0);
    float za = iz(a, m), zb = iz(a + side, m);
    if ((za - zb) * sign(jump) < 0.5 * abs(jump)) return vec2(float(k) - 0.5, za + zb > 2.0 * mid ? 0.5 : -0.5);
  }
  return vec2(float(EDGE_FAR) + 0.5, 0.0);
}
/* Share of the neighbour q = p + side in the pixel (x) and the length of the step (y) */
vec2 edgeShare(ivec2 p, ivec2 side, ivec2 m){
  float z0 = iz(p - side, m), z1 = iz(p, m), z2 = iz(p + side, m), z3 = iz(p + 2 * side, m), jump = z1 - z2;
  if (abs(jump) - min(abs(z0 - z1), abs(z2 - z3)) < 0.02 * max(z1, z2)) return vec2(0.0);   /* a slope and not an edge */
  ivec2 dir = side.yx;
  float mid = 0.5 * (z1 + z2);
  vec2 l = edgeEnd(p, side, -dir, jump, mid, m), r = edgeEnd(p, side, dir, jump, mid, m);
  /* the line: from end to end, or, when both step to one side, to the middle and back */
  float len = l.x + r.x, off = l.y * r.y > 0.0 ? l.y * max(1.0 - 2.0 * min(l.x, r.x) / len, 0.0) : mix(l.y, r.y, l.x / len);
  return vec2(max(jump > 0.0 ? -off : off, 0.0), len);
}
/* The curve goes over every colour by itself and presses the weak ones down: the blue of the water, a tenth of which is green, came out violet, with half of that green. Here the curve goes over the strongest colour, and the others keep their
   shares of it; what is bright passes to the curve by colours, or the sun would not get white. c — the colour as it stands in the frame */
vec3 keepHue(vec3 c){
  vec3 x = TONE_OUT > 0.5 ? toneBack(c) : toneSafe(c);
  float m = max(max(x.r, x.g), max(x.b, 1e-6));
  vec3 y = mix(c = seen(c), toneCurve(vec3(m)) * pow(x / m, vec3(1.0 / 2.2)), uHue * (1.0 - smoothstep(0.6, 4.0, m)));
  return toneOf(y);
}
void smoothed(){
  ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(uFrame, 0) - 1;
  vec3 c = texelFetch(uFrame, p, 0).rgb;
  frag = vec4(c, 1.0);
  float z = iz(p, m), zl = iz(p - ivec2(1, 0), m), zr = iz(p + ivec2(1, 0), m), zd = iz(p - ivec2(0, 1), m), zu = iz(p + ivec2(0, 1), m);
  float e = max(abs(zl + zr - 2.0 * z), abs(zd + zu - 2.0 * z)), zm = max(z, max(max(zl, zr), max(zd, zu)));
  if (uAll < 0.5){
    if (e <= 0.02 * zm) return;
    /* the larger jump up or down, to the left or to the right; of the two directions — the longer step */
    ivec2 v = ivec2(0, abs(zu - z) > abs(zd - z) ? 1 : -1), u = ivec2(abs(zr - z) > abs(zl - z) ? 1 : -1, 0);
    vec2 sv = edgeShare(p, v, m), su = edgeShare(p, u, m);
    bool up = sv.y >= su.y;
    float w = up ? sv.x : su.x;
    if (w > 0.0) frag.rgb = toneOf(mix(seen(c), seen(texelFetch(uFrame, clamp(p + (up ? v : u), ivec2(0), m), 0).rgb), w));
    return;
  }
  vec2 r = 1.0 / vec2(m + 1), uv = gl_FragCoord.xy * r;
  float a = luma(at(uv + r * vec2(-0.5, -0.5))), b = luma(at(uv + r * vec2(0.5, -0.5)));
  float g = luma(at(uv + r * vec2(-0.5, 0.5))), h = luma(at(uv + r * vec2(0.5, 0.5)));
  float l = luma(seen(c)), lo = min(l, min(min(a, b), min(g, h))), hi = max(l, max(max(a, b), max(g, h)));
  if (hi - lo < max(0.03, 0.1 * hi)) return;
  /* along the edge: across the luma gradient */
  vec2 d = vec2((g + h) - (a + b), (a + g) - (b + h));
  d = clamp(d / (min(abs(d.x), abs(d.y)) + max((a + b + g + h) * 0.03125, 0.0078)), -8.0, 8.0) * r;
  vec3 A = 0.5 * (at(uv - d / 6.0) + at(uv + d / 6.0));
  vec3 B = 0.5 * A + 0.25 * (at(uv - 0.5 * d) + at(uv + 0.5 * d));
  float lb = luma(B);
  frag.rgb = toneOf((lb < lo || lb > hi) ? A : B);
}
void main(){
  smoothed();
  if (uHue > 0.0 && uAll < 0.5) frag.rgb = keepHue(frag.rgb);
}