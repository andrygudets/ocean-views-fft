/* Heights of the points of the near plane above the drawn water, m, on a grid that follows the window: which side of the water a ray starts on (common/waterline.wgsl). Counted only while the lens may touch the water */
@group(0) @binding(AUTO) var lineOut: texture_storage_2d<r32float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) q: vec3u) {
  if (any(q.xy >= textureDimensions(lineOut))) { return; }
  let ndc = (vec2f(q.xy) + 0.5) / vec2f(textureDimensions(lineOut)) * 2.0 - 1.0; let p = cam.eye + cam.nearZ * (cam.fwd + ndc.x * cam.right + ndc.y * cam.up);
  textureStore(lineOut, q.xy, vec4f(p.y - waterHeightAt(p.xz, sea.windD), 0.0, 0.0, 0.0));
}
