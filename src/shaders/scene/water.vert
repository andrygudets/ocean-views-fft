layout(location = 0) in vec2 aPos;          /* целые координаты узла сетки уровня */
uniform mat4 uVP;
uniform float uL1, uL2, uJBreak, uBreak, uHs, uWindAng;
uniform float uCell, uHalf, uMorph;          /* клетка уровня, м; полсетки в клетках; 1 — сглаживать к следующему уровню */
uniform vec2 uCentre, uCamXZ;                /* центр уровня на решётке двойной клетки; камера в плоскости xz */
uniform sampler2D uDisp1, uDisp2, uNrm1, uNrm2;
out vec3 vWorld;
out vec2 vRest;
out float vBreak;
void main(){
  vec2 p = uCentre + aPos * uCell;                              /* узел на мировой решётке */
  float H = uHalf * uCell;
  float dC = max(abs(p.x - uCamXZ.x), abs(p.y - uCamXZ.y));    /* расстояние Чебышёва до камеры */
  float al = uMorph * smoothstep(0.65 * H, H - 6.0 * uCell, dC);
  vec2 odd = fract(aPos * 0.5) * 2.0;                           /* 1 для нечётного узла, 0 для чётного */
  vec2 p0 = p - odd * uCell * al;                               /* нечётные узлы съезжают на решётку следующего уровня */
  float s = uCell * (1.0 + al);                                 /* шаг выборки растёт вместе со съездом */
  float lod1 = log2(max(s / (uL1 / 256.0), 1.0));
  float lod2 = log2(max(s / (uL2 / 256.0), 1.0));
  vec4 d1 = textureLod(uDisp1, p0 / uL1, lod1), d2 = textureLod(uDisp2, p0 / uL2, lod2);
  vec4 n1 = textureLod(uNrm1,  p0 / uL1, lod1), n2 = textureLod(uNrm2,  p0 / uL2, lod2);
  vec3 d = d1.xyz + d2.xyz;

  /* Обрушение (барашек): где гребень схлопывается, верхушка уходит вперёд по ходу волны.
     Сдвиг ~ квадрату высоты над средним уровнем: двигается только верх, склон нависает. */
  float lodJ = max(lod2, LODJ);                      /* рябь гребень не обрушивает */
  vec4 m2 = textureLod(uNrm2, p0 / uL2, lodJ);
  float c = d1.w + textureLod(uDisp2, p0 / uL2, lodJ).w;
  float J = (1.0 - (n1.z + m2.z)) * (1.0 - (n1.w + m2.w)) - c * c;
  float b = 1.0 - smoothstep(uJBreak - 0.15, uJBreak + 0.02, J);
  float hp = clamp(d.y / (0.5 * uHs + 0.3), 0.0, 1.5);
  float lip = uBreak * b * hp * hp * (0.25 * uHs + 0.2);
  vec2 wd = vec2(cos(uWindAng), sin(uWindAng));

  vWorld = vec3(p0.x + d.x + wd.x * lip, d.y - 0.25 * lip * hp, p0.y + d.z + wd.y * lip);
  vRest = p0;
  vBreak = uBreak * b;
  gl_Position = uVP * vec4(vWorld, 1.0);
}
