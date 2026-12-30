/* Lamps of a host (common/scene/lamps.js): the light of each at a point. The lamp and the point may each be in the air or in the water; between the two the light goes through flat water, broken at it.
   Needs sea.kdT (common/lighting.wgsl) and common/bend.wgsl */
/* Three lists of them (common/scene/lamps.js): from 0 on those that shine now, from LAMPS_MAX on those that flash too, at their full power, for the question whether something is seen, from 2·LAMPS_MAX on those in whose light the water glows: lampFrom — which of them a shader counts by.
   P — xyz, m; range for all that is matte; C — colour × power, a — depth of the lamp under the water, m, below 0 — in the air; G — range of its glint on the water */
@group(0) @binding(AUTO) var<uniform> lampsNow: LampsNow;
var<private> lampFrom: i32 = 0;
fn lampN() -> i32 { return sea.lampN[lampFrom / LAMPS_MAX]; }
fn lampP(i: i32) -> vec4f { return lampsNow.P[i + lampFrom]; }
fn lampC(i: i32) -> vec4f { return lampsNow.C[i + lampFrom]; }
fn lampG(i: i32) -> f32 { return sea.lampG[(i + lampFrom) >> 2][i & 3]; }


/* The window that brings the light to zero at the range R without an edge; d — the way of the light, m */
fn lampWin(d: f32, R: f32) -> f32 {
  var x = d / R;
  x *= x;
  x = max(1.0 - x * x, 0.0);
  return x * x;
}
/* Lamp i at point p without the window: irradiance on a plane that faces the light. z — depth of p under the water, m; 0 or below — in the air. At the surface itself the caller tells its side by the sign, ±1e-3.
   x — the horizontal part of the broken way in the air, lampBend: who has it already does not count it twice; l — unit direction from p to where the light comes from, d — the way of the light, m */
fn lampRayBy(i: i32, p: vec3f, z: f32, x: f32, l: ptr<function, vec3f>, d: ptr<function, f32>) -> vec3f {
  let v = lampP(i).xyz - p; var C = lampC(i).rgb;
  let a = lampC(i).a;
  let wet = a > 0.0;
  if (wet == (z > 0.0)){
    (*d) = max(length(v), 0.01);
    (*l) = v / (*d);
    C /= (*d) * (*d);
    return select(C, C * exp(-sea.kdT * (*d)), wet);
  }
  /* Broken way. A bundle of rays leaves the lamp at the angle t1 and comes at the angle t2, n1·sin t1 = n2·sin t2, and lands on a ring of the radius L: E = C·sin t1 / (L·cos t2·dL/dt1), less what the surface mirrors */
  let A = max(select(-a, -z, wet), 0.01); let D = max(select(z, a, wet), 0.01); let L = length(v.xz);
  let y = L - x; let la = sqrt(x * x + A * A); let lw = sqrt(y * y + D * D);   /* ways in the air and in the water */
  let sa = x / la; let ca = A / la; let sw = 0.75 * sa; let cw = sqrt(1.0 - sw * sw);
  let rs = (0.75 * ca - cw) / (0.75 * ca + cw); let rp = (ca - 0.75 * cw) / (ca + 0.75 * cw); let T = 1.0 - 0.5 * (rs * rs + rp * rp);   /* exact Fresnel, unpolarised */
  let h1 = select(A, D, wet); let h2 = select(D, A, wet); let c1 = select(ca, cw, wet); let c2 = select(cw, ca, wet); let k = select(0.75, 1.0 / 0.75, wet);   /* 1 — at the lamp, 2 — at p, k = n1 / n2 */
  let g = select(1.0 / (h1 + h2 * k), (select(sa, sw, wet)) / L, L > 0.01);
  let u = v.xz / max(L, 1e-4);
  (*l) = select(vec3f(u * y, D).xzy / lw, vec3f(u * x, -A).xzy / la, wet);
  (*d) = la + lw;
  return C * exp(-sea.kdT * lw) * (T * g / (c2 * (h1 / (c1 * c1) + h2 / (c2 * c2) * k * c1 / c2)));
}
/* 0 — both are on one side of the water, nothing is broken */
fn lampBend(i: i32, p: vec3f, z: f32) -> f32 {
  let a = lampC(i).a;
  let wet = a > 0.0;
  if (wet == (z > 0.0)) { return 0.0; } return bendAir(length(lampP(i).xz - p.xz), max(select(-a, -z, wet), 0.01), max(select(z, a, wet), 0.01));
}
fn lampRay(i: i32, p: vec3f, z: f32, l: ptr<function, vec3f>, d: ptr<function, f32>) -> vec3f { return lampRayBy(i, p, z, lampBend(i, p, z), l, d); }
/* The light of lamp i for what is matte: with the window of its range */
fn lampTo(i: i32, p: vec3f, z: f32, l: ptr<function, vec3f>) -> vec3f {
  var d: f32;
  let E = lampRay(i, p, z, l, &d);
  return E * lampWin(d, lampP(i).w);
}
/* The light of all the lamps on a matte facet with the normal n at point p, z metres under the water: irradiance. Its radiance is albedo·E·0.31831, as that of the light of the sun */
fn lampsMatte(p: vec3f, n: vec3f, z: f32) -> vec3f {
  var E = vec3f(0.0); var l: vec3f;
  for (var i = 0; i < lampN(); i++){
    let e = lampTo(i, p, z, &l);
    E += e * max(dot(n, l), 0.0);
  }
  return E;
}
