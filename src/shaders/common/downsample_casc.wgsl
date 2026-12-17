/* Понижение мип-уровня в 2 раза сразу для четырёх текстур каскадов (box 2x2): замена generateMipmap WebGL. */
@group(0) @binding(0) var sDisp1: texture_2d<f32>;
@group(0) @binding(1) var sNrm1: texture_2d<f32>;
@group(0) @binding(2) var sDisp2: texture_2d<f32>;
@group(0) @binding(3) var sNrm2: texture_2d<f32>;
struct Out {
  @location(0) d1: vec4<f32>,
  @location(1) n1: vec4<f32>,
  @location(2) d2: vec4<f32>,
  @location(3) n2: vec4<f32>,
}
@fragment fn fs(@builtin(position) pos: vec4<f32>) -> Out {
  let p = vec2<i32>(pos.xy) * 2;
  let d1 = textureLoad(sDisp1, p, 0) + textureLoad(sDisp1, p + vec2<i32>(1, 0), 0)
         + textureLoad(sDisp1, p + vec2<i32>(0, 1), 0) + textureLoad(sDisp1, p + vec2<i32>(1, 1), 0);
  let n1 = textureLoad(sNrm1, p, 0) + textureLoad(sNrm1, p + vec2<i32>(1, 0), 0)
         + textureLoad(sNrm1, p + vec2<i32>(0, 1), 0) + textureLoad(sNrm1, p + vec2<i32>(1, 1), 0);
  let d2 = textureLoad(sDisp2, p, 0) + textureLoad(sDisp2, p + vec2<i32>(1, 0), 0)
         + textureLoad(sDisp2, p + vec2<i32>(0, 1), 0) + textureLoad(sDisp2, p + vec2<i32>(1, 1), 0);
  let n2 = textureLoad(sNrm2, p, 0) + textureLoad(sNrm2, p + vec2<i32>(1, 0), 0)
         + textureLoad(sNrm2, p + vec2<i32>(0, 1), 0) + textureLoad(sNrm2, p + vec2<i32>(1, 1), 0);
  return Out(d1 * 0.25, n1 * 0.25, d2 * 0.25, n2 * 0.25);
}
