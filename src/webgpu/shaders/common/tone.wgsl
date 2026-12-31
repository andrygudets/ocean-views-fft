/* From brightness to the screen. TONE_OUT (common/config.js): 1 — the shaders write the colour of the screen, 0 — linear brightness: the engine of the host has the curve.
   NaN and negative values (a comparison with NaN is false) are zeroed, infinity is limited:
   otherwise in RGBA8 the driver turns them into an arbitrary colour per channel */
fn toneSafe(x0: vec3f) -> vec3f {
  var x = x0;
  x = select(vec3f(0.0), x, (x >= vec3f(0.0)));
  return min(x, vec3f(64.0));
}
/* The curve and the gamma */
fn toneCurve(x0: vec3f) -> vec3f {
  var x = x0;
  x = toneSafe(x);
  x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return pow(clamp(x, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2));
}
/* Back: the brightness that the curve shows as colour c; white is 7.2 */
fn toneBack(c: vec3f) -> vec3f {
  let y = pow(clamp(c, vec3f(0.0), vec3f(1.0)), vec3f(2.2)); let a = 2.51 - 2.43 * y; let b = 0.03 - 0.59 * y;
  return (sqrt(b * b + 0.56 * a * y) - b) / (2.0 * a);
}
fn tone(x: vec3f) -> vec3f { if (TONE_OUT < 0.5) { return toneSafe(x); } return toneCurve(x); }
/* A colour given as it looks on the screen (wire mode) */
fn toneOf(c: vec3f) -> vec3f { if (TONE_OUT < 0.5) { return toneBack(c); } return c; }
/* Brightness x with noise n in units of the screen, against the bands of a dark gradient */
fn toneNoise(x: vec3f, n: f32) -> vec3f {
  if (TONE_OUT > 0.5) { return tone(x) + n; }
  let c = toneCurve(x);
  return max(toneSafe(x) + toneBack(c + n) - toneBack(c), vec3f(0.0));
}
/* The last word on a colour that goes into the frame as it is. A frame of linear brightness stands in numbers of 11, 11 and 10 bits, 6, 6 and 5 of them for the fraction: a step of 1.6 % in red and green, of 3 % in blue. The colour is rounded to such a step here, up or down
   by chance and by its place between the two: so a gradient has no bands and nothing gets darker, whichever way the card rounds. at — the pixel */
fn frameStep(x: vec3f, at: vec2f) -> vec3f {
  if (TONE_OUT > 0.5) { return x; }
  let q = vec2u(at);
  var h = ((q.x * 1597334673u) ^ (q.y * 3812015801u)) * 1597334673u; h ^= h >> 15u;
  return bitcast<vec3f>((bitcast<vec3u>(x) + (vec3u(h * 2798796415u, h * 3812015801u, h * 1103515245u) >> vec3u(15u, 15u, 14u))) & vec3u(0xFFFE0000u, 0xFFFE0000u, 0xFFFC0000u));
}
/* A layer over the frame, q — colour of the screen, premultiplied by alpha. The spray and the particles are tuned by eye for blending the colours of the screen;
   linear brightness blended by the same alpha makes them far denser and lighter. The colour and alpha here give the same result as on the screen over black and
   over TONE_BG, and within ~6 of 255 over the water between them */
const TONE_BG: f32 = 0.7;
fn toneLay(q: vec4f) -> vec4f {
  if (TONE_OUT > 0.5) { return q; }
  let P = toneBack(q.rgb); let k = (toneBack(q.rgb + (1.0 - q.a) * TONE_BG) - P) / toneBack(vec3f(TONE_BG));
  return vec4f(P, 1.0 - dot(k, vec3f(1.0 / 3.0)));
}
