uniform vec3 uF, uR, uU, uCam;
in vec2 vUV;
out vec4 frag;
void main(){
  vec3 d = normalize(uF + uR * vUV.x + uU * vUV.y);
  if (rayStartsUnder(d)){ frag = vec4(tone(underColor(d, uSun)), 1.0); return; }   /* the ray starts under water: the background is the water body */
  vec3 c = skyCol(vec3(d.x, max(d.y, 0.0), d.z), uSun);
  c = mix(c, fogColor(uSun), uFog * mix(1.0, 0.3, smoothstep(0.0, 0.4, d.y)));   /* fog covers the horizon */
  if (uMist > 0.0){
    float tauM = 0.015 * uMist * 4.0 * exp(-max(uCam.y, 0.0) / 4.0) / max(d.y, 0.02);   /* haze at the horizon */
    c = mix(c, mistColor(uSun), 1.0 - exp(-tauM));
  }
  /* A downward ray that missed the water goes through the water body (the lens is partly under a wave): the water colour instead of the sky.
     A narrow band at the horizon stays sky: there the water mesh ends at the far radius. */
  if (d.y < -0.03) c = mix(c, underColor(d, uSun), smoothstep(0.03, 0.08, -d.y));   /* above that the weight is 0 */
  frag = vec4(tone(c), 1.0);
}
