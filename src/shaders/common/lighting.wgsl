/* Освещение: поглощение в воде, небо, туман, водяная пыль, тон-маппинг, свет на дне от волн, цвет дна.
   Привязки uNrm1, uNrm2 и samp объявляет шейдер, подключающий этот файл. */
const ABSORB_SEA = vec3<f32>(0.17, 0.05, 0.03);
fn absorb() -> vec3<f32> { return ABSORB_SEA * mix(1.0, 0.12, G.a0.w); }   /* с дном: очень прозрачная вода */
/* Рассеяние в толще, 1/м: с дном (вода прозрачная) и без дна. Взгляд на дно сверху (water.frag)
   и снизу (underFog) должны брать одно и то же значение. */
const SCATTER_FLOOR: f32 = 0.025;
const SCATTER_DEEP: f32 = 0.08;

/* Цвет толщи воды в направлении d для камеры под водой.
   Без дна: к поверхности светлее, в глубину темнее; чем глубже камера, тем темнее всё.
   С дном вода прозрачная и светлая: та же бирюза рассеянного света, что видна сверху, плюс свет,
   отражённый песком; к поверхности чуть светлее. */
fn underColor(d: vec3<f32>, S: vec3<f32>) -> vec3<f32> {
  let sunI = clamp(S.y + 0.2, 0.0, 1.0) * mix(1.0, 0.4, G.a0.z);
  let dim = exp(-absorb() * G.a2.x * 0.7);
  let g = smoothstep(-1.0, 1.0, d.y);                      /* 0 — взгляд вниз, 1 — вверх */
  let deep = vec3<f32>(0.02, 0.20, 0.24) * (0.25 + 0.75 * sunI) * dim
           * mix(0.12, 1.5, g * g) * exp(-absorb() * max(-d.y, 0.0) * 12.0);
  let scat = vec3<f32>(0.02, 0.16, 0.19) * (0.25 + 0.75 * sunI);
  let lit = (scat * (0.7 + 0.6 * g) + vec3<f32>(0.47, 0.41, 0.29) * 0.18 * sunI) * dim;
  return mix(deep, lit, G.a0.w);
}
/* Толща между камерой под водой и точкой на расстоянии dist по лучу d. Формулы те же, что при взгляде
   на дно сверху (water.frag): ослабление exp(-absorb()*dist) и рассеянный свет, растущий с путём.
   С дном рассеянный свет тот же бирюзовый, что сверху; без дна — цвет толщи с градиентом в глубину. */
fn underFog(col: vec3<f32>, d: vec3<f32>, dist: f32, S: vec3<f32>) -> vec3<f32> {
  let sunI = clamp(S.y + 0.2, 0.0, 1.0) * mix(1.0, 0.4, G.a0.z);
  let scat = vec3<f32>(0.02, 0.16, 0.19) * (0.25 + 0.75 * sunI);
  let inC = mix(underColor(d, S), scat, G.a0.w);
  let sig = mix(SCATTER_DEEP, SCATTER_FLOOR, G.a0.w);   /* рассеяние тоже ослабляет сам предмет, иначе дно видно сотни метров */
  let w = 1.0 - exp(-sig * dist);
  return col * exp(-(absorb() + vec3<f32>(sig)) * dist) + inC * w;
}

fn sunColor(S: vec3<f32>) -> vec3<f32> {
  return mix(vec3<f32>(1.0, 0.45, 0.2), vec3<f32>(1.0, 0.95, 0.85), smoothstep(0.0, 0.4, S.y)) * 2.0 * mix(1.0, 0.35, G.a0.z);
}

