/* The way between a point in the air and a point in the water is broken at the flat surface between them. L — horizontal distance of the points, m, A, D — height of the one over the surface and depth of the
   other. Returns the horizontal part of the way in the air: Newton from below, 3 steps — within 4 mm (numpy) */
float bendAir(float L, float A, float D){
  float a = max(L / (1.0 + 0.75 * D / A), L - 1.134 * D);
  for (int i = 0; i < 3; i++){
    float q = sqrt(a * a + A * A), s = 0.75 * a / q, c = sqrt(1.0 - s * s), b = q * c;
    a -= (a - L + D * s / c) / (1.0 + 0.75 * D * A * A / (b * b * b));
  }
  return a;
}
/* Where a point on the other side of the water is seen: through a flat surface the ray to it is broken. A point is moved to the straight line of the eye, as far along it as the broken way is long. So the picture
   of the objects (webgl/three/adapter.js puts this chunk into the materials of the host) hides what is hidden indeed and shows what is seen, and a ray of the real water, tilted by the waves, meets a thing close
   to its own pixel. v — from the eye to the point, h — height of the eye above the plane, below 0 — the eye is in the water. A point on the side of the eye stays */
vec3 oceanBend(vec3 v, float h){
  float y = v.y + h;
  if (h > 0.0 ? y >= 0.0 : y <= 0.0) return v;
  float L = max(length(v.xz), 1e-4), A = h > 0.0 ? h : y, D = h > 0.0 ? -y : -h;   /* the parts of the height in the air and in the water */
  float a = bendAir(L, A, D), x = h > 0.0 ? a : L - a;
  vec3 e = vec3(v.xz * (x / L), -h).xzy;                    /* to the place on the surface */
  return e * (1.0 + length(vec2(L - x, y)) / length(e));
}
