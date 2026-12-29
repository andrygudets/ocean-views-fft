/* Ripples of the frame, a layer per tile: the water is shifted toward the crests, so they are sharp and the troughs wide. RG — slope over its rms, ±6; B — compression of the water over its rms, ±4.
   The fourth layer: RG — steepness and phase of the waves of 3.5–9 cm, ±0.6; B — sine of the angle between the wave and the wind (ripfirst.frag) */
uniform sampler2DArray uIn0;   /* the fields, a layer per tile, with the linear filter; they repeat at the edges */
uniform vec3 uRipT, uRipS, uRipC;   /* side of the tile, m; rms of its slope; of its compression */
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2;
layout(location = 3) out vec4 o3;
const int RN = 256;
vec4 at(int c, ivec2 q){ return texelFetch(uIn0, ivec3(q & (RN - 1), c), 0); }
vec4 lin(int c, vec2 r){ return textureLod(uIn0, vec3((r + 0.5) / float(RN), float(c)), 0.0); }   /* between the four points around r, by the filter of the card */
/* The shift at a point by a cubic B-spline: the sixteen points by four fetches of the filter. Its weights go by 1/256: the point found by them is off by 0.001 of a cell at most (numpy) */
vec2 shift(int c, vec2 r){
  vec2 i = floor(r), f = r - i, g = 1.0 - f, w0 = g * g * g, w1 = 4.0 - 6.0 * f * f + 3.0 * f * f * f, w2 = 4.0 - 6.0 * g * g + 3.0 * g * g * g, w3 = f * f * f;
  vec2 s0 = w0 + w1, s1 = w2 + w3, a = i - 1.0 + w1 / s0, b = i + 1.0 + w3 / s1;
  return (s0.y * (s0.x * lin(c, a).ba + s1.x * lin(c, vec2(b.x, a.y)).ba) + s1.y * (s0.x * lin(c, vec2(a.x, b.y)).ba + s1.x * lin(c, b).ba)) / 36.0;
}
/* The field at a point by a cubic B-spline, and its steps along x and y */
vec4 cubic(int c, vec2 r, out vec4 vx, out vec4 vy){
  vec2 i0 = floor(r), f = r - i0, g = 1.0 - f;
  ivec2 q = ivec2(i0) - 1;
  vec4 wx = vec4(g.x * g.x * g.x, 4.0 - 6.0 * f.x * f.x + 3.0 * f.x * f.x * f.x, 4.0 - 6.0 * g.x * g.x + 3.0 * g.x * g.x * g.x, f.x * f.x * f.x) / 6.0,
       wy = vec4(g.y * g.y * g.y, 4.0 - 6.0 * f.y * f.y + 3.0 * f.y * f.y * f.y, 4.0 - 6.0 * g.y * g.y + 3.0 * g.y * g.y * g.y, f.y * f.y * f.y) / 6.0,
       dx = vec4(-0.5 * g.x * g.x, 1.5 * f.x * f.x - 2.0 * f.x, 2.0 * g.x - 1.5 * g.x * g.x, 0.5 * f.x * f.x), dy = vec4(-0.5 * g.y * g.y, 1.5 * f.y * f.y - 2.0 * f.y, 2.0 * g.y - 1.5 * g.y * g.y, 0.5 * f.y * f.y);
  vec4 v = vec4(0.0);
  vx = vec4(0.0); vy = vec4(0.0);
  for (int y = 0; y < 4; y++){
    vec4 a = at(c, q + ivec2(0, y)), b = at(c, q + ivec2(1, y)), d = at(c, q + ivec2(2, y)), e = at(c, q + ivec2(3, y)), l = a * wx.x + b * wx.y + d * wx.z + e * wx.w;
    v += wy[y] * l; vy += dy[y] * l; vx += wy[y] * (a * dx.x + b * dx.y + d * dx.z + e * dx.w);
  }
  return v;
}
vec4 tile(int c, out vec4 carrier){
  vec2 x = 0.5 * gl_FragCoord.xy - 0.5, r = x;
  float s = float(RN) / uRipT[c];
  vec4 vx, vy, v;
  /* the rest point whose water stands here */
  for (int i = 0; i < 3; i++) r = mix(r, x - s * lin(c, r).ba, 0.7);
  for (int i = 0; i < 2; i++) r = mix(r, x - s * shift(c, r), 0.7);
  v = cubic(c, r, vx, vy);
  if (c == 2){   /* the same water, the same shift */
    vec4 p = lin(3, r);
    carrier = vec4(p.xy / 1.2 + 0.5, 0.5 + 0.5 * clamp(dot(p.xy, p.zw) / max(dot(p.xy, p.xy), 1e-8), -1.0, 1.0), 1.0);
  }
  vec2 Dx = vx.ba * s, Dz = vy.ba * s;
  float J = max((1.0 + Dx.x) * (1.0 + Dz.y) - Dx.y * Dz.x, 0.15);
  vec2 g = vec2((1.0 + Dz.y) * v.x - Dx.y * v.y, (1.0 + Dx.x) * v.y - Dz.x * v.x) / J;
  return vec4(g / (12.0 * uRipS[c]) + 0.5, 0.5 - (Dx.x + Dz.y) / (8.0 * uRipC[c]), 1.0);
}
void main(){ vec4 no; o0 = tile(0, no); o1 = tile(1, no); o2 = tile(2, o3); }