fn skyCol(d: vec3<f32>, S: vec3<f32>) -> vec3<f32> {
  let y = max(d.y, 0.0);
  let sf = 1.0 - smoothstep(0.0, 0.5, S.y);
  var hor = mix(vec3<f32>(0.45, 0.62, 0.85), vec3<f32>(0.95, 0.5, 0.3), sf * 0.65);
  var zen = vec3<f32>(0.05, 0.15, 0.45) * mix(1.0, 0.35, sf);
  hor = mix(hor, vec3<f32>(0.40, 0.44, 0.48), G.a0.z * 0.8);
  zen = mix(zen, vec3<f32>(0.16, 0.19, 0.23), G.a0.z * 0.8);
  var col = mix(hor, zen, pow(y, 0.45));
  let sd = max(dot(d, S), 0.0);
  /* диск солнца: pow(sd, 8000.0) = exp2(8000·log2(sd)); при sd около 1 log2(sd) ≈ (sd − 1)/ln2, поэтому
     одной экспоненты достаточно, и она совпадает с исходной степенью до 0,1 % на видимой яркости */
  let disc = exp2(-11542.4 * (1.0 - sd));
  col += sunColor(S) * (disc * 60.0 * (1.0 - 0.8 * G.a0.z) + pow(sd, 100.0) * 0.4 + pow(sd, 6.0) * 0.15);
  if (d.y > 0.02) {
    let uv = d.xz / (d.y + 0.15) * 0.6 + G.a0.x * (0.01 + 0.02 * G.a0.z);
    let c = smoothstep(0.5 - 0.35 * G.a0.z, 0.85 - 0.2 * G.a0.z, fbm(uv));
    let cc = vec3<f32>(0.9) * (0.45 + 0.7 * clamp(S.y + 0.2, 0.0, 1.0)) * mix(1.0, 0.5, G.a0.z);
    /* облачность 0 = чистое небо: облака появляются только вместе с ползунком */
    col = mix(col, cc, c * mix(0.6, 0.9, G.a0.z) * smoothstep(0.02, 0.2, d.y) * smoothstep(0.0, 0.15, G.a0.z));
  }
  return col;
}

/* Туман отдельно от облачности: ясный штормовой день тоже бывает */
fn fogColor(S: vec3<f32>) -> vec3<f32> {
  return vec3<f32>(0.62, 0.66, 0.70) * (0.3 + 0.9 * clamp(S.y + 0.2, 0.0, 1.0)) * mix(1.0, 0.55, G.a0.z);
}
fn applyFog(col: vec3<f32>, hazeCol: vec3<f32>, dist: f32, S: vec3<f32>) -> vec3<f32> {
  let fd = 0.0012 + 0.02 * G.a1.x * G.a1.x;
  let fc = mix(hazeCol, fogColor(S), smoothstep(0.0, 0.3, G.a1.x));
  return mix(col, fc, 1.0 - exp(-dist * fd));
}

/* Водяная пыль у поверхности при сильном ветре: плотность rho0*exp(-y/H), интеграл вдоль луча */
fn mistColor(S: vec3<f32>) -> vec3<f32> {
  return vec3<f32>(0.82, 0.86, 0.90) * (0.35 + 1.1 * clamp(S.y + 0.2, 0.0, 1.0)) * mix(1.0, 0.6, G.a0.z);
}
fn mistDepth(ye0: f32, yp0: f32, d: f32) -> f32 {
  let H = 4.0;
  let ye = max(ye0, 0.0);
  let yp = max(yp0, 0.0);
  let rho0 = 0.015 * G.a1.y;
  let dy = ye - yp;
  let avg = select(H * (exp(-yp / H) - exp(-ye / H)) / dy, exp(-yp / H), abs(dy) < 0.01);
  return rho0 * d * avg;
}
fn applyMist(col: vec3<f32>, ye: f32, yp: f32, d: f32, S: vec3<f32>) -> vec3<f32> {
  return mix(col, mistColor(S), 1.0 - exp(-mistDepth(ye, yp, d)));
}

fn tone(x0: vec3<f32>) -> vec3<f32> {
  let x = (x0 * (2.51 * x0 + 0.03)) / (x0 * (2.43 * x0 + 0.59) + 0.14);
  return pow(clamp(x, vec3<f32>(0.0), vec3<f32>(1.0)), vec3<f32>(1.0 / 2.2));
}

/* Наклон поверхности воды (dh/dx, dh/dz) в точке x, сглаженный до масштаба foot через mip-уровни */
fn surfSlope(x: vec2<f32>, lod1: f32, lod2: f32) -> vec2<f32> {
  return textureSampleLevel(uNrm1, samp, x / G.b0.x, lod1).xy + textureSampleLevel(uNrm2, samp, x / G.b0.y, lod2).xy;
}

