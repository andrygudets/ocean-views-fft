/* Дно: сетка по высоте дна и цвет с освещением. */
@group(1) @binding(0) var samp: sampler;
@group(1) @binding(1) var uNrm1: texture_2d<f32>;
@group(1) @binding(2) var uNrm2: texture_2d<f32>;

struct VIn { @location(0) aPos: vec2<f32> };
struct VOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) vWorld: vec3<f32>,
};

@vertex fn floorVS(in: VIn) -> VOut {
  let az  = G.b3.x + (in.aPos.x - 0.5) * 2.0 * G.b3.y;
  let psi = mix(G.b3.w, G.b3.z, in.aPos.y);                          /* v = 0 — ближний край, v = 1 — дальний */
  let sp = sin(psi);
  let cp = cos(psi);
  let r = G.b4.x * cp / max(sp, 1e-4);                               /* расстояние от точки под камерой */
  let p0 = G.b4.yz + r * vec2<f32>(cos(az), sin(az));
  let world = vec3<f32>(p0.x, floorH(p0), p0.y);
  return VOut(mulVP(world), world);
}

@fragment fn floorFS(in: VOut) -> @location(0) vec4<f32> {
  let fw = length(fwidth(in.vWorld.xz));   /* производные берём до любых ветвлений */
  if (G.b1.w > 0.5) { return vec4<f32>(0.30, 0.25, 0.15, 1.0); }   /* режим сетки: линии дна приглушены */
  let dist = length(G.cam.xyz - in.vWorld);
  /* вдали под водой дно уже скрыто толщей: сначала облегчённый расчёт, дальше только средний цвет */
  var col: vec3<f32>;
  if (dist > 160.0) {
    col = floorColorFar(in.vWorld, G.sun.xyz);
  } else {
    col = floorColor(in.vWorld, G.sun.xyz, G.a0.x, fw, FLOOR_BLUR_K * dist, dist > 90.0);
  }
  let dir = normalize(in.vWorld - G.cam.xyz);
  if (G.a1.w > 0.5) {
    col = underFog(col, dir, dist, G.sun.xyz);   /* камера под водой: вместо пыли и тумана — толща */
  } else {
    col = applyMist(col, G.cam.y, in.vWorld.y, dist, G.sun.xyz);
    col = applyFog(col, skyCol(normalize(vec3<f32>(dir.x, 0.02, dir.z)), G.sun.xyz), dist, G.sun.xyz);
  }
  return vec4<f32>(tone(col), 1.0);
}
