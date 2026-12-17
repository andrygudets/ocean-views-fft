layout(location = 0) in vec2 aUV;
uniform mat4 uVP;
uniform float uRadius, uL1, uL2, uJBreak, uBreak, uHs, uWindAng;
uniform sampler2D uDisp1, uDisp2, uNrm1, uNrm2;
out vec3 vWorld;
out vec2 vRest;
out float vBreak;
void main(){
  vec2 p0 = uRadius * aUV * abs(aUV);
  float s = 4.0 * uRadius * max(abs(aUV.x), abs(aUV.y)) / 250.0;     /* шаг сетки в этой точке */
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