/* Свет и тень на дне от настоящих волн. Луч солнца Tr (уже преломлённый, идёт вниз) входит в воду
   в точке x и попадает на дно в y = x + D*(r0 + K*grad h): наклон волны отклоняет луч.
   Яркость = 1/|det dy/dx|: под гребнем лучи сходятся (светлая жила), под впадиной расходятся (тень).
   blur — размытие толщей воды, м: увеличивает шаг усреднения наклонов, и узор каустики гаснет. */
fn waveCaustic(p: vec3<f32>, Tr: vec3<f32>, blur: f32) -> f32 {
  let K = 0.25;                                  /* 1 - 1/1.33 */
  let D = max(-p.y, 0.0);
  let r0 = Tr.xz / max(-Tr.y, 0.3);
  let foot = max(0.05 * D, 0.4) + blur;                /* мельче этого волны на такой глубине размыты */
  let lod1 = max(log2(foot / (G.b0.x / 256.0)), 0.0);
  let lod2 = max(log2(foot / (G.b0.y / 256.0)), 0.0);
  var x = p.xz - D * r0;
  x = p.xz - D * (r0 + K * surfSlope(x, lod1, lod2));    /* уточнение точки входа луча */
  let sxp = surfSlope(x + vec2<f32>(foot, 0.0), lod1, lod2);
  let sxm = surfSlope(x - vec2<f32>(foot, 0.0), lod1, lod2);
  let szp = surfSlope(x + vec2<f32>(0.0, foot), lod1, lod2);
  let szm = surfSlope(x - vec2<f32>(0.0, foot), lod1, lod2);
  let hxx = (sxp.x - sxm.x) / (2.0 * foot);
  let hzz = (szp.y - szm.y) / (2.0 * foot);
  let hxz = 0.5 * ((sxp.y - sxm.y) + (szp.x - szm.x)) / (2.0 * foot);
  let kd = K * D;
  let det = (1.0 + kd * hxx) * (1.0 + kd * hzz) - kd * kd * hxz * hxz;
  return clamp(1.05 / (abs(det) + 0.2), 0.0, 5.0);
}

/* Мелкий рельеф песка: гряды ~0,9 м с острыми гребнями и рябь ~0,24 м. fp — метров на пиксель,
   деталь гаснет, когда становится мельче пикселя. */
fn floorDetail(p: vec2<f32>, fp: f32) -> f32 {
  let w1 = 1.0 - smoothstep(0.25, 0.7, fp);
  let w2 = 1.0 - smoothstep(0.06, 0.18, fp);
  let w = p + 2.0 * vec2<f32>(vnoise(p * 0.18), vnoise(p * 0.18 + 7.7));
  let ang = 0.9 * (vnoise(p * 0.07 + 3.0) - 0.5);
  let dir = vec2<f32>(cos(ang), sin(ang));
  let a = dot(w, dir);
  var r1 = 1.0 - abs(sin(a * 3.5 + 2.2 * vnoise(w * 0.5)));
  r1 *= r1;
  r1 *= 0.45 + 0.55 * vnoise(w * 0.35 + 4.0);
  let r2 = 0.5 + 0.5 * sin(dot(w, vec2<f32>(cos(ang + 1.1), sin(ang + 1.1))) * 26.0
                              + 4.0 * vnoise(p * 1.5) + 5.0 * r1);
  return 0.07 * w1 * r1 + 0.008 * w2 * r2;
}

/* Дно вдали: его средний цвет под тем же светом, без деталей и каустики. Дёшево и без скачка тона:
   с расстоянием пропадают только детали, а не само дно. */
fn floorColorFar(p: vec3<f32>, S: vec3<f32>) -> vec3<f32> {
  let depth = max(-p.y, 0.0);
  var lit = vec3<f32>(0.0);
  if (S.y > 0.0) {
    let Tr = refract(-S, vec3<f32>(0.0, 1.0, 0.0), 0.75);
    lit = sunColor(S) * max(-Tr.y, 0.0) * exp(-absorb() * depth / max(-Tr.y, 0.3)) * 0.8;
  }
  let amb = vec3<f32>(0.25, 0.35, 0.5) * 0.6 * exp(-absorb() * depth * 0.8) * clamp(S.y + 0.3, 0.15, 1.0);
  return vec3<f32>(0.47, 0.41, 0.29) * (lit + amb);
}

