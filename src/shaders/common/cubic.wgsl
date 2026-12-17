/* Веса кубического B-сплайна (общие для бикубической выборки в воде и в вершинах). */
fn cubicW(v: f32) -> vec4<f32> {
  let n = vec4<f32>(1.0, 2.0, 3.0, 4.0) - v;
  let s = n * n * n;
  let x = s.x;
  let y = s.y - 4.0 * s.x;
  let z = s.z - 4.0 * s.y + 6.0 * s.x;
  return vec4<f32>(x, y, z, 6.0 - x - y - z) / 6.0;
}
