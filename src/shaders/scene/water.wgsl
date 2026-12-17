/* Вода: смещение вершин по текстурам FFT, козырёк обрушения, нормаль, Френель, отражение неба,
   толща и дно, пена, пыль, туман. */
@group(1) @binding(0) var samp: sampler;
@group(1) @binding(1) var uDisp1: texture_2d<f32>;
@group(1) @binding(2) var uNrm1: texture_2d<f32>;
@group(1) @binding(3) var uFoamTex: texture_2d<f32>;
@group(1) @binding(4) var uDisp2: texture_2d<f32>;
@group(1) @binding(5) var uNrm2: texture_2d<f32>;
@group(1) @binding(6) var uJac: texture_2d<f32>;

struct VIn { @location(0) aPos: vec2<f32> };
struct VOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) vWorld: vec3<f32>,
  @location(1) vRest: vec2<f32>,
  @location(2) vBreak: f32,
};

/* Билинейная выборка уровня 0 с весами во float: 4 texelFetch, повтор плитки — по mod.
   Аппаратный фильтр считает веса в фиксированной точке, а сетка едет вместе с камерой: ближние вершины
   прыгают между ступенями весов (у каскада 1000 м шаг ~15 мм), и с 1 м над водой это видно как дрожь. */
fn bilinFetchD1(uv: vec2<f32>) -> vec4<f32> {
  let sz = vec2<f32>(G.b0.z);
  let n = i32(G.b0.z);
  let x = uv * sz - vec2<f32>(0.5);
  let i = floor(x);
  let f = x - i;
  let a = vec2<i32>(mod2(i, sz.x)) % vec2<i32>(n);
  let b = vec2<i32>(mod2(i + vec2<f32>(1.0), sz.x)) % vec2<i32>(n);
  let t00 = textureLoad(uDisp1, a, 0);
  let t10 = textureLoad(uDisp1, vec2<i32>(b.x, a.y), 0);
  let t01 = textureLoad(uDisp1, vec2<i32>(a.x, b.y), 0);
  let t11 = textureLoad(uDisp1, b, 0);
  return mix(mix(t00, t10, f.x), mix(t01, t11, f.x), f.y);
}
fn bilinFetchD2(uv: vec2<f32>) -> vec4<f32> {
  let sz = vec2<f32>(G.b0.z);
  let n = i32(G.b0.z);
  let x = uv * sz - vec2<f32>(0.5);
  let i = floor(x);
  let f = x - i;
  let a = vec2<i32>(mod2(i, sz.x)) % vec2<i32>(n);
  let b = vec2<i32>(mod2(i + vec2<f32>(1.0), sz.x)) % vec2<i32>(n);
  let t00 = textureLoad(uDisp2, a, 0);
  let t10 = textureLoad(uDisp2, vec2<i32>(b.x, a.y), 0);
  let t01 = textureLoad(uDisp2, vec2<i32>(a.x, b.y), 0);
  let t11 = textureLoad(uDisp2, b, 0);
  return mix(mix(t00, t10, f.x), mix(t01, t11, f.x), f.y);
}

/* Кубический B-сплайн на mip-уровне 0 за 4 билинейные выборки. Волны мелкого каскада у предела
   Найквиста при билинейной фильтрации пульсируют на месте вместо того, чтобы бежать; B-сплайн
   их подавляет и даёт гладкую поверхность. */
fn bspline2(uv0: vec2<f32>) -> vec4<f32> {
  let size = vec2<f32>(G.b0.z);
  var uv = uv0 * size - vec2<f32>(0.5);
  let f = fract(uv);
  uv -= f;
  let xc = cubicW(f.x);
  let yc = cubicW(f.y);
  let c = uv.xxyy + vec4<f32>(-0.5, 1.5, -0.5, 1.5);
  let s = vec4<f32>(xc.xz + xc.yw, yc.xz + yc.yw);
  let o = (c + vec4<f32>(xc.yw, yc.yw) / s) / size.xxyy;
  let s0 = bilinFetchD2(o.xz);
  let s1 = bilinFetchD2(o.yz);
  let s2 = bilinFetchD2(o.xw);
  let s3 = bilinFetchD2(o.yw);
  let sx = s.x / (s.x + s.y);
  let sy = s.z / (s.z + s.w);
  return mix(mix(s3, s2, sx), mix(s1, s0, sx), sy);
}

