/* Зонд поверхности под лодкой: пиксель 0 — смещение, пиксель 1 — наклоны, пиксель 2 — высота над камерой. */
@group(1) @binding(0) var samp: sampler;
@group(1) @binding(1) var uDisp1: texture_2d<f32>;
@group(1) @binding(2) var uNrm1: texture_2d<f32>;
@group(1) @binding(3) var uDisp2: texture_2d<f32>;
@group(1) @binding(4) var uNrm2: texture_2d<f32>;

/* Смещение поверхности (сумма двух каскадов, mip-уровень 0) в точке покоя q */
fn dispAt(q: vec2<f32>) -> vec3<f32> {
  return textureSampleLevel(uDisp1, samp, q / G.b0.x, 0.0).xyz + textureSampleLevel(uDisp2, samp, q / G.b0.y, 0.0).xyz;
}
@fragment fn fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
  let uv1 = G.b6.xy / G.b0.x;
  let uv2 = G.b6.xy / G.b0.y;
  let px = i32(pos.x);
  if (px == 0) {
    /* мелкий каскад с mip-уровня 5 (~12,5 м): корпус усредняет волны, лодка чувствует только волны длиннее корпуса */
    return vec4<f32>(textureSampleLevel(uDisp1, samp, uv1, 0.0).xyz + textureSampleLevel(uDisp2, samp, uv2, 5.0).xyz, 1.0);
  } else if (px == 1) {
    let n1 = textureSampleLevel(uNrm1, samp, uv1, 0.0);
    let n2 = textureSampleLevel(uNrm2, samp, uv2, 5.0);
    return vec4<f32>(n1.xy + n2.xy, 0.0, 1.0);
  } else {
    /* высота поверхности над камерой: текстуры заданы по точкам покоя, точка над мировой точкой P —
       из точки покоя q = P - D(q).xz; одно уточнение */
    let camP = G.b6.zw;
    let q = camP - dispAt(camP).xz;
    return vec4<f32>(dispAt(q).y, 0.0, 0.0, 1.0);
  }
}
