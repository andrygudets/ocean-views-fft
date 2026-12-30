/* The scattered light of the frame, a quarter of its width and height: rgb — how the frame differs from the water alone, by the share that is spread, a — the share */

var<private> frag: vec4f;
fn paint() {
  let n = vec2i(textureDimensions(depthT, 0)); let p = 4 * vec2i(pixel.xy);
  var s = vec4f(0.0);
  for (var i = 0; i < 4; i++){
    let a = min(p + vec2i(1 + 2 * (i & 1), 2 * (i >> 1)), n - 1);
    let c = textureLoad(frameT, a, 0).rgb;
    var body: vec3f;
    var top: f32; let w = softShare((vec2f(a) + 0.5) / vec2f(n) * 2.0 - 1.0, textureLoad(depthT, a, 0).r, &top, &body);
    s += w * vec4f(clamp((select(toneSafe(c), toneBack(c), TONE_OUT > 0.5)) - body, vec3f(-2.0), vec3f(2.0)), 1.0);   /* 2 — by eye: one glint of the sun does not light the whole reef */
  }
  frag = 0.25 * s;
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = at; paint(); return frag; }
