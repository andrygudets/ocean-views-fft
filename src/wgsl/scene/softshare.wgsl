/* The share of each pixel that is spread (common/soft.wgsl), one byte: the frame cannot be read with its depth while the light is laid into it */

var<private> vUV: vec2f;
var<private> frag: vec4f;
fn paint() { var body: vec3f; var top: f32; let w = softShare(vUV, textureLoad(depthT, vec2i(pixel.xy), 0).r, &top, &body); frag = vec4f(w * (1.0 - top)); }
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = at; vUV = at.xy * sea.pxS - 1.0; paint(); return frag; }
