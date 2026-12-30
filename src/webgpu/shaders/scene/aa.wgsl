var<private> frag: vec4f;
/* Edge smoothing of the finished frame, once per frame, only where the geometry has an edge — a crest against the water behind it or the sky. Edges come from the depth: 1 − d is proportional to
   1/z and is linear over any plane on the screen, so its second difference is zero on a surface and jumps at an edge. Elsewhere the pixel is copied: sun glitter, ripples and foam texture keep their
   sharpness, as with multisampling.
   A crest is nearly horizontal and rises by a pixel in 10–20: the step is followed along the edge to both its ends, up to EDGE_FAR pixels, the edge goes as a straight line between them, and the pixel
   takes from its neighbour the share that lies beyond the line (morphological antialiasing, Reshetov 2009, but by the depth). In wire mode every contrast edge is smoothed: FXAA (Lottes 2009, the short console variant) */
/* A pixel of the frame. The flying spray is laid over it right here, for an eye that no wave reaches; near the water it is laid before the particles, by a pass of its own (scene/fogcomp.wgsl) */
override SPRAY_LAST: bool = false;
fn frameAt(p: vec2i) -> vec4f {
  let c = textureLoad(frameT, p, 0);
  if (!SPRAY_LAST) { return c; }
  let q = toneLay(textureSampleLevel(fogT, clampS, (vec2f(p) + 0.5) / vec2f(textureDimensions(frameT, 0)), 0.0)); return vec4f(q.rgb + c.rgb * (1.0 - q.a), 1.0);
}
/* Colours are compared and averaged as the eye sees them: linear brightness goes through the curve and back, or the lighter side of an edge wins */
fn seen(c: vec3f) -> vec3f { if (TONE_OUT < 0.5) { return toneCurve(c); } return c; }
fn at(uv: vec2f) -> vec3f {
  if (TONE_OUT > 0.5) { return textureSampleLevel(frameT, wrapS, uv, 0.0).rgb; }
  let m = vec2i(textureDimensions(frameT, 0)) - 1;
  let q = uv * vec2f(m + 1) - 0.5; let f = fract(q);
  let i = vec2i(floor(q)); let o = vec2i(0); let z = clamp(i, o, m); let w = clamp(i + 1, o, m);
  return mix(mix(seen(frameAt(z).rgb), seen(frameAt(vec2i(w.x, z.y)).rgb), f.x),
             mix(seen(frameAt(vec2i(z.x, w.y)).rgb), seen(frameAt(w).rgb), f.x), f.y);
}
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.299, 0.587, 0.114)); }
fn iz(p: vec2i, m: vec2i) -> f32 { return 1.0 - textureLoad(depthT, clamp(p, vec2i(0), m), 0).r; }
const EDGE_FAR: i32 = 16;
/* How far the edge between p and q = p + side goes along dir, pixels (x), and where it steps there: +0.5 — to the far surface, −0.5 — to the near one, 0 — no end was found (y).
   jump — how much nearer p is than q, may be negative; mid — between the two */
fn edgeEnd(p: vec2i, side: vec2i, dir: vec2i, jump: f32, mid: f32, m: vec2i) -> vec2f {
  for (var k = 1; k <= EDGE_FAR; k++){
    let a = p + dir * k;
    if (any((a < vec2i(0))) || any((a > m))) { return vec2f(f32(k) - 0.5, 0.0); }
    let za = iz(a, m); let zb = iz(a + side, m);
    if ((za - zb) * sign(jump) < 0.5 * abs(jump)) { return vec2f(f32(k) - 0.5, select(-0.5, 0.5, za + zb > 2.0 * mid)); }
  }
  return vec2f(f32(EDGE_FAR) + 0.5, 0.0);
}
/* Share of the neighbour q = p + side in the pixel (x) and the length of the step (y) */
fn edgeShare(p: vec2i, side: vec2i, m: vec2i) -> vec2f {
  let z0 = iz(p - side, m); let z1 = iz(p, m); let z2 = iz(p + side, m); let z3 = iz(p + 2 * side, m); let jump = z1 - z2;
  if (abs(jump) - min(abs(z0 - z1), abs(z2 - z3)) < 0.02 * max(z1, z2)) { return vec2f(0.0); }   /* a slope and not an edge */
  let dir = side.yx;
  let mid = 0.5 * (z1 + z2);
  let l = edgeEnd(p, side, -dir, jump, mid, m); let r = edgeEnd(p, side, dir, jump, mid, m);
  /* the line: from end to end, or, when both step to one side, to the middle and back */
  let len = l.x + r.x; let off = select(mix(l.y, r.y, l.x / len), l.y * max(1.0 - 2.0 * min(l.x, r.x) / len, 0.0), l.y * r.y > 0.0);
  return vec2f(max(select(off, -off, jump > 0.0), 0.0), len);
}
/* The curve goes over every colour by itself and presses the weak ones down: the blue of the water, a tenth of which is green, came out violet, with half of that green. Here the curve goes over the strongest colour, and the others keep their
   shares of it; what is bright passes to the curve by colours, or the sun would not get white. c — the colour as it stands in the frame */
