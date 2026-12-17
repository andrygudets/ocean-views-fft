/* Туман брызг: объёмные шлейфы водяной пыли, луч из камеры в половинном разрешении. */
@group(1) @binding(0) var samp: sampler;
@group(1) @binding(1) var uDisp1: texture_2d<f32>;
@group(1) @binding(2) var uDisp2: texture_2d<f32>;
@group(1) @binding(3) var uPlume: texture_2d<f32>;
@group(1) @binding(4) var uNrm1: texture_2d<f32>;
@group(1) @binding(5) var uNrm2: texture_2d<f32>;

/* Туман брызг: объёмные шлейфы водяной пыли, луч из камеры в половинном разрешении.
   Слой y от -0,6*Hs до 1,6*Hs + 4, не дальше 300 м, 12 шагов с дрожанием по пикселю и кадру.
   Выход — с предумноженной альфой (цвет уже после тон-маппинга, альфа = 1 - пропускание). */
const SIGMA: f32 = 0.6;                /* ослабление на единицу плотности, 1/м */
const G_HG: f32 = 0.6;                 /* Хеньи — Гринстейн: сильное свечение в сторону солнца */

fn waterH(xz: vec2<f32>, step: f32) -> f32 {
  let l1 = log2(max(step / (G.b0.x / 256.0), 1.0));
  let l2 = log2(max(step / (G.b0.y / 256.0), 1.0));
  return textureSampleLevel(uDisp1, samp, xz / G.b0.x, l1).y + textureSampleLevel(uDisp2, samp, xz / G.b0.y, l2).y;
}
/* плотность тумана в точке p над водой высотой h */
fn fogDens(p: vec3<f32>, h: f32) -> f32 {
  let pl = textureSampleLevel(uPlume, samp, p.xz / G.b0.x, 0.0).rg;
  if (pl.r < 1e-3) { return 0.0; }
  let z = max(p.y - h, 0.0);
  let a = pl.g;
  let H = 0.4 + 1.2 * a;                                   /* с возрастом шлейф поднимается */
  let rho = pl.r * exp(-z / H) / (1.0 + 1.5 * a);           /* расходясь, редеет */
  /* рваные пряди: объёмный шум из двух уровней, плывёт по ветру */
  let wd = vec2<f32>(cos(G.a0.y), sin(G.a0.y));
  let q = (p - vec3<f32>(wd.x, 0.0, wd.y) * (0.6 * G.b2.y * G.a0.x)) * 0.45;
  let nz = 0.65 * vnoise3(q) + 0.35 * vnoise3(q * 2.3 + 7.1);
  return rho * smoothstep(0.3, 0.7, nz);
}
@fragment fn fs(in: FSIn, @builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
  let d = normalize(G.f.xyz + G.r.xyz * in.uv.x + G.u.xyz * in.uv.y);
  let y0 = -0.6 * G.a2.y;
  let y1 = 1.6 * G.a2.y + 4.0;
  var t0 = 0.0;
  var t1 = 300.0;
  if (abs(d.y) > 1e-4) {
    let ta = (y0 - G.cam.y) / d.y;
    let tb = (y1 - G.cam.y) / d.y;
    t0 = max(t0, min(ta, tb));
    t1 = min(t1, max(ta, tb));
  } else if (G.cam.y < y0 || G.cam.y > y1) {
    t1 = -1.0;
  }
  if (t1 <= t0) { return vec4<f32>(0.0); }
  let fr = G.b2.x - 64.0 * floor(G.b2.x / 64.0);
  let jit = hash21(pos.xy + vec2<f32>(fr * 37.0, fr * 11.0));
  let dt = (t1 - t0) / 12.0;
  let cosT = dot(d, G.sun.xyz);
  let phase = (1.0 - G_HG * G_HG) / pow(1.0 + G_HG * G_HG - 2.0 * G_HG * cosT, 1.5);   /* 1 — изотропно */
  let sunC = sunColor(G.sun.xyz) * smoothstep(-0.05, 0.1, G.sun.y);
  let amb = skyCol(vec3<f32>(0.0, 1.0, 0.0), G.sun.xyz) * 0.6;       /* рассеянный свет неба сверху */
  var T = 1.0;
  var L = vec3<f32>(0.0);
  for (var i: i32 = 0; i < 12; i = i + 1) {
    let tt = t0 + (f32(i) + jit) * dt;
    let p = G.cam.xyz + d * tt;
    let h = waterH(p.xz, dt);
    if (p.y < h) { break; }                                       /* луч дошёл до воды */
    let rho = fogDens(p, h);
    if (rho < 1e-4) { continue; }
    /* дешёвая самотень: плотность в 1,5 м к солнцу */
    let sh = exp(-SIGMA * fogDens(p + G.sun.xyz * 1.5, h) * 1.5);
    let tr = exp(-SIGMA * rho * dt);
    L += T * (1.0 - tr) * (sunC * phase * sh + amb);
    T *= tr;
    if (T < 0.02) { break; }
  }
  let al = 1.0 - T;
  if (al > 1e-4) { return vec4<f32>(tone(L / al) * al, al); }
  return vec4<f32>(0.0);
}