@vertex fn waterVS(in: VIn) -> VOut {
  let az  = G.b3.x + (in.aPos.x - 0.5) * 2.0 * G.b3.y;
  let psi = mix(G.b3.w, G.b3.z, in.aPos.y);                          /* v = 0 — ближний край, v = 1 — дальний */
  let sp = sin(psi);
  let cp = cos(psi);
  let r = G.b4.x * cp / max(sp, 1e-4);                               /* расстояние от точки под камерой */
  let p0 = G.b4.yz + r * vec2<f32>(cos(az), sin(az));
  let st = r * 2.0 * G.b3.y / G.b5.x;                                /* сторона ячейки вдоль дуги */
  let sr = G.b4.x * (G.b3.w - G.b3.z) / G.b5.y / max(sp * sp, 1e-6); /* сторона ячейки вдоль луча */
  let s = max(st, sr);                                               /* шаг выборки — по большей стороне */
  let lod1 = log2(max(s / (G.b0.x / 256.0), 1.0));
  let lod2 = log2(max(s / (G.b0.y / 256.0), 1.0));
  var d1 = textureSampleLevel(uDisp1, samp, p0 / G.b0.x, lod1);
  var d2 = textureSampleLevel(uDisp2, samp, p0 / G.b0.y, lod2);
  /* у камеры (lod1 < 1) крупный каскад — билинейно с весами во float, к lod1 = 1 — обычная выборка */
  if (lod1 < 1.0) { d1 = mix(bilinFetchD1(p0 / G.b0.x), d1, smoothstep(0.5, 1.0, lod1)); }
  /* у камеры (lod2 < 1) мелкий каскад — через B-сплайн, к lod2 = 1 плавно переходим к обычной выборке */
  if (lod2 < 1.0) { d2 = mix(bspline2(p0 / G.b0.y), d2, smoothstep(0.5, 1.0, lod2)); }
  let d = d1.xyz + d2.xyz;

  /* Обрушение (барашек): где гребень схлопывается, верхушка уходит вперёд по ходу волны.
     Сдвиг ~ квадрату высоты над средним уровнем: двигается только верх, склон нависает. */
  let jc = textureSampleLevel(uJac, samp, p0 / G.b0.x, lod1).xyz;
  let J = (1.0 - jc.x) * (1.0 - jc.y) - jc.z * jc.z;
  let b = 1.0 - smoothstep(G.a2.z - 0.15, G.a2.z + 0.02, J);
  let hp = clamp(d.y / (0.5 * G.a2.y + 0.3), 0.0, 1.5);
  let lip = G.a2.w * b * hp * hp * (0.25 * G.a2.y + 0.2);
  let wd = vec2<f32>(cos(G.a0.y), sin(G.a0.y));

  let world = vec3<f32>(p0.x + d.x + wd.x * lip, d.y - 0.25 * lip * hp, p0.y + d.z + wd.y * lip);
  return VOut(mulVP(world), world, p0, G.a2.w * b);
}

/* Сглаженный якобиан: крупные волны целиком, мелкий каскад — только детали крупнее ~12 м (mip-уровень LODJ,
   уже в jacTex). Пена, обрушение и брызги идут по нему: пенятся гребни волн, а не каждая рябь.
   Уровень выборки — неявный, как у крупного каскада (та же плитка): вызывать только вне ветвлений. */
fn jacLow(p: vec2<f32>) -> f32 {
  let j = textureSample(uJac, samp, p / G.b0.x).xyz;
  return (1.0 - j.x) * (1.0 - j.y) - j.z * j.z;
}
fn breakAt(p: vec2<f32>) -> f32 {
  return 1.0 - smoothstep(G.a2.z - 0.15, G.a2.z + 0.02, jacLow(p));
}

