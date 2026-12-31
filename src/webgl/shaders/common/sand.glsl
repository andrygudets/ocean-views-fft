/* Coral sand near by, for an eye in the water: the tile of scene/rubble.frag laid twice, turned and in two sizes, so that its period is not seen. Only scene/floor.frag has it; common/lighting.glsl asks FLOOR_SAND */
#define FLOOR_SAND 1
uniform highp sampler2DArray uSandT;
uniform float uRubble;             /* how much dead coral lies in the sand, 0 — none: then there is no tile */
uniform vec4 uSandO;               /* the origin of the local coordinates in both layings, shares of the tile: counted in double (floorSand, webgl/scene/floortex.js) */
const mat2 SAND_R1 = mat2(0.8021, 0.5972, -0.5972, 0.8021), SAND_R2 = mat2(0.6216, -0.7833, 0.7833, 0.6216);   /* turns, the same in floortex.js */
const float SAND_K2 = 0.59;        /* the second laying is so much finer in its coordinates, 1.7 times larger */
vec2 gFloorX, gFloorY;             /* steps of the place on the floor to the next pixels, m: derivatives, taken before any branch */
/* One laying: slope and tint of the sand get the pieces that are seen where it is as rich as d */
void sandLay(vec2 u, mat2 R, float k, float d, inout vec2 slope, inout vec3 tint, inout float bare){
  vec2 dx = R * gFloorX * k, dy = R * gFloorY * k;
  vec4 a = vec4(textureGrad(uSandT, vec3(u, 0.0), dx, dy).rg, textureGrad(uSandT, vec3(u, 1.0), dx, dy).rg), b = vec4(textureGrad(uSandT, vec3(u, 2.0), dx, dy).rg, textureGrad(uSandT, vec3(u, 3.0), dx, dy).rg);
  float piece = clamp((d - a.a) * 9.0 + 0.5, 0.0, 1.0) * step(a.a, 0.985), foot = clamp((d - b.a) * 9.0 + 0.5, 0.0, 1.0) * step(b.a, 0.985);
  vec2 own = (a.rg * 2.0 - 1.0) * 1.6, sand = (b.rg * 2.0 - 1.0) * 1.6;   /* 1.6 — SLOPE of scene/rubble.frag */
  /* tones of the pieces against the sand: overgrown with algae, grey, bleached */
  vec3 hue = a.b < 0.5 ? mix(vec3(0.62, 0.62, 0.52), vec3(0.95), 2.0 * a.b) : mix(vec3(0.95), vec3(1.32, 1.38, 1.5), 2.0 * a.b - 1.0);
  tint = mix(tint * (1.0 - 0.24 * foot) * (1.0 + 0.4 * (b.b - 0.5) * bare), hue, piece);
  slope = mix(slope + (sand * R) * bare, own * R, piece);   /* v * R — back from the axes of the tile */
  bare *= 1.0 - 0.5 * piece;
}
/* How near the foot of a thing is, 0…1: there dead coral lies thick (common/objects/stage.js). uFeet — two for each: its middle, local, and half sizes; axis, how much of it is shown. The same formula: webgpu/shaders/common/sand.wgsl, change them together */
uniform vec4 uFeet[48];
uniform int uFeetN;
float gFoot = 0.0;
float footNear(vec2 p, vec2 q){
  float m = 0.0;
  for (int i = 0; i < uFeetN; i++){
    vec4 a = uFeet[2 * i], b = uFeet[2 * i + 1];
    vec2 d = p - a.xy;
    float far = max(a.z, a.w) + 3.0;
    if (dot(d, d) > far * far) continue;
    d = vec2(dot(d, b.xy), dot(d, vec2(-b.y, b.x)));
    float away = length(d) * (1.0 - 1.0 / max(length(d / a.zw), 1e-3));
    m = max(m, b.z * (1.0 - smoothstep(-0.2, 0.7 + 0.35 * min(a.z, a.w), away)));
  }
  return m > 0.0 ? smoothstep(0.0, 1.0, 1.35 * m - 0.45 * vnoise(q * 1.1 + 11.3)) : 0.0;
}
/* p — local, q — in the world, m; px — a pixel there, m */
void coralSand(vec2 p, vec2 q, float px, inout vec2 slope, inout vec3 alb){
  float show = uRubble * (1.0 - smoothstep(0.03, 0.11, px));
  if (show <= 0.0) return;
  float open = smoothstep(0.36, 0.66, 0.65 * vnoise(q / 9.0 + 31.7) + 0.35 * vnoise(q / 2.3 + 5.1)), d = min(mix(0.07, 0.40, open) + 0.6 * gFoot, 0.9), bare = 0.7;
  vec2 s = vec2(0.0);
  vec3 tint = vec3(1.0);
  sandLay((SAND_R1 * p) / SAND_SIDE + uSandO.xy, SAND_R1, 1.0 / SAND_SIDE, d, s, tint, bare);
  sandLay((SAND_R2 * p) * SAND_K2 / SAND_SIDE + uSandO.zw, SAND_R2, SAND_K2 / SAND_SIDE, 0.8 * d, s, tint, bare);
  slope += s * show;
  alb *= mix(vec3(1.0), tint, show);
}
