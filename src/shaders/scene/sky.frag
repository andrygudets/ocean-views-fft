uniform vec3 uF, uR, uU, uCam;
in vec2 vUV;
out vec4 frag;
void main(){
  vec3 d = normalize(uF + uR * vUV.x + uU * vUV.y);
  if (rayStartsUnder(d)){ frag = vec4(tone(underColor(d, uSun)), 1.0); return; }   /* луч начинается под водой: фон — толща воды */
  vec3 c = skyCol(vec3(d.x, max(d.y, 0.0), d.z), uSun);
  c = mix(c, fogColor(uSun), uFog * mix(1.0, 0.3, smoothstep(0.0, 0.4, d.y)));   /* туман закрывает горизонт */
  if (uMist > 0.0){
    float tauM = 0.015 * uMist * 4.0 * exp(-max(uCam.y, 0.0) / 4.0) / max(d.y, 0.02);   /* пыль у горизонта */
    c = mix(c, mistColor(uSun), 1.0 - exp(-tauM));
  }
  /* Луч вниз, не встретивший воду, идёт в толще (объектив частично под волной): цвет толщи вместо неба.
     Узкая полоса у горизонта остаётся небом: там сетка воды кончается на дальнем радиусе. */
  if (d.y < -0.03) c = mix(c, underColor(d, uSun), smoothstep(0.03, 0.08, -d.y));   /* выше вес равен 0 */
  frag = vec4(tone(c), 1.0);
}
