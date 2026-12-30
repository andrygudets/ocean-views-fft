/* Heights of the map of a floor by the points of a picture (scene/floormap.wgsl): a cubic B-spline over them, smooth to its curvature, so that neither the points nor the steps of their numbers show. It goes near the points
   and not through them: what is narrower than two points gets lower. Beyond the points at the edge their heights go on. */

@group(0) @binding(AUTO) var mapT: texture_2d<u32>;   /* its points, 16 bits each */
fn mapHeight(u: vec2f) -> f32 {
  let n = vec2i(textureDimensions(mapT, 0));
  let x = u * vec2f(n) - 0.5; let i = floor(x); let f = x - i;
  let wx = cubicW(f.x); let wy = cubicW(f.y);
  var h = 0.0;
  for (var b = 0; b < 4; b++) { for (var a = 0; a < 4; a++) {
    h += wx[a] * wy[b] * f32(textureLoad(mapT, clamp(vec2i(i) + vec2i(a - 1, b - 1), vec2i(0), n - 1), 0).r);
  } }
  return h / 65535.0;
}
