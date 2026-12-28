/* Ripples of the frame, a layer per tile: the water is shifted toward the crests, so they are sharp and the troughs wide. RG — slope over its rms, ±6; B — compression of the water over its rms, ±4.
   The fourth layer: RG — steepness and phase of the waves of 3.5–9 cm, ±0.6; B — sine of the angle between the wave and the wind (ripfirst.frag) */
uniform sampler2D uIn0;
uniform vec3 uRipT, uRipS, uRipC;   /* side of the tile, m; rms of its slope; of its compression */
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2;
layout(location = 3) out vec4 o3;
const int RN = 256;
vec4 at(int c, ivec2 q){ q &= RN - 1; return texelFetch(uIn0, ivec2(c * RN + q.x, q.y), 0); }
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
  for (int i = 0; i < 3; i++){ vec2 j0 = floor(r), w = r - j0; ivec2 n = ivec2(j0); r = mix(r, x - s * mix(mix(at(c, n).ba, at(c, n + ivec2(1, 0)).ba, w.x), mix(at(c, n + ivec2(0, 1)).ba, at(c, n + ivec2(1, 1)).ba, w.x), w.y), 0.7); }
  for (int i = 0; i < 2; i++){ v = cubic(c, r, vx, vy); r = mix(r, x - s * v.ba, 0.7); }
  v = cubic(c, r, vx, vy);
  vec2 f = fract(r);
  ivec2 q = ivec2(floor(r));
  if (c == 2){   /* the same water, the same shift */
    vec4 p = mix(mix(at(3, q), at(3, q + ivec2(1, 0)), f.x), mix(at(3, q + ivec2(0, 1)), at(3, q + ivec2(1, 1)), f.x), f.y);
    carrier = vec4(p.xy / 1.2 + 0.5, 0.5 + 0.5 * clamp(dot(p.xy, p.zw) / max(dot(p.xy, p.xy), 1e-8), -1.0, 1.0), 1.0);
  }
  vec2 Dx = vx.ba * s, Dz = vy.ba * s;
  float J = max((1.0 + Dx.x) * (1.0 + Dz.y) - Dx.y * Dz.x, 0.15);
  vec2 g = vec2((1.0 + Dz.y) * v.x - Dx.y * v.y, (1.0 + Dx.x) * v.y - Dz.x * v.x) / J;
  return vec4(g / (12.0 * uRipS[c]) + 0.5, 0.5 - (Dx.x + Dz.y) / (8.0 * uRipC[c]), 1.0);
}
void main(){ vec4 no; o0 = tile(0, no); o1 = tile(1, no); o2 = tile(2, o3); }
