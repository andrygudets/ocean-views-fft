/* Sky above the horizon in direction d (|d.y| is taken) from the map of scene/skymap.wgsl: RGB — skySun, A — cloudA */
fn skyAt(d: vec3f) -> vec4f {
  let r = sqrt(max(1.0 - sqrt(abs(d.y)), 0.0));
  return textureSampleLevel(skyMapT, clampS, 0.5 + 0.5 * r * d.xz * inverseSqrt(max(dot(d.xz, d.xz), 1e-8)), 0.0);
}
/* The same for a unit direction. Then r / |d.xz| = 1 / √((1 + √y)·(1 + y)), y = |d.y|: one root and one reciprocal root in place of three */
fn skyOf(d: vec3f) -> vec4f {
  let y = abs(d.y);
  return textureSampleLevel(skyMapT, clampS, 0.5 + 0.5 * d.xz * inverseSqrt((1.0 + sqrt(y)) * (1.0 + y)), 0.0);
}