fn keepHue(c0: vec3f) -> vec3f {
  var c = c0;
  var x: vec3f; if (TONE_OUT > 0.5) { x = toneBack(c); } else { x = toneSafe(c); }
  let m = max(max(x.r, x.g), max(x.b, 1e-6));
  c = seen(c);
  let y = mix(c, toneCurve(vec3f(m)) * pow(x / m, vec3f(1.0 / 2.2)), sea.hue * (1.0 - smoothstep(0.6, 4.0, m)));
  return toneOf(y);
}
fn smoothed() {
  let p = vec2i(pixel.xy); let m = vec2i(textureDimensions(frameT, 0)) - 1;
  let c = frameAt(p).rgb;
  frag = vec4f(c, 1.0);
  if (sea.all > 1.5) { return; }   /* the wire mode: its lines are smooth already */
  let z = iz(p, m); let zl = iz(p - vec2i(1, 0), m); let zr = iz(p + vec2i(1, 0), m); let zd = iz(p - vec2i(0, 1), m); let zu = iz(p + vec2i(0, 1), m);
  let e = max(abs(zl + zr - 2.0 * z), abs(zd + zu - 2.0 * z)); let zm = max(z, max(max(zl, zr), max(zd, zu)));
  if (sea.all < 0.5){
    if (e <= 0.02 * zm) { return; }
    /* the larger jump up or down, to the left or to the right; of the two directions — the longer step */
    let v = vec2i(0, select(-1, 1, abs(zu - z) > abs(zd - z))); let u = vec2i(select(-1, 1, abs(zr - z) > abs(zl - z)), 0);
    let sv = edgeShare(p, v, m); let su = edgeShare(p, u, m);
    let up = sv.y >= su.y;
    let w = select(su.x, sv.x, up);
    if (w > 0.0) { { let t_ = toneOf(mix(seen(c), seen(frameAt(clamp(p + (select(u, v, up)), vec2i(0), m)).rgb), w)); frag.r = t_.x; frag.g = t_.y; frag.b = t_.z; } }
    return;
  }
  let r = 1.0 / vec2f(m + 1); let uv = pixel.xy * r;
  let a = luma(at(uv + r * vec2f(-0.5, -0.5))); let b = luma(at(uv + r * vec2f(0.5, -0.5)));
  let g = luma(at(uv + r * vec2f(-0.5, 0.5))); let h = luma(at(uv + r * vec2f(0.5, 0.5)));
  let l = luma(seen(c)); let lo = min(l, min(min(a, b), min(g, h))); let hi = max(l, max(max(a, b), max(g, h)));
  if (hi - lo < max(0.03, 0.1 * hi)) { return; }
  /* along the edge: across the luma gradient */
  var d = vec2f((g + h) - (a + b), (a + g) - (b + h));
  d = clamp(d / (min(abs(d.x), abs(d.y)) + max((a + b + g + h) * 0.03125, 0.0078)), vec2f(-8.0), vec2f(8.0)) * r;
  let A = 0.5 * (at(uv - d / 6.0) + at(uv + d / 6.0));
  let B = 0.5 * A + 0.25 * (at(uv - 0.5 * d) + at(uv + 0.5 * d));
  let lb = luma(B);
  { let t_ = toneOf(select(B, A, (lb < lo || lb > hi))); frag.r = t_.x; frag.g = t_.y; frag.b = t_.z; }
}
fn paint() {
  smoothed();
  if (sea.hue > 0.0 && sea.all < 0.5) { { let t_ = keepHue(frag.rgb); frag.r = t_.x; frag.g = t_.y; frag.b = t_.z; } }
}
/* The frame is stored from its lowest row, the canvas from the upper one */
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = vec4f(at.x, f32(textureDimensions(frameT).y) - at.y, at.zw); paint(); return vec4f(toneCurve(frag.rgb), 1.0); }
