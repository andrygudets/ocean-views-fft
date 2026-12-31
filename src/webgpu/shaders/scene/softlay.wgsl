/* The spread light in place of the share that has left the pixel */

var<private> vUV: vec2f;
var<private> frag: vec4f;
fn paint() {
  var top: f32; let way = softWay(vUV, textureLoad(depthT, vec2i(pixel.xy), 0).r, &top);
  if (way <= 0.0 || top >= 1.0) { discard; }   /* the surface of the sea is asked for no silt */
  let w = softShare(softB(vUV, way, softMurk(vUV)), way) * (1.0 - top);
  let s = textureSampleLevel(wideT, clampS, 0.5 * vUV + 0.5, 0.0);
  if (w <= 0.0 || s.a < 1e-4) { discard; }
  frag = vec4f(w * toneNoise(s.rgb / s.a, (hash21(pixel.xy) - 0.5) / 255.0), w);   /* noise against bands: that of the frame is spread away */
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = at; vUV = at.xy * sea.pxS - 1.0; paint(); return frag; }
