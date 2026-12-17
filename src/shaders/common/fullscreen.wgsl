/* Полноэкранный проход: четыре вершины полосой, без буфера вершин. */
struct FSOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};
struct FSIn {
  @location(0) uv: vec2<f32>,
};
@vertex fn vs(@builtin(vertex_index) vi: u32) -> FSOut {
  var p = array<vec2<f32>, 4>(vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0),
                              vec2<f32>(-1.0, 1.0), vec2<f32>(1.0, 1.0));
  let q = p[vi];
  return FSOut(vec4<f32>(q, 0.0, 1.0), q);
}
@vertex fn vsFar(@builtin(vertex_index) vi: u32) -> FSOut {
  var p = array<vec2<f32>, 4>(vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0),
                              vec2<f32>(-1.0, 1.0), vec2<f32>(1.0, 1.0));
  let q = p[vi];
  return FSOut(vec4<f32>(q, 1.0, 1.0), q);
}
