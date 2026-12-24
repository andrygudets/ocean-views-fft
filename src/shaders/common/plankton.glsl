uniform sampler2D uNoiseT;   /* tile of gradient noise and its gradient (scene/noisetile.frag) */
uniform vec2 uDriftPos;      /* accumulated current drift D = ∫u dt minus the origin, m (js/scene/world.js): the surface water travels with it */
uniform vec2 uPlkRow;        /* shift of the rows, m, along and across the wind: a turn of the wind turns them around the camera */
uniform vec4 uPlkQ;          /* plankton patches: spread of ln(density), share of the wind rows, 1 — there is plankton, correction that keeps the mean at 1 */
/* Generations of the clouds (js/scene/plankton.js): six sizes, two generations each: xy — how far the wind has carried the surface since it was born, m,
   zw — its place in the noise, cells, with the own current of the sea in it; their weights; depth over which the drift by the wind falls e times, m;
   shift of the water by the waves at the camera, m; drift at the depth of the camera, m */
uniform vec4 uPlkG[12];
uniform vec2 uPlkW[6];
uniform float uPlkH;
uniform vec2 uPlkSway, uPlkSlow;
/* Gradient noise from the tile instead of computing it in the pixel (the foam takes up to ~70 values): p — lattice
   coordinates, f — cells per pixel: where a texel is finer than a pixel, a mip level is read. The pattern repeats after 64 cells. */
float fnoise(vec2 p, float f){ return 2.0 * textureLod(uNoiseT, p / 64.0, log2(max(8.0 * f, 1.0))).r - 1.0; }
/* The same by the level itself: several sizes of noise at one pixel share one logarithm, l = noiseLod(metres per pixel) − log2(size of a cell, m) */
float noiseLod(float fp){ return log2(max(8.0 * fp, 1e-9)); }
float fnoiseL(vec2 p, float l){ return 2.0 * textureLod(uNoiseT, p / 64.0, max(l, 0.0)).r - 1.0; }
/* Share of the drift by the wind at depth z: driftShare (js/ocean/medium.js) */
float plkCarry(float z){ return 0.1 + 0.9 * exp(-z / uPlkH); }
/* Noise of size number o, L metres, at point x: both generations, each carried by the drift at this depth, c */
float plkGen(int o, vec2 x, float c, float L, float fp){
  vec4 a = uPlkG[2 * o], b = uPlkG[2 * o + 1];
  return uPlkW[o].x * fnoise((x - c * a.xy) / L + a.zw, fp / L) + uPlkW[o].y * fnoise((x - c * b.xy) / L + b.zw, fp / L);
}
/* Density of the plankton at point x, depth z, to its mean. Plankton is never even: the flow stirs it into clouds and filaments (the noise is
   bent by a larger noise), and in wind the Langmuir circulation gathers it into rows along the wind. The logarithm of the density is the sum of
   the noises. The water above outruns the water below, so a cloud leans and is torn, and gives way to a new one. fp — metres per pixel */
float plkField(vec2 x, float z, float fp){
  if (uPlkQ.x <= 0.0) return 1.0;
  float c = plkCarry(z);
  vec2 b = 110.0 * vec2(plkGen(0, x, c, 310.0, fp), plkGen(0, x + vec2(5084.0, 2573.0), c, 310.0, fp)), y = x + b;
  float n = plkGen(1, y, c, 190.0, fp) + 0.7 * plkGen(2, y, c, 67.0, fp) + 0.45 * plkGen(3, y, c, 23.0, fp) + 0.25 * plkGen(4, y, c, 8.0, fp);
  if (uPlkQ.y > 0.0){
    vec2 w = vec2(cos(uWindAng), sin(uWindAng)), s = vec2(70.0, 25.0);   /* longer rows, 240 × 21 m, made long even stripes of the clouds */
    vec4 g = uPlkG[10], h = uPlkG[11];
    vec2 r = vec2(dot(x + 0.25 * b, w), dot(x + 0.25 * b, vec2(-w.y, w.x))) + uPlkRow;
    n += uPlkQ.y * (uPlkW[5].x * fnoise((r - c * vec2(dot(g.xy, w), dot(g.xy, vec2(-w.y, w.x)))) / s + g.zw, fp / 25.0)
                  + uPlkW[5].y * fnoise((r - c * vec2(dot(h.xy, w), dot(h.xy, vec2(-w.y, w.x)))) / s + h.zw, fp / 25.0));
  }
  return min(exp(uPlkQ.x * n - uPlkQ.w), 6.0);
}
