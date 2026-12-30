/* A texel of a level: the mean of the four above it (webgpu/engine/mips.js) */
@group(0) @binding(AUTO) var above: texture_2d<f32>;
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = vec2i(at.xy) * 2;
  let last = vec2i(textureDimensions(above)) - 1;   /* a side of one texel has no second one */
  return 0.25 * (textureLoad(above, p, 0) + textureLoad(above, min(p + vec2i(1, 0), last), 0)
               + textureLoad(above, min(p + vec2i(0, 1), last), 0) + textureLoad(above, min(p + 1, last), 0));
}