fn rot2(v: vec2<f32>) -> vec2<f32> { return vec2<f32>(0.8 * v.x - 0.6 * v.y, 0.6 * v.x + 0.8 * v.y); }

/* Рябь: пять уровней градиентного шума длиной от 40 см до 1,3 см, вытянутых поперёк ветра.
   Каждый уровень сносится по ветру со скоростью волны своей длины. fp — метров на пиксель:
   уровень включается, когда его деталь крупнее ~3 пикселей. Возвращает градиент высоты dh/dp. */
fn rippleG(p: vec2<f32>, wd: vec2<f32>, fp: f32, t: f32) -> vec2<f32> {
  let Mq = mat2x2<f32>(vec2<f32>(1.6 * wd.x, -wd.y), vec2<f32>(1.6 * wd.y, wd.x));  /* q = Mq*p */
  let Rot = mat2x2<f32>(vec2<f32>(0.8, 0.6), vec2<f32>(-0.6, 0.8));                /* поворот каждого уровня */
  let RMt = transpose(Rot * Mq);   /* (Rot·Mq)^T: градиент повёрнутого шума в координатах p */
  let q = Mq * p;
  var g = vec2<f32>(0.0);
  var s = 2.5;
  var a = 1.0;                                       /* s — 1/длина, м⁻¹; первая длина 40 см */
  for (var i: i32 = 0; i < 5; i = i + 1) {
    let wgt = 1.0 - smoothstep(0.12, 0.35, s * fp);
    if (wgt <= 0.0) { break; }
    let c = sqrt(9.81 / (6.2831853 * s));                     /* скорость волны длиной 1/s */
    var x = (q - vec2<f32>(c * t * 1.6, 0.0)) * s;
    x = Rot * x + vec2<f32>(f32(i) * 11.3, f32(i) * 5.7);
    /* высота уровня wgt*a*n(x)/s, dx/dp = s*Rot*Mq: градиент wgt*a*(Rot*Mq)^T*grad n */
    g += wgt * a * (RMt * gnoiseD(x).yz);
    s *= 2.35;
    a *= 0.85;
  }
  return g;
}

/* Бикубическая выборка красного канала (B-сплайн за 4 выборки): без клеток при увеличении. */
fn bicubicR(uv0: vec2<f32>, size: f32) -> f32 {
  var uv = uv0 * size - vec2<f32>(0.5);
  let f = fract(uv);
  uv -= f;
  let xc = cubicW(f.x);
  let yc = cubicW(f.y);
  let c = uv.xxyy + vec4<f32>(-0.5, 1.5, -0.5, 1.5);
  let s = vec4<f32>(xc.xz + xc.yw, yc.xz + yc.yw);
  let o = (c + vec4<f32>(xc.yw, yc.yw) / s) / size;
  let s0 = textureSampleLevel(uFoamTex, samp, o.xz, 0.0).r;
  let s1 = textureSampleLevel(uFoamTex, samp, o.yz, 0.0).r;
  let s2 = textureSampleLevel(uFoamTex, samp, o.xw, 0.0).r;
  let s3 = textureSampleLevel(uFoamTex, samp, o.yw, 0.0).r;
  let sx = s.x / (s.x + s.y);
  let sy = s.z / (s.z + s.w);
  return mix(mix(s3, s2, sx), mix(s1, s0, sx), sy);
}
/* Плотность накопленной пены: вблизи бикубическая (клетки текстуры не проступают), вдали обычная с mip.
   Вызывать только вне ветвлений. */
fn foamDens(uv: vec2<f32>, texel: f32, fp: f32) -> f32 {
  let mipped = textureSample(uFoamTex, samp, uv).r;
  let wN = 1.0 - smoothstep(0.5 * texel, texel, fp);
  if (wN > 0.0) { return mix(mipped, bicubicR(uv, G.b0.w), wN); }
  return mipped;
}

