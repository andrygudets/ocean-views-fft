/* Небо: цвет по направлению луча, туман и пыль у горизонта. Вершинный шейдер — vsFar (fullscreen.wgsl). */
@group(1) @binding(0) var samp: sampler;
@group(1) @binding(1) var uNrm1: texture_2d<f32>;
@group(1) @binding(2) var uNrm2: texture_2d<f32>;
@fragment fn fs(in: FSIn) -> @location(0) vec4<f32> {
  let d = normalize(G.f.xyz + G.r.xyz * in.uv.x + G.u.xyz * in.uv.y);
  if (G.a1.w > 0.5) { return vec4<f32>(tone(underColor(d, G.sun.xyz)), 1.0); }   /* под водой: фон — толща воды */
  var c = skyCol(vec3<f32>(d.x, max(d.y, 0.0), d.z), G.sun.xyz);
  c = mix(c, fogColor(G.sun.xyz), G.a1.x * mix(1.0, 0.3, smoothstep(0.0, 0.4, d.y)));   /* туман закрывает горизонт */
  let tauM = 0.015 * G.a1.y * 4.0 * exp(-max(G.cam.y, 0.0) / 4.0) / max(d.y, 0.02);   /* пыль у горизонта */
  c = mix(c, mistColor(G.sun.xyz), 1.0 - exp(-tauM));
  /* Луч вниз, не встретивший воду, идёт в толще (объектив частично под волной): цвет толщи вместо неба. */
  c = mix(c, underColor(d, G.sun.xyz), smoothstep(0.03, 0.08, -d.y));
  return vec4<f32>(tone(c), 1.0);
}
