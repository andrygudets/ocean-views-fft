uniform sampler2D uNoiseT;   /* tile of gradient noise and its gradient (scene/noisetile.frag) */
uniform vec2 uDriftPos;      /* accumulated current drift D = ∫u dt minus the origin, m (js/scene/world.js): the plankton travels with it */
uniform vec2 uPlkRow;        /* shift of the rows, m, along and across the wind: a turn of the wind turns them around the camera */
uniform vec4 uPlkQ;          /* plankton patches: spread of ln(density), share of the wind rows, 1 — there is plankton, correction that keeps the mean at 1 */
/* Gradient noise from the tile instead of computing it in the pixel (the foam takes up to ~70 values): p — lattice
   coordinates, f — cells per pixel: where a texel is finer than a pixel, a mip level is read. The pattern repeats after 64 cells. */
float fnoise(vec2 p, float f){ return 2.0 * textureLod(uNoiseT, p / 64.0, log2(max(8.0 * f, 1.0))).r - 1.0; }
/* Density of the plankton at water point x to its mean. Plankton is never even: the flow stirs it into clouds and filaments (the noise is
   bent by a larger noise), and in wind the Langmuir circulation gathers it into rows along the wind. The logarithm of the density is the sum of
   the noises. fp — metres per pixel */
float plkField(vec2 x, float fp){
  if (uPlkQ.x <= 0.0) return 1.0;
  x -= uDriftPos;
  vec2 y = x + 110.0 * vec2(fnoise(x / 310.0 + vec2(5.3, 1.1), fp / 310.0), fnoise(x / 310.0 + vec2(21.7, 9.4), fp / 310.0));
  float n = fnoise(y / 190.0, fp / 190.0) + 0.7 * fnoise(y / 67.0 + 3.7, fp / 67.0) + 0.45 * fnoise(y / 23.0 + 8.9, fp / 23.0) + 0.25 * fnoise(y / 8.0 + 1.3, fp / 8.0);
  if (uPlkQ.y > 0.0){
    vec2 w = vec2(cos(uWindAng), sin(uWindAng));
    n += uPlkQ.y * fnoise((vec2(dot(x, w), dot(x + 0.06 * (y - x), vec2(-w.y, w.x))) + uPlkRow) / vec2(240.0, 21.0) + 14.2, fp / 21.0);
  }
  return min(exp(uPlkQ.x * n - uPlkQ.w), 6.0);
}
