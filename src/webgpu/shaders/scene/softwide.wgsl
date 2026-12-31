/* The scattered light spread over the screen, at a quarter of its size: the farther its way, the wider. The contrast that water leaves of a pattern of ψ periods in a radian after a way of τ = b·s scatterings is exp(−τ·(1 − P(ψ))), P — the Hankel
   transform of the phase function (Wells 1973; Hou et al. 2008); the phase function is that of Fournier and Forand for the particles of Petzold, n 1.10, μ 3.5835 (Mobley, Sundman, Boss 2002). Five levels of the mips, their texels in radians,
   their weights and how they grow with τ are fitted to it for ψ of 0.6–220 and τ up to 6: the contrast is right within 0.017 on the mean, 0.1 at most. A near thing has hardly any scattered light and gives none to the far one beside it */
const SIZE: array<f32, 5> = array<f32, 5>(0.0025, 0.0162, 0.0506, 0.1274, 0.3774); const PART: array<f32, 5> = array<f32, 5>(0.061, 0.137, 0.316, 0.268, 0.218);
var<private> vUV: vec2f;
var<private> frag: vec4f;
fn level(uv: vec2f, l: i32) -> vec4f {    /* cubic B-spline by four fetches: a plain filter shows the texels of the coarse levels */
  let n = vec2f(vec2i(textureDimensions(smallT, l))); let q = uv * n - 0.5; let i = floor(q); let f = q - i; let g = 1.0 - f; let a = g * g * g / 6.0; let b = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f); let d = f * f * f / 6.0; let c = 1.0 - a - b - d; let k = a + b; let m = c + d; let u = (i - 0.5 + b / k) / n; let v = (i + 1.5 + d / m) / n;
  let e = f32(l);
  return k.y * (k.x * textureSampleLevel(smallT, clampS, u, e) + m.x * textureSampleLevel(smallT, clampS, vec2f(v.x, u.y), e)) + m.y * (k.x * textureSampleLevel(smallT, clampS, vec2f(u.x, v.y), e) + m.x * textureSampleLevel(smallT, clampS, v, e));
}
fn paint() {
  let uv = 0.5 * vUV + 0.5;
  /* How far the light has come: by the shares around, where it comes from, or into the empty water far away the light of the near sand would be spread as if it had come from there */
  let around = level(uv, min(5, i32(log2(f32(max(vec2i(textureDimensions(smallT, 0)).x, vec2i(textureDimensions(smallT, 0)).y)))))).a;
  let t = -log(1.0 - clamp(min(level(uv, 0).a, around), 0.0, 0.998)) / 0.924; let r = (1.0 + 0.383 * pow(t, 1.489)) * sea.texels; let most = floor(log2(f32(max(vec2i(textureDimensions(smallT, 0)).x, vec2i(textureDimensions(smallT, 0)).y))));   /* 0.924 — WATER_GP */
  var s = vec4f(0.0);
  for (var i = 0; i < 5; i++){
    let l = clamp(log2(max(r * SIZE[i], 1.0)), 0.0, most);
    let a = i32(l);
    s += PART[i] * mix(level(uv, a), level(uv, min(a + 1, i32(most))), l - f32(a));
  }
  /* with the water itself, by the share here: where the share is small, on a near thing, it hardly counts for the pixels of the far one beside it */
  let n = vec2i(textureDimensions(depthT, 0)); let at = min(4 * vec2i(pixel.xy) + 1, n - 1);
  let q = (vec2f(at) + 0.5) / vec2f(n) * 2.0 - 1.0; var top: f32; let way = softWay(q, textureLoad(depthT, at, 0).r, &top); let m = softMurk(q); let body = softBody(q, m); let here = softShare(softB(q, way, m), way);
  frag = here * vec4f(max(s.rgb / max(s.a, 1e-4) + body, vec3f(0.0)), 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = at; vUV = 2.0 * at.xy / vec2f(textureDimensions(smallT)) - 1.0; paint(); return frag; }
