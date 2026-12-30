/* Heights at any points, for what is counted in JavaScript (js/webgpu/ocean/heights.js): of the water, m from the mean level, and its slope; of the drawn floor at the detail of its mesh */
@group(0) @binding(AUTO) var<storage, read> points: array<vec2f>;   /* local, m */
@group(0) @binding(AUTO) var<storage, read_write> answers: array<vec4f>;
@compute @workgroup_size(64) fn water(@builtin(global_invocation_id) q: vec3u) {
  if (q.x >= arrayLength(&points)) { return; }
  let p = points[q.x]; let x = vec2f(0.25, 0.0); let z = x.yx; let w = sea.windD;
  answers[q.x] = vec4f(waterHeightAt(p, w), 2.0 * (waterHeightAt(p + x, w) - waterHeightAt(p - x, w)), 2.0 * (waterHeightAt(p + z, w) - waterHeightAt(p - z, w)), 0.0);
}
@compute @workgroup_size(64) fn ground(@builtin(global_invocation_id) q: vec3u) {
  if (q.x >= arrayLength(&points)) { return; }
  answers[q.x] = vec4f(floorHc(points[q.x], 0.3), 0.0, 0.0, 0.0);
}