/* Коэффициент размытия дна толщей воды, м размытия на метр пути луча под водой.
   На пути 35 м это ~0.28 м: зерно песка и мелкая рябь гаснут, гряды песка (дюны) остаются видны,
   каустика становится немного мягче. */
const FLOOR_BLUR_K: f32 = 0.008;

/* Цвет дна: песок с грядами и зерном, мягкие луга водорослей.
   Освещение: преломлённое солнце с каустикой от волн + рассеянный свет.
   fp — метров на пиксель на дне, blur — размытие толщей воды, м.
   lite — облегчённый расчёт для вида сверху и дали: без мелкой ряби, зерна и полос листьев,
   которые там размыты толщей воды и не видны. */
fn floorColor(p: vec3<f32>, S: vec3<f32>, t: f32, fp: f32, blur: f32, lite: bool) -> vec3<f32> {
  let q = p.xz;
  let fpEff = max(fp, blur);   /* размытие рассеянием воды складывается с размером пикселя */

  /* нормаль: крупный рельеф (градиент аналитически, floorHD) + мелкая рябь песка */
  let gH = floorHD(q).yz;
  var d0 = 0.0;
  var Nf: vec3<f32>;
  if (lite) {
    Nf = normalize(vec3<f32>(-gH.x, 1.0, -gH.y));
  } else {
    let e2 = 0.04;
    d0 = floorDetail(q, fpEff);
    let dx = floorDetail(q + vec2<f32>(e2, 0.0), fpEff) - d0;
    let dz = floorDetail(q + vec2<f32>(0.0, e2), fpEff) - d0;
    Nf = normalize(vec3<f32>(-gH.x - dx / e2, 1.0, -gH.y - dz / e2));
  }

  /* песок: крупные пятна тона, светлые гребни гряд, зерно */
  let wGrain = 1.0 - smoothstep(0.01, 0.04, fpEff);
  let wMid   = 1.0 - smoothstep(0.05, 0.2, fpEff);
  var alb = mix(vec3<f32>(0.45, 0.37, 0.26), vec3<f32>(0.65, 0.57, 0.41), fbm(q * 0.055));
  if (!lite) {
    alb *= 0.92 + 0.16 * clamp(d0 / 0.07, 0.0, 1.0);
    alb *= 1.0 + wGrain * 0.16 * (vnoise(q * 60.0) - 0.5) + wMid * 0.10 * (vnoise(q * 11.0) - 0.5);
  }

  /* мягкие луга водорослей: пятна двух масштабов, полосы листьев только вблизи */
  let wB = 1.0 - smoothstep(0.1, 0.35, fpEff);
  let grass = smoothstep(0.30, 0.52, fbm(q * 0.055 + 2.0) + 0.30 * (vnoise(q * 0.16 + 4.0) - 0.5));
  var blades = 0.5;
  var gm: f32;
  if (lite) {
    gm = grass * 0.68;
  } else {
    blades = vnoise(vec2<f32>(q.x * 6.0 + 1.6 * sin(t * 0.6 + q.y * 0.3), q.y * 1.1));
    gm = grass * mix(0.68, smoothstep(0.25, 0.65, blades + 0.35 * grass), wB);
  }
  alb = mix(alb, mix(vec3<f32>(0.04, 0.13, 0.05), vec3<f32>(0.09, 0.28, 0.09), blades), gm * 0.95);

  /* свет: под водой солнце светит по преломлённому лучу */
  let depth = max(-p.y, 0.0);
  var lit = vec3<f32>(0.0);
  if (S.y > 0.0) {
    let Tr = refract(-S, vec3<f32>(0.0, 1.0, 0.0), 0.75);
    let c = mix(waveCaustic(p, Tr, blur), 1.0, 0.6 * G.a0.z);    /* под облаками свет рассеянный, узор слабее */
    lit = sunColor(S) * max(dot(Nf, -Tr), 0.0) * exp(-absorb() * depth / max(-Tr.y, 0.3)) * c * 0.8;
  }
  let amb = vec3<f32>(0.25, 0.35, 0.5) * 0.6 * (0.4 + 0.6 * Nf.y)
           * exp(-absorb() * depth * 0.8) * clamp(S.y + 0.3, 0.15, 1.0);
  return alb * (lit + amb);
}