/* Координаты фактуры пены: вдоль хода волны wd растянуты в 1,5 раза и искривлены медленными завихрениями. */
fn foamWarp(p: vec2<f32>, wd: vec2<f32>, t: f32) -> vec2<f32> {
  let q = vec2<f32>(dot(p, wd) / 1.5, dot(p, vec2<f32>(-wd.y, wd.x)));
  return q + 0.9  * vec2<f32>(gnoise(q * 0.23 + vec2<f32>(t * 0.03, 0.0)), gnoise(q * 0.23 + vec2<f32>(31.7 - t * 0.03, 11.3)))
           + 0.25 * vec2<f32>(gnoise(q * 0.9 + vec2<f32>(5.1, 0.0)), gnoise(q * 0.9 + vec2<f32>(17.9, 7.7)));
}

/* То же искажение с якобианом d(координата фактуры)/d(p) — для градиента высоты клубов (объёмность). */
struct WarpGrad { q: vec2<f32>, jac: mat2x2<f32> }
fn foamWarpGrad(p: vec2<f32>, wd: vec2<f32>, t: f32) -> WarpGrad {
  let q = vec2<f32>(dot(p, wd) / 1.5, dot(p, vec2<f32>(-wd.y, wd.x)));
  let a = gnoiseD(q * 0.23 + vec2<f32>(t * 0.03, 0.0));
  let b = gnoiseD(q * 0.23 + vec2<f32>(31.7 - t * 0.03, 11.3));
  let c = gnoiseD(q * 0.9 + vec2<f32>(5.1, 0.0));
  let d = gnoiseD(q * 0.9 + vec2<f32>(17.9, 7.7));
  let wq = q + 0.9 * vec2<f32>(a.x, b.x) + 0.25 * vec2<f32>(c.x, d.x);
  let k1 = 0.9 * 0.23;
  let k2 = 0.25 * 0.9;
  let Jq = mat2x2<f32>(
    vec2<f32>(1.0 + k1 * a.y + k2 * c.y, k1 * b.y + k2 * d.y),
    vec2<f32>(k1 * a.z + k2 * c.z, 1.0 + k1 * b.z + k2 * d.z)
  );
  let M = mat2x2<f32>(vec2<f32>(wd.x / 1.5, -wd.y), vec2<f32>(wd.y / 1.5, wd.x));
  return WarpGrad(wq, Jq * M);
}

/* Вид пены по плотности dens (0..1). x: непрозрачность, y: яркость, z: фактура волокон. */
fn foamLook(p: vec2<f32>, dens: f32, wd: vec2<f32>, fp: f32, t: f32) -> vec3<f32> {
  let wM = 1.0 - smoothstep(1.0, 3.0, fp);
  let M = clamp(0.5 + wM * 1.6 * (0.6 * gnoise(p / 19.0 + vec2<f32>(3.3, -1.7))
            + 0.4 * gnoise(vec2<f32>(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y) / 7.0 + vec2<f32>(9.1, 4.2))), 0.0, 1.0);
  let d = clamp(dens * mix(0.25 + 1.5 * M, 1.0, dens * dens), 0.0, 1.0);

  let w = foamWarp(p, wd, t);
  var s = 0.45;
  var a = 1.0;
  var tot = 0.0;
  var fine = 0.0;
  var fa = 1.0;
  var x = w * s;
  for (var i: i32 = 0; i < 8; i = i + 1) {
    let wgt = 1.0 - smoothstep(0.12, 0.35, s * fp);
    if (wgt <= 0.0) { break; }                               /* более мелкие октавы тем более не видны */
    let nz = gnoise(x + vec2<f32>(f32(i) * 17.3, -f32(i) * 9.1));
    if (i < 5) { tot += wgt * a * nz; }
    else { fine += wgt * fa * nz; fa *= 0.6; }
    x = rot2(x) * 2.2;             /* поворот каждой октавы: решётка не читается */
    s *= 2.2;
    a *= 0.6;
  }
  let T = clamp(0.5 + 1.1 * tot, 0.0, 1.0);
  /* фактура только рвёт существующую пену: её вклад гаснет вместе с плотностью, при d = 0 пены нет */
  let al = smoothstep(0.18, 0.80, d + (T - 0.5) * (0.15 + 0.85 * (1.0 - d)) * min(d / 0.3, 1.0));
  return vec3<f32>(al, (0.80 + 0.20 * al) * (0.86 + 0.28 * T) * (1.0 + 0.35 * fine), T);
}

