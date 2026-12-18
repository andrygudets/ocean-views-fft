/* Поле шлейфов водяной пыли: R — плотность, G — возраст в секундах.
   При исправной линейной фильтрации читается textureLod; если формат её не фильтрует, шейдер
   берёт 4 соседних текселя сам (повтор плитки — по mod размера). Запасной 8-битный формат
   хранит плотность / 4 и возраст / 10 в 0..1: распаковка после выборки. */
uniform float uPlumeManual;   /* 1 — ручная билинейная выборка */
uniform float uPlumeEnc;      /* 1 — запасной 8-битный формат: плотность / 4, возраст / 10 */

vec2 plumeDecode(vec2 v){
  return uPlumeEnc > 0.5 ? v * vec2(4.0, 10.0) : v;
}
vec2 plumeTexel(sampler2D tex, ivec2 ij){
  ivec2 n = textureSize(tex, 0);
  return texelFetch(tex, ivec2(mod(vec2(ij), vec2(n))), 0).rg;
}
vec2 plumeRaw(sampler2D tex, vec2 uv){
  if (uPlumeManual > 0.5){
    ivec2 n = textureSize(tex, 0);
    vec2 x = uv * vec2(n) - 0.5;
    vec2 fl = floor(x), f = x - fl;
    ivec2 i = ivec2(fl);
    vec2 t00 = plumeTexel(tex, i);
    vec2 t10 = plumeTexel(tex, i + ivec2(1, 0));
    vec2 t01 = plumeTexel(tex, i + ivec2(0, 1));
    vec2 t11 = plumeTexel(tex, i + ivec2(1, 1));
    return mix(mix(t00, t10, f.x), mix(t01, t11, f.x), f.y);
  }
  return textureLod(tex, uv, 0.0).rg;
}
vec2 plumeSample(sampler2D tex, vec2 uv){
  return plumeDecode(plumeRaw(tex, uv));
}
