/* Cubic B-spline weights (shared by the bicubic fetch in water and in the vertices). */
/* Direct form: (1−v)³, 3v³ − 6v² + 4, −3v³ + 3v² + 3v + 1, v³ (divided by 6) — without subtracting close numbers,
   weight error in float 1e-7 against 1.4e-6 for the difference form (checked in numpy). */
vec4 cubicW(float v){
  float v2 = v * v, v3 = v2 * v, u = 1.0 - v;
  return vec4(u * u * u, 3.0 * v3 - 6.0 * v2 + 4.0, -3.0 * v3 + 3.0 * v2 + 3.0 * v + 1.0, v3) / 6.0;
}
