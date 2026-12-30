/* Generations of the clouds (common/scene/plankton.js): six sizes, two generations each: xy — how far the wind has carried the surface since it was born, m,
   zw — its place in the noise, cells, with the own current of the sea in it; their weights; depth over which the drift by the wind falls e times, m;
   shift of the water by the waves at the camera, m; drift at the depth of the camera, m */

/* Gradient noise from the tile instead of computing it in the pixel (the foam takes up to ~70 values): p — lattice
   coordinates, f — cells per pixel: where a texel is finer than a pixel, a mip level is read. The pattern repeats after 64 cells. */
fn fnoise(p: vec2f, f: f32) -> f32 { return 2.0 * noiseAt(p / 64.0, log2(max(8.0 * f, 1.0))).r - 1.0; }
/* The same by the level itself: several sizes of noise at one pixel share one logarithm, l = noiseLod(metres per pixel) − log2(size of a cell, m) */
fn noiseLod(fp: f32) -> f32 { return log2(max(8.0 * fp, 1e-9)); }
fn fnoiseL(p: vec2f, l: f32) -> f32 { return 2.0 * noiseAt(p / 64.0, max(l, 0.0)).r - 1.0; }
/* Share of the drift by the wind at depth z: driftShare (common/ocean/medium.js) */
fn plkCarry(z: f32) -> f32 { return 0.1 + 0.9 * exp(-z / sea.plkH); }
/* Noise of size number o, L metres, at point x: both generations, each carried by the drift at this depth, c */
fn plkGen(o: i32, x: vec2f, c: f32, L: f32, fp: f32) -> f32 {
  let a = sea.plkG[2 * o]; let b = sea.plkG[2 * o + 1];
  return sea.plkW[o].xy.x * fnoise((x - c * a.xy) / L + a.zw, fp / L) + sea.plkW[o].xy.y * fnoise((x - c * b.xy) / L + b.zw, fp / L);
}
/* Density of the plankton at point x, depth z, to its mean. Plankton is never even: the flow stirs it into clouds and filaments (the noise is
   bent by a larger noise), and in wind the Langmuir circulation gathers it into rows along the wind. The logarithm of the density is the sum of
   the noises. The water above outruns the water below, so a cloud leans and is torn, and gives way to a new one. fp — metres per pixel */
fn plkField(x: vec2f, z: f32, fp: f32) -> f32 {
  if (sea.plkQ.x <= 0.0) { return 1.0; }
  let c = plkCarry(z);
  let b = 110.0 * vec2f(plkGen(0, x, c, 310.0, fp), plkGen(0, x + vec2f(5084.0, 2573.0), c, 310.0, fp)); let y = x + b;
  var n = plkGen(1, y, c, 190.0, fp) + 0.7 * plkGen(2, y, c, 67.0, fp) + 0.45 * plkGen(3, y, c, 23.0, fp) + 0.25 * plkGen(4, y, c, 8.0, fp);
  if (sea.plkQ.y > 0.0){
    let w = vec2f(cos(sea.windAng), sin(sea.windAng)); let s = vec2f(70.0, 25.0);   /* longer rows, 240 × 21 m, made long even stripes of the clouds */
    let g = sea.plkG[10]; let h = sea.plkG[11];
    let r = vec2f(dot(x + 0.25 * b, w), dot(x + 0.25 * b, vec2f(-w.y, w.x))) + sea.plkRow;
    n += sea.plkQ.y * (sea.plkW[5].xy.x * fnoise((r - c * vec2f(dot(g.xy, w), dot(g.xy, vec2f(-w.y, w.x)))) / s + g.zw, fp / 25.0)
                  + sea.plkW[5].xy.y * fnoise((r - c * vec2f(dot(h.xy, w), dot(h.xy, vec2f(-w.y, w.x)))) / s + h.zw, fp / 25.0));
  }
  return min(exp(sea.plkQ.x * n - sea.plkQ.w), 6.0);
}
