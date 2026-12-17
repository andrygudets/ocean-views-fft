uniform vec3 uCam;
in vec3 vWorld;
uniform float uWire;
out vec4 frag;
void main(){
  if (uWire > 0.5){ frag = vec4(0.30, 0.25, 0.15, 1.0); return; }   /* режим сетки: линии дна приглушены, чтобы сетка воды читалась поверх них */
  float dist = length(uCam - vWorld);
  float fw = length(fwidth(vWorld.xz));   /* производные берём до любых ветвлений */
  /* вдали под водой дно уже скрыто толщей: сначала облегчённый расчёт, дальше только средний цвет */
  vec3 col = dist > 160.0 ? floorColorFar(vWorld, uSun)
                          : floorColor(vWorld, uSun, uTime, fw, FLOOR_BLUR_K * dist, dist > 90.0);
  vec3 dir = normalize(vWorld - uCam);
  if (uUnder > 0.5) col = underFog(col, dir, dist, uSun);   /* камера под водой: вместо пыли и тумана — толща */
  else {
    col = applyMist(col, uCam.y, vWorld.y, dist, uSun);
    col = applyFog(col, skyCol(normalize(vec3(dir.x, 0.02, dir.z)), uSun), dist, uSun);
  }
  frag = vec4(tone(col), 1.0);
}
