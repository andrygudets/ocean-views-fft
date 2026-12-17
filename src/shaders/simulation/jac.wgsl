/* Составляющие сглаженного якобиана (A, B, C) двух каскадов на плитке крупного каскада. */
struct JacP { a: vec4<f32> };   /* uL1, uL2, 0, 0 */
@group(0) @binding(0) var<uniform> P: JacP;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var uDisp1: texture_2d<f32>;
@group(0) @binding(3) var uNrm1: texture_2d<f32>;
@group(0) @binding(4) var uDisp2: texture_2d<f32>;
@group(0) @binding(5) var uNrm2: texture_2d<f32>;

/* Составляющие сглаженного якобиана J = (1 - A)(1 - B) - C^2 на плитке крупного каскада, раз за кадр:
   A = λJxx, B = λJzz, C = λJxz, сумма двух каскадов. Центры клеток совпадают с клетками крупного каскада,
   его часть берётся точно; мелкий каскад — с mip-уровня LODJ в той же точке мира (рябь не в счёт).
   Хранятся составляющие, а не сам J: интерполяция J сажала бы его минимумы на сетку клеток (~3,9 м),
   и маска вершины гребня в foam.frag привязывала бы рождение пены к правильной решётке. */
@fragment fn fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
  let ij = vec2<i32>(vec2<i32>(pos.xy));
  let sz = vec2<f32>(textureDimensions(uNrm1, 0));
  let u2 = pos.xy / sz * (P.a.x / P.a.y);
  let n1 = textureLoad(uNrm1, ij, 0);
  let n2 = textureSampleLevel(uNrm2, samp, u2, LODJ);
  let c = textureLoad(uDisp1, ij, 0).w + textureSampleLevel(uDisp2, samp, u2, LODJ).w;
  return vec4<f32>(n1.z + n2.z, n1.w + n2.w, c, 0.0);
}
