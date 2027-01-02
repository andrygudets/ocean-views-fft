/* The outline of the water that is counted around a body: two circles and the lines that touch both. How far it is, m, below 0 outside. p — along the axis from the middle of the small circle, where the body stands, and across; r, R — the radii; h — from one middle to the other, no less than R − r. A copy stands in webgpu/scene/flow.js, eggEdge: change them together */
fn eggEdge(p: vec2f, r: f32, R: f32, h: f32) -> f32 {
  let b = clamp((r - R) / max(h, 1e-3), -1.0, 1.0); let a = sqrt(1.0 - b * b); let q = vec2f(abs(p.y), p.x); let k = dot(q, vec2f(-b, a));
  if (k >= a * h) { return R - length(q - vec2f(0.0, h)); }
  if (k <= 0.0) { return r - length(q); }
  return r - dot(q, vec2f(a, b));
}
