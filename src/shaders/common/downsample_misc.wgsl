/* Понижение мип-уровня в 2 раза для якобиана и пены вместе (box 2x2): размеры их уровней совпадают. */
@group(0) @binding(0) var sJac: texture_2d<f32>;
@group(0) @binding(1) var sFoam: texture_2d<f32>;
struct Out {
  @location(0) jac: vec4<f32>,
  @location(1) foam: vec4<f32>,
}
@fragment fn fs(@builtin(position) pos: vec4<f32>) -> Out {
  let p = vec2<i32>(pos.xy) * 2;
  let j = textureLoad(sJac, p, 0) + textureLoad(sJac, p + vec2<i32>(1, 0), 0)
        + textureLoad(sJac, p + vec2<i32>(0, 1), 0) + textureLoad(sJac, p + vec2<i32>(1, 1), 0);
  let f = textureLoad(sFoam, p, 0) + textureLoad(sFoam, p + vec2<i32>(1, 0), 0)
        + textureLoad(sFoam, p + vec2<i32>(0, 1), 0) + textureLoad(sFoam, p + vec2<i32>(1, 1), 0);
  return Out(j * 0.25, f * 0.25);
}
