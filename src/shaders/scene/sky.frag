uniform vec3 uF, uR, uU, uCam;
in vec2 vUV;
out vec4 frag;
void main(){
  vec3 d = normalize(uF + uR * vUV.x + uU * vUV.y);
  vec3 c = skyCol(vec3(d.x, max(d.y, 0.0), d.z), uSun);
  c = mix(c, fogColor(uSun), uFog * mix(1.0, 0.3, smoothstep(0.0, 0.4, d.y)));   /* туман закрывает горизонт */
  float tauM = 0.015 * uMist * 4.0 * exp(-max(uCam.y, 0.0) / 4.0) / max(d.y, 0.02);   /* пыль у горизонта */
  c = mix(c, mistColor(uSun), 1.0 - exp(-tauM));
  frag = vec4(tone(c), 1.0);
}