/* Клубы пены: высота 0..1, мягкие выпуклости без острых складок; grad — d(высота)/d(p).
   Аналитический градиент через gnoiseD заменяет вторую выборку высоты со сдвигом к солнцу. */
struct ClumpGrad { h: f32, w: f32, grad: vec2<f32> }
fn foamClumpsGrad(p: vec2<f32>, fp: f32) -> ClumpGrad {
  var h = 0.0;
  var nrm = 0.0;
  var g = vec2<f32>(0.0);
  var s = 6.0;
  var a = 0.5;
  var x = p * s;
  var Rt = mat2x2<f32>(vec2<f32>(1.0, 0.0), vec2<f32>(0.0, 1.0));   /* (Rot^i)^T */
  let RotT = mat2x2<f32>(vec2<f32>(0.8, -0.6), vec2<f32>(0.6, 0.8));
  var w = 0.0;
  for (var i: i32 = 0; i < 5; i = i + 1) {
    let wgt = 1.0 - smoothstep(0.12, 0.35, s * fp);
    if (i == 0) { w = wgt; }
    if (wgt <= 0.0) { break; }
    let nd = gnoiseD(x + vec2<f32>(f32(i) * 7.1, f32(i) * 3.3));
    h += wgt * a * nd.x;
    g += (wgt * a * s) * (Rt * nd.yz);
    nrm += a;
    x = rot2(x) * 2.2;
    Rt = Rt * RotT;
    s *= 2.2;
    a *= 0.55;
  }
  let nrmS = max(nrm, 1e-4);
  let hn = 0.5 + 0.9 * h / nrmS;
  let gs = select(0.0, 0.9 / nrmS, hn > 0.0 && hn < 1.0);
  return ClumpGrad(clamp(hn, 0.0, 1.0), w, g * gs);
}

/* Пузыри в тающей пене: круглые просветы по расстоянию до случайной точки клетки (F1).
   Итог: x — дырка 0..1, y — светлая стенка 0..1. */
fn bubbleLayer(p: vec2<f32>, cell: f32, fp: f32) -> vec2<f32> {
  let fpc = fp / cell;                                     /* пиксель в долях клетки */
  let fade = 1.0 - smoothstep(0.12, 0.35, fpc);
  if (fade <= 0.0) { return vec2<f32>(0.0); }
  let x = p / cell;
  let i = floor(x);
  let f = x - i;
  var hole = 0.0;
  var rim = 0.0;
  for (var yy: i32 = -1; yy <= 1; yy = yy + 1) {
    for (var xx: i32 = -1; xx <= 1; xx = xx + 1) {
      let g = vec2<f32>(f32(xx), f32(yy));
      let rk = hash22(i + g + vec2<f32>(57.0, 113.0));          /* радиус и «есть ли пузырь» */
      if (rk.y > 0.35) { continue; }
      let r = 0.5 * mix(0.35, 1.0, rk.x);                  /* в долях клетки */
      let depth = mix(0.6, 1.0, hash22(i + g + vec2<f32>(31.0, 7.0)).x);   /* своя глубина */
      let d = length(g + hash22(i + g) - f);               /* до случайной точки клетки */
      /* профиль: глубже в центре, к краю сходит на нет; ширина края max(0.4r, 1.5 пикселя) */
      let R = 0.6 * r + max(0.4 * r, 1.5 * fpc);
      hole = max(hole, depth * (1.0 - smoothstep(0.0, R, d)));
      /* светлая стенка: тонкое мягкое кольцо у d ≈ r */
      let rw = max(0.15 * r, fpc);
      rim = max(rim, 1.0 - smoothstep(0.0, rw, abs(d - r)));
    }
  }
  return vec2<f32>(hole, rim) * fade;
}
/* Два слоя с некратным шагом (клетки 3,5 и 8 см), берётся наибольший. p — в метрах. */
fn bubbles(p: vec2<f32>, fp: f32) -> vec2<f32> {
  return max(bubbleLayer(p, 0.035, fp), bubbleLayer(p + vec2<f32>(3.7, 1.9), 0.08, fp));
}

