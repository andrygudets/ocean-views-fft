layout(location = 0) in vec2 aPos;          /* (u, v) в [0,1]: азимут и угол под горизонтом в координатах камеры */
uniform mat4 uVP;
uniform float uYaw0, uPhi, uPsiLo, uPsiHi, uHm;
uniform vec2 uEyeXZ, uGrid;                  /* вершина веера в плоскости xz, чуть позади камеры; (RAD_COLS, RAD_ROWS) */
out vec3 vWorld;
void main(){
  float az  = uYaw0 + (aPos.x - 0.5) * 2.0 * uPhi;
  float psi = mix(uPsiHi, uPsiLo, aPos.y);                          /* v = 0 — ближний край, v = 1 — дальний */
  float sp = sin(psi), cp = cos(psi);
  float r = uHm * cp / max(sp, 1e-4);                               /* расстояние от точки под камерой */
  vec2 p0 = uEyeXZ + r * vec2(cos(az), sin(az));
  vWorld = vec3(p0.x, floorHc(p0, 0.0), p0.y);
  gl_Position = uVP * vec4(vWorld, 1.0);
}
