/* Coral sand near by, for an eye in the water: the tile of scene/rubble.wgsl laid twice, turned and in two sizes, so that its period is not seen. Only scene/floor.wgsl has it; common/lighting.wgsl asks FLOOR_SAND */

const SAND_R1: mat2x2f = mat2x2f(0.8021, 0.5972, -0.5972, 0.8021); const SAND_R2: mat2x2f = mat2x2f(0.6216, -0.7833, 0.7833, 0.6216);   /* turns, the same in floortex.js */
const SAND_K2: f32 = 0.59;        /* the second laying is so much finer in its coordinates, 1.7 times larger */
var<private> gFloorX: vec2f; var<private> gFloorY: vec2f;             /* steps of the place on the floor to the next pixels, m: derivatives, taken before any branch */
/* One laying: slope and tint of the sand get the pieces that are seen where it is as rich as d */
fn sandLay(u: vec2f, R: mat2x2f, k: f32, d: f32, slope: ptr<function, vec2f>, tint: ptr<function, vec3f>, bare: ptr<function, f32>) {
  let dx = R * gFloorX * k; let dy = R * gFloorY * k;
  let a = vec4f(textureSampleGrad(sandT, grazeS, u, 0, dx, dy).rg, textureSampleGrad(sandT, grazeS, u, 1, dx, dy).rg); let b = vec4f(textureSampleGrad(sandT, grazeS, u, 2, dx, dy).rg, textureSampleGrad(sandT, grazeS, u, 3, dx, dy).rg);
  let piece = clamp((d - a.a) * 9.0 + 0.5, 0.0, 1.0) * step(a.a, 0.985); let foot = clamp((d - b.a) * 9.0 + 0.5, 0.0, 1.0) * step(b.a, 0.985);
  let own = (a.rg * 2.0 - 1.0) * 1.6; let sand = (b.rg * 2.0 - 1.0) * 1.6;   /* 1.6 — SLOPE of scene/rubble.wgsl */
  /* tones of the pieces against the sand: overgrown with algae, grey, bleached */
  let hue = select(mix(vec3f(0.95), vec3f(1.32, 1.38, 1.5), 2.0 * a.b - 1.0), mix(vec3f(0.62, 0.62, 0.52), vec3f(0.95), 2.0 * a.b), a.b < 0.5);
  (*tint) = mix((*tint) * (1.0 - 0.24 * foot) * (1.0 + 0.4 * (b.b - 0.5) * (*bare)), hue, piece);
  (*slope) = mix((*slope) + (sand * R) * (*bare), own * R, piece);   /* v * R — back from the axes of the tile */
  (*bare) *= 1.0 - 0.5 * piece;
}
/* How near the foot of a thing is, 0…1: there dead coral lies thick (common/objects/stage.js). The same formula: FEET_GLSL, webgl/three/adapter.js, change them together */
var<private> gFoot: f32;
fn footNear(p: vec2f, q: vec2f) -> f32 {
  var m = 0.0;
  for (var i = 0; i < sea.feetN; i++){
    let a = sea.feet[2 * i]; let b = sea.feet[2 * i + 1];
    var d = p - a.xy; let far = max(a.z, a.w) + 3.0;
    if (dot(d, d) > far * far) { continue; }
    d = vec2f(dot(d, b.xy), dot(d, vec2f(-b.y, b.x)));
    let away = length(d) * (1.0 - 1.0 / max(length(d / a.zw), 1e-3));
    m = max(m, b.z * (1.0 - smoothstep(-0.2, 0.7 + 0.35 * min(a.z, a.w), away)));
  }
  if (m <= 0.0) { return 0.0; }
  return smoothstep(0.0, 1.0, 1.35 * m - 0.45 * vnoise(q * 1.1 + 11.3));
}
/* p — local, q — in the world, m; px — a pixel there, m */
fn coralSand(p: vec2f, q: vec2f, px: f32, slope: ptr<function, vec2f>, alb: ptr<function, vec3f>) {
  let show = sea.rubble * (1.0 - smoothstep(0.03, 0.11, px));
  if (show <= 0.0) { return; }
  let open = smoothstep(0.36, 0.66, 0.65 * vnoise(q / 9.0 + 31.7) + 0.35 * vnoise(q / 2.3 + 5.1)); let d = min(mix(0.07, 0.40, open) + 0.6 * gFoot, 0.9); var bare = 0.7;
  var s = vec2f(0.0);
  var tint = vec3f(1.0);
  sandLay((SAND_R1 * p) / SAND_SIDE + sea.sandO.xy, SAND_R1, 1.0 / SAND_SIDE, d, &s, &tint, &bare);
  sandLay((SAND_R2 * p) * SAND_K2 / SAND_SIDE + sea.sandO.zw, SAND_R2, SAND_K2 / SAND_SIDE, 0.8 * d, &s, &tint, &bare);
  (*slope) += s * show;
  (*alb) *= mix(vec3f(1.0), tint, show);
}
