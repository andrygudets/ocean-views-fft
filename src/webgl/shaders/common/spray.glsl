/* Density of the flying spray, the plumes: one law for the fog that is drawn (scene/sprayfog.frag) and for what is seen through it (scene/nodes.frag, scene/objsee.frag). Needs common/plume.glsl */
uniform sampler2D uPlume;               /* plumes: R — density, G — age, s */
const float SIGMA = 0.6;                /* attenuation per unit density, 1/m */
const float SPRAY_FAR = 130.0, SPRAY_FADE0 = 80.0;   /* ray limit and start of the density fade, m */
const int SPRAY_STEPS = 10;             /* trace steps of the fog; with 16 the picture differs by 7 of 255 at most, on patches of ten pixels */

/* Height of the water under the plumes: the coarse and middle cascades, h1 and h2 — textures with the height in G; step — of the ray, m */
float waterH(sampler2DArray heights, vec2 xz, float step){
  vec2 l = log2(max(step * 256.0 / vec2(TILE1_M, TILE2_M), 1.0));
  return textureLod(heights, vec3(xz / TILE1_M, 0.0), l.x).g + textureLod(heights, vec3(tile2(xz), 1.0), l.y).g;
}
/* Density at point p above water of height h, before the strands tear it */
float plumeDens(vec3 p, float h){
  vec2 pl = plumeSample(uPlume, p.xz / TILE1_M);
  if (!(pl.r >= 1e-3)) return 0.0;
  float z = max(p.y - h, 0.0);
  float a = pl.g;
  float H = 0.4 + 1.2 * a;                                   /* with age the plume rises */
  return pl.r * exp(-z / H) / (1.0 + 1.5 * a);                /* spreading, it thins out */
}
/* By 80–130 m the density fades smoothly: distant waves give no fine noise at the horizon. t — way from the eye, m */
float sprayFade(float t){ return 1.0 - smoothstep(SPRAY_FADE0, SPRAY_FAR, t); }
/* The part of a ray in the layer of the spray, y from -0.6*Hs to 1.6*Hs + 4, no farther than SPRAY_FAR: its two ends, m from the eye; the second not beyond the first — there is none.
   y — height of the eye, dy — vertical part of the unit direction, hs — Hs */
vec2 sprayWay(float y, float dy, float hs){
  float y0 = -0.6 * hs, y1 = 1.6 * hs + 4.0;
  float t0 = 0.0, t1 = SPRAY_FAR;
  if (abs(dy) > 1e-4){
    float ta = (y0 - y) / dy, tb = (y1 - y) / dy;
    t0 = max(t0, min(ta, tb));
    t1 = min(t1, max(ta, tb));
  } else if (y < y0 || y > y1){
    t1 = -1.0;
  }
  return vec2(t0, t1);
}
/* What the plumes leave of the light on the way from the eye to the point p on the water, for the question whether something is seen there at all. The density is taken low, SPRAY_LOW of it: the strands leave gaps,
   and an estimate from above would open holes in what is seen through them. h1, h2 — as in waterH, hs — Hs */
const float SPRAY_LOW = 0.3;
float sprayLeft(sampler2DArray heights, vec3 eye, vec3 p, float hs){
  const int POINTS = 6;
  float far = max(distance(p, eye), 1e-3);
  vec3 d = (p - eye) / far;
  vec2 way = sprayWay(eye.y, d.y, hs);
  float fine = (way.y - way.x) / float(SPRAY_STEPS), dt = (min(way.y, far) - way.x) / float(POINTS), sum = 0.0;   /* fine — step of the fog there: the same water for both */
  if (dt <= 0.0) return 1.0;
  for (int i = 0; i < POINTS; i++){
    float t = way.x + (float(i) + 0.5) * dt;
    vec3 q = eye + d * t;
    float h = waterH(heights, q.xz, fine);
    if (q.y < h) break;                                       /* the fog ends here too */
    sum += plumeDens(q, h) * sprayFade(t);
  }
  return exp(-SIGMA * SPRAY_LOW * sum * dt);
}
