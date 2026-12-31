/* The way between a point in the air and a point in the water is broken at the flat surface between them. L — horizontal distance of the points, m, A, D — height of the one over the surface and depth of the
   other. Returns the horizontal part of the way in the air: Newton from below, 3 steps — within 4 mm (numpy) */
float bendAir(float L, float A, float D){
  float a = max(L / (1.0 + 0.75 * D / A), L - 1.134 * D);
  for (int i = 0; i < 3; i++){
    float i1 = inversesqrt(0.4375 * a * a + A * A);   /* the sine over the cosine in the water is 0.75·a times this, so one root does for both. 0.4375 = 1 − 0.75² */
    a -= (a - L + 0.75 * D * a * i1) / (1.0 + 0.75 * D * A * A * i1 * i1 * i1);
  }
  return a;
}
/* Where a point on the other side of the water is seen: through a flat surface the ray to it is broken. A point is moved to the straight line of the eye, as far along it as the broken way is long. So the picture
   of the objects (webgl/three/adapter.js puts this chunk into the materials of the host) hides what is hidden indeed and shows what is seen, and a ray of the real water, tilted by the waves, meets a thing close
   to its own pixel. v — from the eye to the point, h — height of the eye above the plane, below 0 — the eye is in the water. A point on the side of the eye stays */
vec4 oceanBent(vec3 v, float h){   /* w — how far from the eye it is seen, m */
  float y = v.y + h;
  if (h > 0.0 ? y >= 0.0 : y <= 0.0) return vec4(v, length(v));
  float L = max(length(v.xz), 1e-4), A = h > 0.0 ? h : y, D = h > 0.0 ? -y : -h;   /* the parts of the height in the air and in the water */
  float a = bendAir(L, A, D), x = h > 0.0 ? a : L - a;
  vec3 e = vec3(v.xz * (x / L), -h).xzy;                    /* to the place on the surface */
  float e1 = length(e), e2 = length(vec2(L - x, y));        /* from it on */
  return vec4(e * (1.0 + e2 / e1), e1 + e2);
}
vec3 oceanBend(vec3 v, float h){ return oceanBent(v, h).xyz; }
