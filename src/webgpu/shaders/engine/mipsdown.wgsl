/* A level of all the layers of a texture from the level above it, each texel the mean of four. MIP_STORE — its format (webgpu/engine/mips.js) */
@group(0) @binding(AUTO) var above: texture_2d_array<f32>;
@group(0) @binding(AUTO) var below: texture_storage_2d_array<MIP_STORE, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) q: vec3u) {
  if (any(q.xy >= textureDimensions(below))) { return; }
  let p = 2u * q.xy; let last = textureDimensions(above) - 1u;
  let a = textureLoad(above, min(p, last), q.z, 0); let b = textureLoad(above, min(p + vec2u(1u, 0u), last), q.z, 0);
  let c = textureLoad(above, min(p + vec2u(0u, 1u), last), q.z, 0); let d = textureLoad(above, min(p + 1u, last), q.z, 0);
  textureStore(below, q.xy, q.z, 0.25 * (a + b + c + d));
}
