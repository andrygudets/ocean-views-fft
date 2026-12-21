uniform sampler2D uDisp1, uDisp2;   /* смещение поверхности двух каскадов */
uniform sampler2D uJac;             /* составляющие сглаженного якобиана (A, B, C): маска обрушения для козырька */
uniform float uL1, uL2;             /* размеры каскадов, м */
uniform float uJT, uBreak, uHs;     /* порог рождения пены по якобиану, ползунок «Обрушение гребней», Hs, м */

/* Билинейная выборка уровня 0 с весами во float: 4 texelFetch, повтор плитки по mod. Аппаратный фильтр
   считает веса в фиксированной точке (~1/256 клетки), а соседние точки ближней плоскости отстоят на
   миллиметры: высота воды менялась бы скачками, и линия воды на объективе шла бы ступеньками
   (так же water.vert, bilinFetch). */
vec4 bilinF(sampler2D tex, vec2 uv){
  ivec2 n = textureSize(tex, 0);
  vec2 sz = vec2(n);
  vec2 x = uv * sz - 0.5;
  vec2 i = floor(x), f = x - i;
  ivec2 a = ivec2(i) & (n - 1), b = (ivec2(i) + 1) & (n - 1);   /* сторона — степень двойки: повтор маской */
  vec4 t00 = texelFetch(tex, a, 0), t10 = texelFetch(tex, ivec2(b.x, a.y), 0);
  vec4 t01 = texelFetch(tex, ivec2(a.x, b.y), 0), t11 = texelFetch(tex, b, 0);
  return mix(mix(t00, t10, f.x), mix(t01, t11, f.x), f.y);
}

/* Сдвиг козырька в точке покоя q при высоте волн h над уровнем — та же формула, что в water.vert
   (без ограничения сжатия по соседним вершинам). */
float lipAtQ(vec2 q, float h){
  vec3 jc = bilinF(uJac, q / uL1).xyz;
  float b = 1.0 - smoothstep(uJT - 0.15, uJT + 0.02, (1.0 - jc.x) * (1.0 - jc.y) - jc.z * jc.z);
  float hp = clamp(h / (0.5 * uHs + 0.3), 0.0, 1.5);
  return uBreak * b * hp * hp * (0.25 * uHs + 0.2);
}

/* Высота нарисованной воды над мировой точкой P (xz), wd — направление ветра: точка покоя q, из которой
   смещение волн и козырёк приводят в P, — три шага q = P − смещение(q).xz − wd · козырёк(q) (одного шага
   мало на крутом гребне, где смещение меняется на метры); высота — смещение волн минус опускание
   козырьком, как в water.vert. Только texelFetch: можно звать в ветвлении. */
float waterHeightAt(vec2 P, vec2 wd){
  vec2 q = P;
  for (int i = 0; i < 3; i++){
    vec3 d = bilinF(uDisp1, q / uL1).xyz + bilinF(uDisp2, q / uL2).xyz;
    q = P - d.xz - wd * lipAtQ(q, d.y);
  }
  vec3 d = bilinF(uDisp1, q / uL1).xyz + bilinF(uDisp2, q / uL2).xyz;
  float lip = lipAtQ(q, d.y);
  return d.y - 0.25 * lip * clamp(d.y / (0.5 * uHs + 0.3), 0.0, 1.5);
}
