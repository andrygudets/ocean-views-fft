/* Ripple fields, drawn once at load into the four layers of an array texture: gradient noise of four levels (step 1.6 in length), each closed over the
   tile. RG — slope of a level with variance 1, B — its height. In the frame of the ripples' travel: x along it, y across it.
   Level j: noise lattice x = N·u, u in [0, 1) — the tile, N — integers (js/scene/ripples.js): rotation of its own and stretch 1.6 along the travel. A cell is
   hashed after it is reduced modulo the lattice N·Z², so any rotation closes over the tile. */
uniform vec4 uRipN[4];   /* N by rows */
uniform float uRipSide, uRipCells;   /* side of the tile, texels; cells of level 0 per tile without the stretch */
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2;
layout(location = 3) out vec4 o3;
const float RIP_SHARP = 1.2;   /* crests sharper than troughs: height n + RIP_SHARP/2·n² (skewness ~0.3) */
vec2 grad(vec2 c, mat2 N, mat2 I){ return ghash(c - floor(N * floor(I * c + 1e-3) + 0.5) + 4096.0); }
vec4 field(int j, float s){
  vec4 r = uRipN[j];
  mat2 N = mat2(r.x, r.z, r.y, r.w), I = inverse(N);
  vec2 x = N * (gl_FragCoord.xy / uRipSide), i = floor(x), f = x - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f - 1.0) * (f - 1.0);
  vec2 ga = grad(i, N, I), gb = grad(i + vec2(1.0, 0.0), N, I), gc = grad(i + vec2(0.0, 1.0), N, I), gd = grad(i + 1.0, N, I);
  float a = dot(ga, f), b = dot(gb, f - vec2(1.0, 0.0)), c = dot(gc, f - vec2(0.0, 1.0)), d = dot(gd, f - 1.0), k = a - b - c + d;
  vec2 g = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * vec2(u.y * k + (b - a), u.x * k + (c - a));
  float n = a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y;
  return vec4((g * N) / s * (1.0 + RIP_SHARP * n) / 8.0 + 0.5, 0.5 * n + 0.5, 1.0);
}
void main(){
  o0 = field(0, uRipCells);
  o1 = field(1, uRipCells * 1.6);
  o2 = field(2, uRipCells * 2.56);
  o3 = field(3, uRipCells * 4.096);
}
