/* Понижение мип-уровня в 2 раза (box 2x2): замена generateMipmap WebGL. */
@group(0) @binding(0) var src: texture_2d<f32>;
@fragment fn fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
  let p = vec2<i32>(pos.xy) * 2;
  let c = textureLoad(src, p, 0)
        + textureLoad(src, p + vec2<i32>(1, 0), 0)
        + textureLoad(src, p + vec2<i32>(0, 1), 0)
        + textureLoad(src, p + vec2<i32>(1, 1), 0);
  return c * 0.25;
}
