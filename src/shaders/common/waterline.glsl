uniform sampler2D uWaterline;       /* линия воды на ближней плоскости (scene/waterline.frag): высота над водой, м */
uniform vec3 uCamF;                 /* направление взгляда камеры (единичное) */
uniform vec3 uCamR, uCamU;          /* полуширина и полувысота кадра на расстоянии 1 вдоль uCamF */
uniform float uNearSurf;            /* 1 — ближняя плоскость может задеть воду: сторону решает каждый пиксель */

/* Начинается ли луч взгляда rd (единичный, из камеры) под водой. Луч начинается на ближней плоскости
   объектива; под водой она или над водой, посчитано один раз за кадр на сетке точек этой плоскости
   (scene/waterline.frag), здесь — билинейно с весами во float по точке кадра, куда идёт луч. Одно правило
   для воды, неба, дна и тумана брызг: объектив, пересекающий воду, делится по одной линии во всех проходах.
   Когда ближняя плоскость заведомо не задевает воду (uNearSurf = 0), решает признак «камера под водой»
   по зонду (uUnder). Только texelFetch: можно звать в ветвлении. */
bool rayStartsUnder(vec3 rd){
  if (uNearSurf < 0.5) return uUnder > 0.5;
  float f = max(dot(rd, uCamF), 1e-3);
  vec2 ndc = vec2(dot(rd, uCamR) / dot(uCamR, uCamR), dot(rd, uCamU) / dot(uCamU, uCamU)) / f;
  ivec2 n = textureSize(uWaterline, 0);
  vec2 x = clamp((ndc * 0.5 + 0.5) * vec2(n) - 0.5, vec2(0.0), vec2(n - 1));
  vec2 i = floor(x), fr = x - i;
  ivec2 a = ivec2(i), b = min(a + 1, n - 1);
  float t00 = texelFetch(uWaterline, a, 0).r, t10 = texelFetch(uWaterline, ivec2(b.x, a.y), 0).r;
  float t01 = texelFetch(uWaterline, ivec2(a.x, b.y), 0).r, t11 = texelFetch(uWaterline, b, 0).r;
  return mix(mix(t00, t10, fr.x), mix(t01, t11, fr.x), fr.y) < 0.0;
}
