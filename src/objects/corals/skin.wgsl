/* The skin of the corals: patterns with their slopes from one texture (skinTexture, build.js), drawn by the kind of the place, and the sway of what is soft. The twin of skinMaterial in build.js for the page of WebGPU: change them together.
   own — the uniforms of that material: swayK, swayC, swayY, skinSoft; how the water moves at the camera comes from the card itself (cam.swell1, cam.swell2) */
struct Own { colour: vec3f, rough: f32, normal: vec3f, glow: vec3f, }
@group(0) @binding(AUTO) var skinMap: texture_2d_array<f32>;
@group(0) @binding(AUTO) var skinS: sampler;
const SWAY_MOST: f32 = 1.5; const SKIN_FAR: f32 = 16.0; const SKIN_N: f32 = 512.0; const FLESH_MEAN: f32 = 0.18;
fn ownMove(w: vec3f, sway: vec4f, place: vec3f, size: f32, base: vec3f) -> vec3f {
  if (sway.x <= 0.0) { return w; }
  let y = min(w.y + own.swayY.x, 0.0); let mine = fract(sin(dot(place.xz, vec2f(12.99, 78.23))) * 437.58); let a = 6.2832 * (sway.y + mine); var v = vec2f(0.0);
  for (var i = 0; i < 2; i++){
    let f = dot(own.swayK[i].xy, w.xz + own.swayC.zw); let k = own.swayK[i].z; let u = select(cam.swell1, cam.swell2, i > 0);
    v += (u.xy * cos(f) + u.zw * sin(f)) * (exp(k * y) + exp(-k * max(own.swayY.y + y, 0.5 * own.swayY.y)));
  }
  v *= (0.8 + 0.4 * mine) / (SWAY_MOST * sway.w * size);
  v = v / sqrt(1.0 + 2.5 * dot(v, v)) + 0.5 * own.swayC.xy;
  let d = vec3f(v.x, -0.4 * dot(v, v), v.y) + 0.22 * sway.z * sin(own.swayY.z * vec3f(0.71, 0.43, 0.59) + a * vec3f(1.0, 3.0, 2.0));
  return w + size * d * SWAY_MOST * sway.x;
}
fn skinAt(p: vec2f, k: i32, dx: vec2f, dy: vec2f) -> vec2f { return textureSampleGrad(skinMap, skinS, p, k, dx, dy).rg; }
/* Steepest slope of the pattern k, by a tile */
fn steep(k: i32) -> f32 { return select(0.5, 0.25, k == 3) * SKIN_N; }
fn slopeAt(p: vec2f, k: i32, dx: vec2f, dy: vec2f) -> vec2f { return (skinAt(p, 2 + k, dx, dy) * 255.0 / 127.5 - 1.0) * steep(k); }
/* The bladder that stands out most at p, a cell of the lattice for each: its normal, how high it is here, about 0…1; cut — by how much it stands out over the next one: 0 — here they meet */
fn bladder(p: vec2f, cut: ptr<function, f32>) -> vec4f {
  let i = floor(p); let f = p - i; var best = vec4f(0.0, 0.0, 1.0, 0.0); var next = 0.0;
  for (var m = -1; m <= 1; m++) { for (var l = -1; l <= 1; l++){
    let c = vec2f(f32(l), f32(m)); let q = i + c; let u = fract(sin(vec2f(dot(q, vec2f(127.1, 311.7)), dot(q, vec2f(269.5, 183.3)))) * 43758.5453); let d = f - c - 0.15 - 0.7 * u;
    let r = 0.68 + 0.27 * fract(7.3 * u.x + 3.1 * u.y); let z = sqrt(max(r * r - dot(d, d), 0.0)); let h = select(0.0, z + 0.3 * fract(5.7 * u.y + 1.9 * u.x), z > 0.0);
    if (h > best.w) { next = best.w; best = vec4f(vec3f(d, z) / r, h); } else { next = max(next, h); }
  } }
  (*cut) = best.w - next;
  return best;
}
/* The rock from one side: the pattern and its patches, −1…1, and its slope along p. Near by its grains come in: the same pattern once more, seven times as fine */
fn rockSide(p: vec2f, dx: vec2f, dy: vec2f) -> vec4f {
  var s = skinAt(p, 1, dx, dy).g; let px = 0.7 * SKIN_N * length(abs(dx) + abs(dy)); let near = smoothstep(1.0, 0.4, px); var g = slopeAt(p, 3, dx, dy);
  if (near > 0.0){
    let q = 7.3 * p.yx + 0.21; let qx = 7.3 * dx.yx; let qy = 7.3 * dy.yx;
    s += near * 0.35 * (skinAt(q, 1, qx, qy).g - 0.5); g += near * 0.35 * 7.3 * slopeAt(q, 3, qx, qy).yx;
  }
  return vec4f(2.0 * vec2f(s, skinAt(0.19 * p.yx + 0.37, 1, dx.yx, dy.yx).g) - 1.0, 2.0 * g);
}
/* The labyrinth and the comb (xy) and the slope of the layer k (zw) at the level lod, by a cubic B-spline: so near the squares of the texels do not show */
fn smoothSkin(p: vec2f, lod: f32, k: i32) -> vec4f {
  let n = SKIN_N * exp2(-lod); let x = p * n - 0.5; let i = floor(x); let f = x - i; let e = 1.0 - f; let a = e * e * e / 6.0; let b = (4.0 - 3.0 * f * f * (2.0 - f)) / 6.0; let d = f * f * f / 6.0; let c = 1.0 - a - b - d;
  let at = (i.xyxy + vec4f(b / (a + b) - 0.5, d / (c + d) + 1.5)) / n; let g = vec4f(a + b, c + d); var v = vec4f(0.0);
  for (var m = 0; m < 4; m++){
    let l = (m & 1) == 0; let q = vec2f(select(at.z, at.x, l), select(at.w, at.y, m < 2));
    v += select(g.z, g.x, l) * select(g.w, g.y, m < 2) * vec4f(textureSampleLevel(skinMap, skinS, q, 0, lod).rg, (textureSampleLevel(skinMap, skinS, q, k, lod).rg * 255.0 / 127.5 - 1.0) * steep(0));
  }
  return v;
}
var<private> skinG: vec3f;   /* slope of the pattern along the places on the skin */
/* Thick flesh, as of Lobophyllia and Diploastrea: large round folds, only the narrow hollows are dark, near by wrinkles and warts of life size (fleshy, build.js) */
fn fleshy(p: vec3f, dx: vec2f, dy: vec2f, s0: vec2f, maze: bool) -> vec2f {
  var s = s0; let big = 1.0 / p.z; let px = 0.7 * SKIN_N * length(abs(dx) + abs(dy)); let seen = smoothstep(8.0, 3.0, px);
  if (seen <= 0.0) { return vec2f(0.0, s.y); }
  let f = smoothSkin(p.xy, select(1.0, 2.0, maze), select(3, 2, maze)); let hollow = select(smoothstep(0.5, 0.78, f.y), smoothstep(0.34, 0.16, f.x), maze); let top = select(smoothstep(0.45, 0.3, f.y), smoothstep(0.55, 0.8, f.x), maze);
  s.x = seen * (FLESH_MEAN - 1.2 * hollow + 0.25 * top); var g = seen * big * select(-2.4, 3.0, maze) * f.zw;
  let k = 4.3 * big; let l = 2.1 * big; let near = smoothstep(6.0, 2.0, px * k);
  if (near > 0.0){
    let q = k * p.yx + 0.21; let qx = k * dx.yx; let qy = k * dy.yx; let w = l * p.xy + 0.57; let wx = l * dx; let wy = l * dy; let open = near * (1.0 - 0.7 * hollow);
    s.x += open * (0.4 * (skinAt(q, 0, qx, qy).r - 0.5) + 0.4 * (skinAt(w, 1, wx, wy).r - 0.5));
    g += open * (0.3 * k * slopeAt(q, 0, qx, qy).yx + 0.3 * l * slopeAt(w, 2, wx, wy));
  }
  skinG = vec3f(g, skinG.z);
  return s;
}
fn ownLook(q: Corner, to: vec3f, k: f32) -> Own {
  let skin = SKIN_FAR * q.skin; let kind = skin.w; let way = length(to); let v = to / way; var n = normalize(q.normal); let p = skin.xyz; let pX = dpdx(p); let pY = dpdy(p); let X = dpdx(q.world); let Y = dpdy(q.world); let wide = fwidth(64.0 * p.y);
  let is_ = vec4f(abs(vec4f(kind) - vec4f(0.0, 1.0, 2.0, 3.0)) < vec4f(0.5)); var is = is_; let coarse = own.skinSoft.z * min(exp(own.skinSoft.x * way), own.skinSoft.y); let dx = coarse * pX; let dy = coarse * pY;
  var s = vec2f(0.0); var ball = vec3f(0.0, 0.0, 1.0); var c = q.colour.rgb; var rough = q.colour.a; let edge = abs(dot(n, v)); skinG = vec3f(0.0);
  if (is.w > 0.5){
    var w = pow(abs(normalize(q.own)), vec3f(5.0)); w = max(w / (w.x + w.y + w.z) - 0.03, vec3f(0.0)); w /= w.x + w.y + w.z;
    if (w.x > 0.0) { let r = w.x * rockSide(p.zy, dx.zy, dy.zy); s += r.xy; skinG += vec3f(0.0, r.w, r.z); }
    if (w.y > 0.0) { let r = w.y * rockSide(p.xz, dx.xz, dy.xz); s += r.xy; skinG += vec3f(r.z, 0.0, r.w); }
    if (w.z > 0.0) { let r = w.z * rockSide(p.xy, dx.xy, dy.xy); s += r.xy; skinG += vec3f(r.z, r.w, 0.0); }
  } else if (kind > 6.5){
    var cut: f32; let b = bladder(34.0 * p.xy, &cut); let seen = smoothstep(0.55, 0.2, 34.0 * max(length(dx.xy), length(dy.xy)));   /* from afar their mean */
    if (edge < seen * (0.42 - 0.5 * b.w)) { discard; }
    c *= mix(0.85, (0.55 + 0.45 * b.w + 0.55 * smoothstep(0.3, 0.1, cut)) * mix(0.42, 1.0, smoothstep(0.0, 0.1, cut)), seen); ball = mix(ball, b.xyz, 0.9 * seen); rough = 0.3;   /* wet */
  } else if (kind > 5.5){   /* pinnules: thin ones side by side, each narrower toward its end; from afar half of the band is left */
    if (select(p.x > 0.55, p.x > 0.16 && abs(fract(64.0 * p.y) - 0.5) > 0.36 - 0.2 * p.x, wide < 1.0)) { discard; }
  } else {
    if (kind > 4.5) { is.y = 1.0; }
    let two = is.x + is.y > 0.5; let t = skinAt(p.xy, select(1, 0, two), dx.xy, dy.xy);
    s = 2.0 * vec2f(dot(t, select(is.zw, is.xy, two)) + 0.5 * (1.0 - is.x - is.y - is.z), skinAt(0.19 * p.yx + 0.37, 1, dx.yx, dy.yx).g) - 1.0;
    if (kind > 4.5 && edge < 0.5 - 0.5 * s.x) { discard; }
    if (is.x + is.y + is.z > 0.5) { skinG = vec3f(2.0 * slopeAt(p.xy, i32(dot(is.yz, vec2f(1.0, 2.0)) + 0.5), dx.xy, dy.xy), 0.0); }
    if (p.z > 0.01) { s = fleshy(p, dx.xy, dy.xy, s, is.x > 0.5); }
  }
  if (kind > 4.5 && kind < 5.5) { c *= 1.0 + 0.35 * s.x; }   /* the flowers are lighter than the branch between them */
  c *= (1.0 + dot(is, vec4f(0.55, 0.55, 0.4, 0.6)) * s.x) * (1.0 + 0.3 * s.y) * mix(vec3f(1.0), vec3f(1.15, 0.84, 1.05), is.w * smoothstep(0.15, 0.55, s.y));
  skinG *= dot(is, vec4f(0.004, 0.0035, 0.0015, 0.012));   /* heights of the patterns, m */
  let A = cross(Y, n); let B = cross(n, X); let D = dot(X, A); let turn = select(-1.0, 1.0, D >= 0.0);
  n = normalize(abs(D) * n - turn * (dot(skinG, pX) * A + dot(skinG, pY) * B));
  if (kind > 6.5){   /* the directions of the skin on the surface */
    let T = A * pX.x + B * pY.x; let S = A * pX.y + B * pY.y; let l = max(dot(T, T), dot(S, S));
    if (l > 0.0) { n = normalize((T * ball.x + S * ball.y) * turn / sqrt(l) + n * ball.z); }
  }
  return Own(max(c, vec3f(0.0)), rough, n, vec3f(0.0));
}
