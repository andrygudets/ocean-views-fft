uniform vec3 uCam;
in vec3 vWorld;
uniform float uWire;
out vec4 frag;
void main(){
  if (uWire > 0.5){ frag = vec4(0.30, 0.25, 0.15, 1.0); return; }   /* режим сетки: линии дна приглушены, чтобы сетка воды читалась поверх них */
  vec3 col = floorColor(vWorld, uSun, uTime, length(fwidth(vWorld.xz)));
  float dist = length(uCam - vWorld);
  vec3 dir = normalize(vWorld - uCam);
  if (uUnder > 0.5) col = underFog(col, dir, dist, uSun);   /* камера под водой: вместо пыли и тумана — толща */
  else {
    col = applyMist(col, uCam.y, vWorld.y, dist, uSun);
    col = applyFog(col, skyCol(normalize(vec3(dir.x, 0.02, dir.z)), uSun), dist, uSun);
  }
  frag = vec4(tone(col), 1.0);
}
