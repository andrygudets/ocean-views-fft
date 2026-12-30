var<private> vUV: vec2f;
var<private> frag: vec4f;
/* Compositing spray fog onto the frame: bilinear sampling, blending ONE, ONE_MINUS_SRC_ALPHA. */
fn paint() { frag = toneLay(textureSampleLevel(fogT, clampS, vUV * 0.5 + 0.5, 0.0)); }
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = at; vUV = at.xy * sea.pxS - 1.0; paint(); return frag; }
