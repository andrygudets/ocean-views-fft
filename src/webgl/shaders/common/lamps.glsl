/* Lamps of a host (common/scene/lamps.js): the light of each at a point. The lamp and the point may each be in the air or in the water; between the two the light goes through flat water, broken at it.
   Needs uKdT (common/lighting.glsl) and common/bend.glsl */
uniform int uLampN;
uniform vec4 uLampP[8];      /* place, local, m; range, m. 8 — LAMPS_MAX */
uniform vec4 uLampC[8];      /* color · power; depth of the lamp under the water, m, below 0 — its height over it */
uniform float uLampG[8];     /* range of its glint on the water, m */
/* The window that brings the light to zero at the range R without an edge; d — the way of the light, m */
float lampWin(float d, float R){
  float x = d / R;
  x *= x;
  x = max(1.0 - x * x, 0.0);
  return x * x;
}
/* Lamp i at point p without the window: irradiance on a plane that faces the light. z — depth of p under the water, m; 0 or below — in the air. At the surface itself the caller tells its side by the sign, ±1e-3.
   x — the horizontal part of the broken way in the air, lampBend: who has it already does not count it twice; l — unit direction from p to where the light comes from, d — the way of the light, m */
vec3 lampRayBy(int i, vec3 p, float z, float x, out vec3 l, out float d){
  vec3 v = uLampP[i].xyz - p, C = uLampC[i].rgb;
  float a = uLampC[i].a;
  bool wet = a > 0.0;
  if (wet == (z > 0.0)){
    d = max(length(v), 0.01);
    l = v / d;
    C /= d * d;
    return wet ? C * exp(-uKdT * d) : C;
  }
  /* Broken way. A bundle of rays leaves the lamp at the angle t1 and comes at the angle t2, n1·sin t1 = n2·sin t2, and lands on a ring of the radius L: E = C·sin t1 / (L·cos t2·dL/dt1), less what the surface mirrors */
  float A = max(wet ? -z : -a, 0.01), D = max(wet ? a : z, 0.01), L = length(v.xz);
  float y = L - x, la = sqrt(x * x + A * A), lw = sqrt(y * y + D * D);   /* ways in the air and in the water */
  float sa = x / la, ca = A / la, sw = 0.75 * sa, cw = sqrt(1.0 - sw * sw);
  float rs = (0.75 * ca - cw) / (0.75 * ca + cw), rp = (ca - 0.75 * cw) / (ca + 0.75 * cw), T = 1.0 - 0.5 * (rs * rs + rp * rp);   /* exact Fresnel, unpolarised */
  float h1 = wet ? D : A, h2 = wet ? A : D, c1 = wet ? cw : ca, c2 = wet ? ca : cw, k = wet ? 1.0 / 0.75 : 0.75;   /* 1 — at the lamp, 2 — at p, k = n1 / n2 */
  float g = L > 0.01 ? (wet ? sw : sa) / L : 1.0 / (h1 + h2 * k);
  vec2 u = v.xz / max(L, 1e-4);
  l = wet ? vec3(u * x, -A).xzy / la : vec3(u * y, D).xzy / lw;
  d = la + lw;
  return C * exp(-uKdT * lw) * (T * g / (c2 * (h1 / (c1 * c1) + h2 / (c2 * c2) * k * c1 / c2)));
}
/* 0 — both are on one side of the water, nothing is broken */
float lampBend(int i, vec3 p, float z){
  float a = uLampC[i].a;
  bool wet = a > 0.0;
  return wet == (z > 0.0) ? 0.0 : bendAir(length(uLampP[i].xz - p.xz), max(wet ? -z : -a, 0.01), max(wet ? a : z, 0.01));
}
vec3 lampRay(int i, vec3 p, float z, out vec3 l, out float d){ return lampRayBy(i, p, z, lampBend(i, p, z), l, d); }
/* The light of lamp i for what is matte: with the window of its range */
vec3 lampTo(int i, vec3 p, float z, out vec3 l){
  float d;
  vec3 E = lampRay(i, p, z, l, d);
  return E * lampWin(d, uLampP[i].w);
}
/* The light of all the lamps on a matte facet with the normal n at point p, z metres under the water: irradiance. Its radiance is albedo·E·0.31831, as that of the light of the sun */
vec3 lampsMatte(vec3 p, vec3 n, float z){
  vec3 E = vec3(0.0), l;
  for (int i = 0; i < uLampN; i++){
    vec3 e = lampTo(i, p, z, l);
    E += e * max(dot(n, l), 0.0);
  }
  return E;
}
/* By what the colour of an object of the host, as three.js has lit it, is to be multiplied at point p, z metres under the water (0 and below — in the air). The materials of three.js know nothing of the water: the
   sky and the sun count there as in the air, and a lamp straight, power/d²·window, d² not below 0.01. white — brightness of a white matte surface in the light of the sky and the sun in the air (uWhiteA, whites()
   in webgl/scene/render.js), fade — what is left of it at p. The answer is the brightness of that surface in the true light over what three.js counts for it, by channels: exact where one light prevails.
   Without a lamp it is fade */
vec3 lampsReal(vec3 p, float z, vec3 white, vec3 fade){
  vec3 three = white, E = white * fade, l;
  for (int i = 0; i < uLampN; i++){
    vec3 v = uLampP[i].xyz - p;
    float R = uLampP[i].w, d2 = max(dot(v, v), 1e-4);
    if (d2 >= R * R) continue;   /* both windows are closed: no way of the light is shorter than the straight one */
    three += uLampC[i].rgb * (0.31831 * lampWin(sqrt(d2), R) / max(d2, 0.01));
    E += lampTo(i, p, z, l) * (0.31831 * min(d2 / 0.01, 1.0));   /* the same limit near the lamp: at its lens the answer is 1, and the glow of the lens stays */
  }
  return E / max(three, vec3(1e-7));
}