@fragment fn waterFS(in: VOut) -> @location(0) vec4<f32> {
  let fpx = length(fwidth(in.vRest));   /* метров на пиксель; считаем вне ветвлений */
  /* Режим сетки: линии красятся по высоте (впадина тёмная, гребень светлый), оранжевым — зона обрушения */
  if (G.b1.w > 0.5) {
    let hW = clamp(in.vWorld.y / (0.5 * G.a2.y + 0.3), -1.0, 1.0) * 0.5 + 0.5;
    var cW = mix(vec3<f32>(0.10, 0.45, 0.60), vec3<f32>(0.75, 0.95, 1.00), hW);
    cW = mix(cW, vec3<f32>(1.0, 0.55, 0.15), clamp(in.vBreak * 1.5, 0.0, 1.0));
    return vec4<f32>(cW, 1.0);
  }
  let t = G.a0.x;
  let S = G.sun.xyz;

  /* Нормаль и якобиан из двух каскадов FFT */
  let uv1 = in.vRest / G.b0.x;
  let uv2 = in.vRest / G.b0.y;
  let n1 = textureSample(uNrm1, samp, uv1);
  let n2 = textureSample(uNrm2, samp, uv2);
  let cJ = textureSample(uDisp1, samp, uv1).w + textureSample(uDisp2, samp, uv2).w;
  let sx = n1.x + n2.x;
  let sz = n1.y + n2.y;
  let aJ = n1.z + n2.z;
  let bJ = n1.w + n2.w;
  let J = (1.0 - aJ) * (1.0 - bJ) - cJ * cJ;
  var N = normalize(vec3<f32>(-(cJ * sz + (1.0 - bJ) * sx), max(J, 0.15), -(cJ * sx + (1.0 - aJ) * sz)));

  let Vto = G.cam.xyz - in.vWorld;
  let dist = length(Vto);
  let V = Vto / dist;

  /* Геометрическая нормаль треугольника (не зависит от интерполяции), повёрнутая вверх. */
  var NgUp = normalize(cross(dpdx(in.vWorld), dpdy(in.vWorld)));
  if (NgUp.y < 0.0) { NgUp = -NgUp; }

  /* Рябь: нормаль из аналитического градиента высоты ряби; без производных и текстур */
  if (G.b1.z > 0.0) {
    let wdR = vec2<f32>(cos(G.a0.y), sin(G.a0.y));
    let gR = rippleG(in.vRest, wdR, fpx, t);
    N = normalize(N + vec3<f32>(-gR.x, 0.0, -gR.y) * 0.06 * G.b1.z);
  }

  N = normalize(mix(N, vec3<f32>(0.0, 1.0, 0.0), clamp(1.0 - exp(-dist * 0.0025), 0.0, 0.6)));

  /* Пена из накопленной текстуры: родилась на гребне, тает позади него. */
  let tx1 = G.b0.x / G.b0.w;
  let wp1 = 0.35 * tx1 * vec2<f32>(gnoise(in.vRest / (1.3 * tx1)), gnoise(in.vRest / (1.3 * tx1) + 7.7));
  let fPers = foamDens((in.vRest + wp1) / G.b0.x, tx1, fpx);

  /* Белая вода — только узкая зона обрушения на переднем склоне у самой вершины. */
  let wd = vec2<f32>(cos(G.a0.y), sin(G.a0.y));
  let stp = 0.6;
  let ww = max(0.9 * breakAt(in.vRest - wd * stp),
               max(0.65 * breakAt(in.vRest - wd * 2.0 * stp), 0.4 * breakAt(in.vRest - wd * 3.0 * stp)));

  /* Поверхность видна снизу: камера под водой или часть объектива под волной. */
  let fromBelow = G.a1.w > 0.5 || (dot(NgUp, V) < 0.0 && in.vBreak < 0.05);
  if (fromBelow) {
    let I = -V;                                  /* от камеры к поверхности */
    let Nd = -N;                                 /* нормаль в сторону камеры */
    let body = underColor(reflect(I, Nd), S);
    let Tr = refract(I, Nd, 1.33);               /* из воды в воздух; нулевой вектор — полное отражение */
    var cU = body;
    if (dot(Tr, Tr) > 1e-4) {
      let Fu = 0.02 + 0.98 * pow(1.0 - clamp(dot(Tr, N), 0.0, 1.0), 5.0);
      cU = mix(skyCol(normalize(vec3<f32>(Tr.x, max(Tr.y, 0.01), Tr.z)), S), body, Fu);
    }
    cU *= 1.0 - 0.55 * clamp(textureSampleLevel(uFoamTex, samp, in.vRest / G.b0.x, 0.0).r, 0.0, 1.0);
    return vec4<f32>(tone(underFog(cU, I, dist, S)), 1.0);
  }
  /* козырёк обрушения: нормаль из реальной геометрии (NgUp, к камере) */
  let Ng = select(NgUp, -NgUp, dot(NgUp, V) < 0.0);
  N = normalize(mix(N, Ng, clamp(in.vBreak * 1.5, 0.0, 1.0) * 0.6));
  let nv = dot(N, V);
  if (nv < 0.02) { N = normalize(N + V * (0.02 - nv)); }

  /* Френель и отражение неба */
  let cosv = clamp(dot(N, V), 0.0, 1.0);
  let F = 0.02 + 0.98 * pow(1.0 - cosv, 5.0);
  var R = reflect(-V, N);
  R.y = max(R.y, 0.01);
  let refl = skyCol(normalize(R), S);

  /* Преломление: толща воды и дно */
  let sunI = clamp(S.y + 0.2, 0.0, 1.0) * mix(1.0, 0.4, G.a0.z);
  let T = refract(-V, N, 0.75);
  var under = vec3<f32>(0.0);
  var depthHere = 1000.0;
  /* ветвь, а не select: аргументы select вычисляются всегда, а floorH (шум дна) при выключенном дне не нужен */
  var hFloor = 0.0;
  if (G.a0.w > 0.5) { hFloor = in.vWorld.y - floorH(in.vWorld.xz); }
  if (hFloor > 0.0) {
    depthHere = hFloor;
    let ty = max(-T.y, 0.1);
    var len = depthHere / ty;
    for (var i: i32 = 0; i < 3; i = i + 1) {
      let q = in.vWorld + T * len;
      len = (in.vWorld.y - floorH(q.xz)) / ty;
    }
    var p = in.vWorld + T * len;
    p.y = floorH(p.xz);
    len = length(p - in.vWorld);
    var fc = floorColorFar(p, S);
    if (dist < 400.0) {
      fc = mix(floorColor(p, S, t, fpx * (1.0 + len / dist), FLOOR_BLUR_K * len, true), fc, smoothstep(150.0, 400.0, dist));
    }
    let absV = exp(-(absorb() + vec3<f32>(SCATTER_FLOOR)) * len);
    let scat = vec3<f32>(0.02, 0.16, 0.19) * (0.25 + 0.75 * sunI);
    under = fc * absV + scat * (1.0 - exp(-SCATTER_FLOOR * len));
  } else {
    under = vec3<f32>(0.004, 0.03, 0.06) * (0.4 + 0.6 * sunI);
  }

  /* Подповерхностное рассеяние: свет сквозь гребни, ярче против солнца. */
  let hN = clamp(in.vWorld.y / (0.5 * G.a2.y + 0.3), -1.0, 1.0) * 0.5 + 0.5;
  let back = pow(clamp(dot(-V.xz, normalize(S.xz + vec2<f32>(1e-4))), 0.0, 1.0), 4.0);
  under += vec3<f32>(0.03, 0.38, 0.33) * hN * hN * (0.2 + 1.3 * back) * sunI;

  var col = under * (1.0 - F) + refl * F;

  /* Белая вода сползает по переднему склону */
  let front = smoothstep(0.0, 0.25, dot(N.xz, wd));
  let whiteWater = G.a2.w * front * ww;

  /* Плотность пены -> вид */
  let thick = clamp(fPers - 1.0, 0.0, 3.0) / 3.0;
  let dens = max(min(fPers, 1.0), whiteWater);
  var fl = vec3<f32>(0.0, 1.0, 0.5);
  var foam = 0.0;
  if (dens > 1e-3) {
    fl = foamLook(in.vRest, dens, wd, fpx, t);
    foam = clamp(fl.x * G.b1.x, 0.0, 1.0);
  }

  /* Фактура внутри пены */
  var foamShade = 1.0;
  var foamTint = vec3<f32>(1.0);
  var foamN = N;
  if (G.b1.y > 0.0 && foam > 0.0) {
    let wg = foamWarpGrad(in.vRest, wd, t);
    let fw0 = wg.q;
    let cl0 = foamClumpsGrad(fw0, fpx);
    let h0 = cl0.h;
    let wC = cl0.w;
    let grad = transpose(wg.jac) * cl0.grad;   /* d(высота)/d(vRest) */
    let age = 1.0 - smoothstep(0.7, 1.6, max(fPers, whiteWater * 2.0));
    let k = G.b1.y * wC * mix(0.25, 1.0, age);
    let sunXZ = normalize(S.xz + vec2<f32>(1e-4));
    let side = clamp(-dot(grad, sunXZ) * 0.12, -1.0, 1.0);
    let bb = bubbles(fw0 * vec2<f32>(1.5, 1.0), fpx);
    let kb = G.b1.y * mix(0.25, 1.0, age) * smoothstep(0.08, 0.3, foam);
    /* Рельеф клубов: наклон нормали только для освещения пены; свежая пена слабее (age), вдали гаснет (wC) */
    let bk = clamp(grad * (0.5 * G.b1.y * wC * mix(0.5, 1.0, age)), vec2<f32>(-0.9), vec2<f32>(0.9));
    foamN = normalize(N + vec3<f32>(-bk.x, 0.0, -bk.y));
    foamShade = 1.0 + k * (0.16 * side + 0.14 * (h0 - 0.5)) + 0.20 * kb * bb.y;
    foamTint = mix(vec3<f32>(1.0), vec3<f32>(0.84, 0.92, 0.97), kb * bb.x * 0.8);
    foam *= 1.0 - kb * bb.x;
  }

  var alpha = 1.0;
  if (G.a0.w > 0.5) {
    let sh = 1.0 - smoothstep(0.0, 1.0, depthHere);
    let wv = 0.5 + 0.5 * sin(depthHere * 8.0 - t * 1.5 + vnoise(in.vRest * 0.6) * 6.0);
    foam = max(foam, sh * (0.4 + 0.6 * wv * fl.z) * G.b1.x);
    alpha = smoothstep(0.0, 0.3, depthHere);
  }
  let foamCol = vec3<f32>(0.85, 0.9, 0.95) * (0.35 + 1.3 * sunI) * mix(0.94, fl.y, G.b1.y)
               * (0.72 + 0.4 * clamp(dot(foamN, S), 0.0, 1.0)) * (1.0 + 0.12 * thick) * foamShade * foamTint;
  col = mix(col, foamCol, foam);

  /* Водяная пыль и туман */
  col = mix(col, mistColor(S), G.a1.y * clamp(fPers * 1.2, 0.0, 1.0) * 0.5);
  col = applyMist(col, G.cam.y, in.vWorld.y, dist, S);
  col = applyFog(col, skyCol(normalize(vec3<f32>(-V.x, 0.02, -V.z)), S), dist, S);

  return vec4<f32>(tone(col), alpha);
}
