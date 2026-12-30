/* The spread light in place of the share that has left the pixel */

var<private> vUV: vec2f;
var<private> frag: vec4f;
fn paint() {
  let w = textureLoad(shareT, vec2i(pixel.xy), 0).r;
  let s = textureSampleLevel(wideT, clampS, 0.5 * vUV + 0.5, 0.0);
  if (w <= 0.0 || s.a < 1e-4) { discard; }
  frag = vec4f(w * toneNoise(s.rgb / s.a, (hash21(pixel.xy) - 0.5) / 255.0), w);   /* noise against bands: that of the frame is spread away */
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = at; vUV = at.xy * sea.pxS - 1.0; paint(); return frag; }
