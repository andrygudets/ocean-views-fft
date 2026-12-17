/* Наложение тумана брызг из половинного разрешения на кадр: билинейная выборка,
   смешивание ONE, ONE_MINUS_SRC_ALPHA. Вершинный шейдер — vsFar (fullscreen.wgsl). */
@group(0) @binding(0) var samp: sampler;
@group(0) @binding(1) var uFog: texture_2d<f32>;
@fragment fn fs(in: FSIn) -> @location(0) vec4<f32> {
  return textureSampleLevel(uFog, samp, vec2<f32>(in.uv.x, -in.uv.y) * 0.5 + 0.5, 0.0);
}
