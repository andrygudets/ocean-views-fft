/* The way between a point in the air and a point in the water is broken at the flat surface between them. L — horizontal distance of the points, m, A, D — height of the one over the surface and depth of the
   other. Returns the horizontal part of the way in the air: Newton from below, 3 steps — within 4 mm (numpy) */
fn bendAir(L: f32, A: f32, D: f32) -> f32 {
  var a = max(L / (1.0 + 0.75 * D / A), L - 1.134 * D);
  for (var i = 0; i < 3; i++){
    let q = sqrt(a * a + A * A); let s = 0.75 * a / q; let c = sqrt(1.0 - s * s); let b = q * c;
    a -= (a - L + D * s / c) / (1.0 + 0.75 * D * A * A / (b * b * b));
  }
  return a;
}
/* Where a point on the other side of the water is seen: through a flat surface the ray to it is broken. A point is moved to the straight line of the eye, as far along it as the broken way is long. So the picture
   of the objects (webgl/three/adapter.js puts this chunk into the materials of the host) hides what is hidden indeed and shows what is seen, and a ray of the real water, tilted by the waves, meets a thing close
   to its own pixel. v — from the eye to the point, h — height of the eye above the plane, below 0 — the eye is in the water. A point on the side of the eye stays */
fn oceanBend(v: vec3f, h: f32) -> vec3f {
  let y = v.y + h;
  if (select(y <= 0.0, y >= 0.0, h > 0.0)) { return v; }
  let L = max(length(v.xz), 1e-4); let A = select(y, h, h > 0.0); let D = select(-h, -y, h > 0.0);   /* the parts of the height in the air and in the water */
  let a = bendAir(L, A, D); let x = select(L - a, a, h > 0.0);
  let e = vec3f(v.xz * (x / L), -h).xzy;                    /* to the place on the surface */
  return e * (1.0 + length(vec2f(L - x, y)) / length(e));
}
