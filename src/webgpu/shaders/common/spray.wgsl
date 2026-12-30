/* Density of the flying spray, the plumes: one law for the fog that is drawn (scene/sprayfog.frag) and for what is seen through it (scene/nodes.wgsl, scene/objsee.frag). Needs common/plume.wgsl */

const SIGMA: f32 = 0.6;                /* attenuation per unit density, 1/m */
const SPRAY_FAR: f32 = 130.0; const SPRAY_FADE0: f32 = 80.0;   /* ray limit and start of the density fade, m */
const SPRAY_STEPS: i32 = 10;             /* trace steps of the fog; with 16 the picture differs by 7 of 255 at most, on patches of ten pixels */

/* Height of the water under the plumes: the coarse and middle cascades, h1 and h2 — textures with the height in G; step — of the ray, m */
fn waterH(heights: texture_2d_array<f32>, xz: vec2f, step: f32) -> f32 {
  let l = log2(max(step * 256.0 / vec2f(TILE1_M, TILE2_M), vec2f(1.0)));
  return textureSampleLevel(heights, wrapS, xz / TILE1_M, 0, l.x).g + textureSampleLevel(heights, wrapS, tile2(xz), 1, l.y).g;
}
/* Density at point p above water of height h, before the strands tear it */
fn plumeDens(p: vec3f, h: f32) -> f32 {
  let pl = plumeSample(plumeT, p.xz / TILE1_M);
  if (!(pl.r >= 1e-3)) { return 0.0; }
  let z = max(p.y - h, 0.0);
  let a = pl.g;
  let H = 0.4 + 1.2 * a;                                   /* with age the plume rises */
  return pl.r * exp(-z / H) / (1.0 + 1.5 * a);                /* spreading, it thins out */
}
/* By 80–130 m the density fades smoothly: distant waves give no fine noise at the horizon. t — way from the eye, m */
fn sprayFade(t: f32) -> f32 { return 1.0 - smoothstep(SPRAY_FADE0, SPRAY_FAR, t); }
/* The part of a ray in the layer of the spray, y from -0.6*Hs to 1.6*Hs + 4, no farther than SPRAY_FAR: its two ends, m from the eye; the second not beyond the first — there is none.
   y — height of the eye, dy — vertical part of the unit direction, hs — Hs */
fn sprayWay(y: f32, dy: f32, hs: f32) -> vec2f {
  let y0 = -0.6 * hs; let y1 = 1.6 * hs + 4.0;
  var t0 = 0.0; var t1 = SPRAY_FAR;
  if (abs(dy) > 1e-4){
    let ta = (y0 - y) / dy; let tb = (y1 - y) / dy;
    t0 = max(t0, min(ta, tb));
    t1 = min(t1, max(ta, tb));
  } else if (y < y0 || y > y1){
    t1 = -1.0;
  }
  return vec2f(t0, t1);
}
/* What the plumes leave of the light on the way from the eye to the point p on the water, for the question whether something is seen there at all. The density is taken low, SPRAY_LOW of it: the strands leave gaps,
   and an estimate from above would open holes in what is seen through them. h1, h2 — as in waterH, hs — Hs */
const SPRAY_LOW: f32 = 0.3;
fn sprayLeft(heights: texture_2d_array<f32>, eye: vec3f, p: vec3f, hs: f32) -> f32 {
  const POINTS = 6;
  let far = max(distance(p, eye), 1e-3);
  let d = (p - eye) / far;
  let way = sprayWay(eye.y, d.y, hs);
  let fine = (way.y - way.x) / f32(SPRAY_STEPS); let dt = (min(way.y, far) - way.x) / f32(POINTS); var sum = 0.0;   /* fine — step of the fog there: the same water for both */
  if (dt <= 0.0) { return 1.0; }
  for (var i = 0; i < POINTS; i++){
    let t = way.x + (f32(i) + 0.5) * dt;
    let q = eye + d * t;
    let h = waterH(heights, q.xz, fine);
    if (q.y < h) { break; }                                       /* the fog ends here too */
    sum += plumeDens(q, h) * sprayFade(t);
  }
  return exp(-SIGMA * SPRAY_LOW * sum * dt);
}
