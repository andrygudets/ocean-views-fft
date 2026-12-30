/* Ripples of the frame, a layer per tile: the water is shifted toward the crests, so they are sharp and the troughs wide. RG — slope over its rms, ±6; B — compression of the water over its rms, ±4.
   The fourth layer: RG — steepness and phase of the waves of 3.5–9 cm, ±0.6; B — sine of the angle between the wave and the wind (ripfirst.wgsl) */

@group(0) @binding(AUTO) var in0T: texture_2d_array<f32>;
@group(0) @binding(AUTO) var ripOut: texture_storage_2d_array<RIP_STORE, write>;   /* RIP_STORE — the format that this card can write (js/webgpu/ocean/targets.js) */
const RN: i32 = 256;
fn at2(c: i32, q: vec2i) -> vec4f { return textureLoad(in0T, q & vec2i((RN - 1)), c, 0); }
fn lin(c: i32, r: vec2f) -> vec4f { return textureSampleLevel(in0T, wrapS, (r + 0.5) / f32(RN), c, 0.0); }   /* between the four points around r, by the filter of the card */
/* The shift at a point by a cubic B-spline: the sixteen points by four fetches of the filter. Its weights go by 1/256: the point found by them is off by 0.001 of a cell at most (numpy) */
fn shift(c: i32, r: vec2f) -> vec2f {
  let i = floor(r); let f = r - i; let g = 1.0 - f; let w0 = g * g * g; let w1 = 4.0 - 6.0 * f * f + 3.0 * f * f * f; let w2 = 4.0 - 6.0 * g * g + 3.0 * g * g * g; let w3 = f * f * f;
  let s0 = w0 + w1; let s1 = w2 + w3; let a = i - 1.0 + w1 / s0; let b = i + 1.0 + w3 / s1;
  return (s0.y * (s0.x * lin(c, a).ba + s1.x * lin(c, vec2f(b.x, a.y)).ba) + s1.y * (s0.x * lin(c, vec2f(a.x, b.y)).ba + s1.x * lin(c, b).ba)) / 36.0;
}
/* The field at a point by a cubic B-spline, and its steps along x and y */
fn cubic(c: i32, r: vec2f, vx: ptr<function, vec4f>, vy: ptr<function, vec4f>) -> vec4f {
  let i0 = floor(r); let f = r - i0; let g = 1.0 - f;
  let q = vec2i(i0) - 1;
  let wx = vec4f(g.x * g.x * g.x, 4.0 - 6.0 * f.x * f.x + 3.0 * f.x * f.x * f.x, 4.0 - 6.0 * g.x * g.x + 3.0 * g.x * g.x * g.x, f.x * f.x * f.x) / 6.0;
       let wy = vec4f(g.y * g.y * g.y, 4.0 - 6.0 * f.y * f.y + 3.0 * f.y * f.y * f.y, 4.0 - 6.0 * g.y * g.y + 3.0 * g.y * g.y * g.y, f.y * f.y * f.y) / 6.0;
       let dx = vec4f(-0.5 * g.x * g.x, 1.5 * f.x * f.x - 2.0 * f.x, 2.0 * g.x - 1.5 * g.x * g.x, 0.5 * f.x * f.x); let dy = vec4f(-0.5 * g.y * g.y, 1.5 * f.y * f.y - 2.0 * f.y, 2.0 * g.y - 1.5 * g.y * g.y, 0.5 * f.y * f.y);
  var v = vec4f(0.0);
  (*vx) = vec4f(0.0); (*vy) = vec4f(0.0);
  for (var y = 0; y < 4; y++){
    let a = at2(c, q + vec2i(0, y)); let b = at2(c, q + vec2i(1, y)); let d = at2(c, q + vec2i(2, y)); let e = at2(c, q + vec2i(3, y)); let l = a * wx.x + b * wx.y + d * wx.z + e * wx.w;
    v += wy[y] * l; (*vy) += dy[y] * l; (*vx) += wy[y] * (a * dx.x + b * dx.y + d * dx.z + e * dx.w);
  }
  return v;
}
fn tile(c: i32, carrier: ptr<function, vec4f>) -> vec4f {
  let x = 0.5 * pixel.xy - 0.5; var r = x;
  let s = f32(RN) / sea.ripT[c];
  var vx: vec4f; var vy: vec4f; var v: vec4f;
  /* the rest point whose water stands here */
  for (var i = 0; i < 3; i++) { r = mix(r, x - s * lin(c, r).ba, 0.7); }
  for (var i = 0; i < 2; i++) { r = mix(r, x - s * shift(c, r), 0.7); }
  v = cubic(c, r, &vx, &vy);
  if (c == 2){   /* the same water, the same shift */
    let p = lin(3, r);
    (*carrier) = vec4f(p.xy / 1.2 + 0.5, 0.5 + 0.5 * clamp(dot(p.xy, p.zw) / max(dot(p.xy, p.xy), 1e-8), -1.0, 1.0), 1.0);
  }
  let Dx = vx.ba * s; let Dz = vy.ba * s;
  let J = max((1.0 + Dx.x) * (1.0 + Dz.y) - Dx.y * Dz.x, 0.15);
  let g = vec2f((1.0 + Dz.y) * v.x - Dx.y * v.y, (1.0 + Dx.x) * v.y - Dz.x * v.x) / J;
  return vec4f(g / (12.0 * sea.ripS[c]) + 0.5, 0.5 - (Dx.x + Dz.y) / (8.0 * sea.ripC[c]), 1.0);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) q: vec3u) {
  pixel = vec4f(vec2f(q.xy) + 0.5, 0.0, 1.0);
  var more = vec4f(0.0);
  for (var c = 0; c < 3; c++) { textureStore(ripOut, q.xy, c, tile(c, &more)); }
  textureStore(ripOut, q.xy, 3, more);
}
