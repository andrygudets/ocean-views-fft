/* The wire mode: the very triangles that the picture is made of, by their sides. A vertex shader gives each corner of a triangle one of the three unit vectors; between them q is then 0 on a side and grows to 1 at the corner across it.
   A line is WIRE pixels wide on each side of the edge, at any distance. Where the triangles are only some pixels high the lines would run together into one white patch: there they pass into the even tone that so many lines have on the mean */
const WIRE: f32 = 0.55;
const CORNERS = array<vec3f, 3>(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0));
fn wireShare(q: vec3f) -> f32 {
  let k = max(sqrt(dpdx(q) * dpdx(q) + dpdy(q) * dpdy(q)), vec3f(1e-6));   /* 1 / the heights of the triangle on the screen, pixels */
  let d = q / k; let line = 1.0 - smoothstep(WIRE - 0.5, WIRE + 0.5, min(d.x, min(d.y, d.z)));
  let low = 1.0 / max(k.x, max(k.y, k.z)); let mean = min(2.0 * WIRE * (k.x + k.y + k.z) * 0.5, 0.45);
  return mix(line, mean, smoothstep(5.0, 2.0, low));
}
/* The side of a facet that is turned to the eye and to a light from above behind it, 0…1: by it the shape is seen between the lines */
fn wireFacet(p: vec3f) -> f32 {
  let to = normalize(cam.eye - p); var n = normalize(cross(dpdx(p), dpdy(p))); n *= select(-1.0, 1.0, dot(n, to) > 0.0);
  return clamp(0.25 + 0.45 * max(n.y, 0.0) + 0.3 * dot(n, to), 0.0, 1.0);
}
