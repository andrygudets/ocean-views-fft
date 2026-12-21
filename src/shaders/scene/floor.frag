uniform vec3 uCam;
in vec3 vWorld;
uniform float uWire;
out vec4 frag;
void main(){
  if (uWire > 0.5){ frag = vec4(0.30, 0.25, 0.15, 1.0); return; }   /* режим сетки: линии дна приглушены, чтобы сетка воды читалась поверх них */
  float dist = length(uCam - vWorld);
  float fw = length(fwidth(vWorld.xz));   /* производные берём до любых ветвлений */
  /* вдали под водой дно уже скрыто толщей: сначала облегчённый расчёт, дальше только средний цвет */
  vec3 col;
  if (dist > 160.0) col = floorColorFar(vWorld, uSun);
  else {
    FloorPt f = floorAt(vWorld.xz, fw);   /* высота вершин интерполирована: точная — из плитки дна */
    col = floorColor(f, vWorld.xz, uSun, uTime, fw, FLOOR_BLUR_K * dist, dist > 90.0);
  }
  vec3 dir = normalize(vWorld - uCam);
  if (rayStartsUnder(dir)) col = underFog(col, dir, dist, uSun);   /* луч начинается под водой: вместо пыли и тумана — толща */
  else {
    if (uMist > 0.0) col = applyMist(col, uCam.y, vWorld.y, dist, uSun);   /* пыли нет — не считается */
    /* цвет дымки — как у воды (water.frag): горизонт в сторону взгляда, у надира — без азимута и без солнца */
    float lhD = length(dir.xz);
    vec2 sAz = normalize(uSun.xz + 1e-4);
    vec3 hazeC = skyCol(vec3(-sAz.y, 0.0, sAz.x), uSun);
    if (lhD > 1e-5) hazeC = mix(hazeC, skyCol(normalize(vec3(dir.x / lhD, 0.02, dir.z / lhD)), uSun), smoothstep(0.05, 0.25, lhD));
    col = applyFog(col, hazeC, dist, uSun);
  }
  frag = vec4(tone(col), 1.0);
}
