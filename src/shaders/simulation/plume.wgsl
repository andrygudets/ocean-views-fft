/* Шлейфы водяной пыли на плитке крупного каскада: снос по ветру, рассеяние, затухание, впрыск. */
struct PlumeP {
  a: vec4<f32>,   /* uDt, uInj, uTexel, uDrift.x */
  b: vec4<f32>,   /* uDrift.y, 0, 0, 0 */
};
@group(0) @binding(0) var<uniform> P: PlumeP;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var uPrev: texture_2d<f32>;
@group(0) @binding(3) var uSprayTex: texture_2d<f32>;

/* Шлейфы водяной пыли на плитке крупного каскада (как пена, координаты покоя uv = xz / L1).
   Снос по ветру (полулагранжев шаг), сильное рассеяние, затухание; впрыск из поля брызг.
   Подобрано под ветер 20–30 м/с: шлейф у гребня плотный и узкий (не уже ~2 клеток, ~3 м), за 5–10 м
   расходится на несколько метров, к 15–20 м — лёгкая пелена, к 25–30 м почти исчезает:
   коэффициент рассеяния K = 3 + 12*возраст, м²/с; затухание exp(-t/0,8 с); в тумане ещё 1/(1 + 1,5*возраст). */
const K0: f32 = 3.0;
const K1: f32 = 12.0;
const TAU: f32 = 0.8;
const RATE: f32 = 6.0;
@fragment fn fs(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
  let n = vec2<f32>(textureDimensions(uPrev, 0));
  let uv = pos.xy / n;
  let drift = vec2<f32>(P.a.w, P.b.x);
  let src = uv - drift * P.a.x;                              /* откуда пришёл воздух за шаг */
  let c0 = textureSampleLevel(uPrev, samp, src, 0.0).rg;
  /* рассеяние: 5 выборок, радиус растёт с возрастом; вес соседей задаёт коэффициент K за шаг:
     дисперсия за шаг (w/2)*r^2 = 2*K*dt по каждой оси */
  let a0 = c0.g;
  let rm = P.a.z * clamp(0.75 + 1.5 * a0, 0.75, 3.0);     /* радиус, м */
  let w = min(0.8, 4.0 * (K0 + K1 * a0) * P.a.x / (rm * rm));
  let o = vec2<f32>(rm / P.a.z) / n;
  let s1 = textureSampleLevel(uPrev, samp, src + vec2<f32>(o.x, 0.0), 0.0).rg;
  let s2 = textureSampleLevel(uPrev, samp, src - vec2<f32>(o.x, 0.0), 0.0).rg;
  let s3 = textureSampleLevel(uPrev, samp, src + vec2<f32>(0.0, o.y), 0.0).rg;
  let s4 = textureSampleLevel(uPrev, samp, src - vec2<f32>(0.0, o.y), 0.0).rg;
  let wn = 0.25 * w;
  var d = (1.0 - w) * c0.r + wn * (s1.r + s2.r + s3.r + s4.r);
  let da = (1.0 - w) * c0.r * c0.g + wn * (s1.r * s1.g + s2.r * s2.g + s3.r * s3.g + s4.r * s4.g);
  let a = da / max(d, 1e-5);
  d *= exp(-P.a.x / TAU);                                      /* затухание */
  let inj = P.a.y * textureSampleLevel(uSprayTex, samp, uv, 0.0).r * RATE * P.a.x;   /* свежий впрыск, возраст 0 */
  let dn = d + inj;
  let an = a * d / max(dn, 1e-5) + P.a.x;
  return vec4<f32>(min(dn, 4.0), select(0.0, min(an, 30.0), dn > 1e-5), 0.0, 1.0);
}
