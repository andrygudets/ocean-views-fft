uniform sampler2D uDisp1, uFoamTex, uDisp2;   /* uNrm1, uNrm2, uL1, uL2 объявлены в LIGHTING */
uniform sampler2D uJac;   /* составляющие сглаженного якобиана (A, B, C) на плитке крупного каскада */
uniform float uFoamK, uHs, uJBreak, uBreak, uTex;   /* uTex: ползунок «Фактура пены» */
uniform vec2 uDriftPos;   /* интеграл сноса пены течением по ветру, м: D = ∫0,03·U·ветер dt (как в foam.frag) */
uniform vec2 uWindTime;   /* интеграл единичного вектора ветра, с: W = ∫ветер dt — фазовый снос ряби */
uniform float uAgeK, uLaceK, uHoleOn;   /* ползунок «Распад пены»: множители порога возраста и кружева, включение просветов */
uniform float uTexN;    /* сторона текстур FFT (N); объявлена и в water.vert */
uniform float uFoamN;   /* сторона текстуры пены (FOAM_N) */
uniform float uWire;   /* 1 — режим сетки */
uniform float uRipple;   /* сила ряби: ползунок × зависимость от ветра; 0 — ряби нет */
uniform vec3 uCam;
in vec3 vWorld;
in vec2 vRest;
in float vBreak;
out vec4 frag;

/* Обрушается ли гребень в точке p (якобиан двух каскадов ниже порога обрушения) */
/* Сглаженный якобиан: крупные волны целиком, мелкий каскад — только детали крупнее ~12 м (mip-уровень LODJ,
   уже в jacTex). Пена, обрушение и брызги идут по нему: пенятся гребни волн, а не каждая рябь.
   Уровень выборки — неявный, как у крупного каскада (та же плитка): вызывать только вне ветвлений. */
float jacLow(vec2 p){
  vec3 j = texture(uJac, p / uL1).xyz;
  return (1.0 - j.x) * (1.0 - j.y) - j.z * j.z;
}
float breakAt(vec2 p){
  return 1.0 - smoothstep(uJBreak - 0.15, uJBreak + 0.02, jacLow(p));
}

/* Рябь: пять уровней градиентного шума длиной от 40 см до 1,3 см, вытянутых поперёк ветра.
   Каждый уровень сносится по ветру накопленным смещением D = ∫0,03·U·ветер dt (тем же, что несёт пену)
   и сверх того своей фазовой скоростью c по накопленному времени ветра W = ∫ветер dt. Рябь едет на том
   же течении, что и пена, и бежит впереди неё со своей скоростью; у сантиметровой ряби поверхностное
   натяжение даёт скорость больше, чем по одной гравитации (наименьшая фазовая скорость ~0,23 м/с при
   длине ~1,7 см). fp — метров на пиксель: уровень включается, когда его деталь крупнее ~3 пикселей.
   Возвращает градиент высоты dh/dp сразу, за один проход: градиентный шум с производной (gnoiseD)
   и цепочка через поворот уровня, растяжение 1,6 вдоль ветра и амплитуду 1/s. */
vec2 rippleG(vec2 p, vec2 wd, float fp){
  mat2 Mq = mat2(1.6 * wd.x, -wd.y, 1.6 * wd.y, wd.x);         /* q = Mq*p: вдоль ветра короче — гребешки поперёк ветра */
  mat2 Rot = mat2(0.8, 0.6, -0.6, 0.8);                         /* поворот каждого уровня */
  mat2 RM = Rot * Mq;
  vec2 q = Mq * (p - uDriftPos);                                /* мир сдвинут на D до перехода в оси ветра */
  vec2 wq = Mq * uWindTime;                                     /* время ветра в тех же осях; Mq·wd = (1,6, 0) */
  vec2 g = vec2(0.0);
  float s = 2.5, a = 1.0;                                       /* s — 1/длина, м⁻¹; первая длина 40 см */
  for (int i = 0; i < 5; i++){
    float wgt = 1.0 - smoothstep(0.12, 0.35, s * fp);
    if (wgt <= 0.0) break;
    float kw = 6.2831853 * s;                                   /* волновое число волны длиной 1/s */
    float c = sqrt(9.81 / kw + 7.4e-5 * kw);                    /* капиллярно-гравитационная фазовая скорость, м/с */
    vec2 x = (q - c * wq) * s;                                  /* сдвиг D + c·W в метрах до растяжения 1,6 */
    x = Rot * x + vec2(float(i) * 11.3, float(i) * 5.7);
    /* высота уровня wgt*a*n(x)/s, dx/dp = s*Rot*Mq: градиент wgt*a*(Rot*Mq)^T*grad n — наклон у уровней одинаковый */
    g += wgt * a * (gnoiseD(x).yz * RM);
    s *= 2.35;
    a *= 0.85;
  }
  return g;
}

/* Бикубическая выборка красного канала (B-сплайн за 4 выборки): без клеток при увеличении. size — размер текстуры */
float bicubicR(sampler2D tex, vec2 uv, float size){
  uv = uv * size - 0.5;
  vec2 f = fract(uv);
  uv -= f;
  vec4 xc = cubicW(f.x), yc = cubicW(f.y);
  vec4 c = uv.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 o = (c + vec4(xc.yw, yc.yw) / s) / size;
  float s0 = textureLod(tex, o.xz, 0.0).r, s1 = textureLod(tex, o.yz, 0.0).r;
  float s2 = textureLod(tex, o.xw, 0.0).r, s3 = textureLod(tex, o.yw, 0.0).r;
  float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
  return mix(mix(s3, s2, sx), mix(s1, s0, sx), sy);
}
/* Кубический B-сплайн уровня 0, все 4 канала, за 4 билинейные выборки (как bspline в water.vert,
   здесь — аппаратные веса textureLod). Только textureLod: можно звать и внутри ветвлений. */
vec4 bspline4(sampler2D tex, vec2 uv){
  vec2 size = vec2(uTexN);
  uv = uv * size - 0.5;
  vec2 f = fract(uv);
  uv -= f;
  vec4 xc = cubicW(f.x), yc = cubicW(f.y);
  vec4 c = uv.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 o = (c + vec4(xc.yw, yc.yw) / s) / size.xxyy;
  vec4 s0 = textureLod(tex, o.xz, 0.0), s1 = textureLod(tex, o.yz, 0.0);
  vec4 s2 = textureLod(tex, o.xw, 0.0), s3 = textureLod(tex, o.yw, 0.0);
  float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
  return mix(mix(s3, s2, sx), mix(s1, s0, sx), sy);
}

/* Плотность накопленной пены: вблизи бикубическая (клетки текстуры не проступают), вдали обычная с mip.
   texel — размер клетки в метрах, fp — метров на пиксель. Вызывать только вне ветвлений. */
float foamDens(sampler2D tex, vec2 uv, float texel, float fp){
  float mipped = texture(tex, uv).r;
  float wN = 1.0 - smoothstep(0.5 * texel, texel, fp);
  return (wN > 0.0) ? mix(mipped, bicubicR(tex, uv, uFoamN), wN) : mipped;
}

/* Координаты фактуры пены: вдоль хода волны wd растянуты в 1,15 раза (сильнее растяжение давало «гребёнки»)
   и искривлены завихрениями.
   Узор статичен: он едет только вместе с пеной (p — уже сдвинутые дрейфом координаты, см. pT в main),
   а меняется лишь потому, что пороги зависят от плотности и возраста. Общие для волокон (foamLook),
   клубов (foamClumpsD) и пузырей: они лежат одинаково. 4 вызова gnoise. */
vec2 foamWarp(vec2 p, vec2 wd){
  vec2 q = vec2(dot(p, wd) / 1.15, dot(p, vec2(-wd.y, wd.x)));
  return q + 0.9  * vec2(gnoise(q * 0.23), gnoise(q * 0.23 + vec2(31.7, 11.3)))
           + 0.25 * vec2(gnoise(q * 0.9 + vec2(5.1, 0.0)), gnoise(q * 0.9 + vec2(17.9, 7.7)));
}

/* Вид пены по плотности dens (0..1). Формула проверена на картинках в numpy до переноса сюда.
   x: непрозрачность, y: яркость, z: фактура волокон.
   - крупная неравномерность (19 м и 7 м): редкая пена ложится пятнами, а не ровным слоем;
   - волокна вытянуты вдоль хода волны wd и искривлены медленными завихрениями;
   - прозрачность плавная: плотная пена сплошная, редкая — полупрозрачная вуаль из волокон;
   - мелкие октавы (4 см .. 9 мм) дают только мягкую зернистость яркости.
   fp — метров на пиксель: октава включается, когда её деталь крупнее ~3 пикселей.
   p — координаты фактуры (сдвинутые дрейфом), w — они же после foamWarp (считаются один раз в main). */
vec3 foamLook(vec2 p, vec2 w, float dens, float fp){
  float wM = 1.0 - smoothstep(1.0, 3.0, fp);
  float M = clamp(0.5 + wM * 1.6 * (0.6 * gnoise(p / 19.0 + vec2(3.3, -1.7))
            + 0.4 * gnoise(vec2(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y) / 7.0 + vec2(9.1, 4.2))), 0.0, 1.0);
  float d = clamp(dens * mix(0.25 + 1.5 * M, 1.0, dens * dens), 0.0, 1.0);

  float s = 0.45, a = 1.0, tot = 0.0, fine = 0.0, fa = 1.0;
  vec2 x = w * s;
  for (int i = 0; i < 8; i++){
    float wgt = 1.0 - smoothstep(0.12, 0.35, s * fp);
    if (wgt <= 0.0) break;                               /* более мелкие октавы тем более не видны */
    float n = gnoise(x + vec2(float(i) * 17.3, -float(i) * 9.1));
    if (i < 5) tot += wgt * a * n;
    else { fine += wgt * fa * n; fa *= 0.6; }
    x = mat2(0.8, 0.6, -0.6, 0.8) * x * 2.2;             /* поворот каждой октавы: решётка не читается */
    s *= 2.2;
    a *= 0.6;
  }
  float T = clamp(0.5 + 1.1 * tot, 0.0, 1.0);
  /* фактура только рвёт существующую пену: её вклад гаснет вместе с плотностью, при d = 0 пены нет */
  float al = smoothstep(0.18, 0.80, d + (T - 0.5) * (0.15 + 0.85 * (1.0 - d)) * min(d / 0.3, 1.0));
  return vec3(al, (0.80 + 0.20 * al) * (0.86 + 0.28 * T) * (1.0 + 0.35 * fine), T);   /* волокна видны и внутри плотной пены */
}

/* Клубы пены: высота 0..1, мягкие выпуклости без острых складок (острые давали «червячков»).
   p — уже в координатах foamWarp (вытянуты вдоль хода волны, как волокна). 5 уровней от ~17 см до ~7 мм,
   каждый повёрнут; мелкие и слабые: крупные круглые клубы с ярким и тёмным боком выглядели как пузыри.
   Высота и её градиент по p — за один проход (gnoiseD, по одному вызову на уровень): градиент даёт
   светлый бок к солнцу без второй оценки клубов. Итог: vec3(высота, dh/dp).
   fp — метров на пиксель (мелкое гаснет вдали). w — вес фактуры: 0, когда даже крупные комки мельче пикселя. */
vec3 foamClumpsD(vec2 p, float fp, out float w){
  float h = 0.0, nrm = 0.0, s = 6.0, a = 0.5;
  vec2 g = vec2(0.0);
  mat2 M = mat2(6.0, 0.0, 0.0, 6.0);                          /* x = M * p на текущем уровне */
  mat2 R2 = mat2(0.8, 0.6, -0.6, 0.8) * 2.2;
  w = 0.0;
  for (int i = 0; i < 5; i++){
    float wgt = 1.0 - smoothstep(0.12, 0.35, s * fp);
    if (i == 0) w = wgt;
    if (wgt <= 0.0) break;
    vec3 n = gnoiseD(M * p + vec2(float(i) * 7.1, float(i) * 3.3));
    h += wgt * a * n.x;
    g += wgt * a * (n.yz * M);                                 /* M^T * grad: по цепочке */
    nrm += a;
    M = R2 * M;
    s *= 2.2;
    a *= 0.55;
  }
  float k = 0.9 / max(nrm, 1e-4);
  return vec3(clamp(0.5 + k * h, 0.0, 1.0), k * g);
}

/* Пузыри в тающей пене: пузыри лопаются и оставляют круглые просветы разного размера с тонкой
   светлой стенкой вокруг. Мягкие круглые дырки по расстоянию до случайной точки клетки (F1),
   а не по границам клеток: сетки-«сеточки» нет. В клетке — случайная точка, случайный радиус
   (0,35–1 половины клетки), своя глубина 0,6–1 и пузырь примерно в 35 % клеток; соседи 3x3 — пузырь
   может выходить за клетку. Дырка глубже всего в центре и сходит на нет к краю, без плоской серой заливки
   и без жёсткого порога; край не уже ~1,5 пикселя. Слой гаснет, когда клетка мельче ~3 пикселей.
   p — координаты в метрах; cell — сторона клетки, м. Итог: x — дырка 0..1, y — светлая стенка 0..1. */
vec2 bubbleLayer(vec2 p, float cell, float fp){
  float fpc = fp / cell;                                     /* пиксель в долях клетки */
  float fade = 1.0 - smoothstep(0.12, 0.35, fpc);
  if (fade <= 0.0) return vec2(0.0);
  vec2 x = p / cell;
  vec2 i = floor(x), f = x - i;
  float hole = 0.0, rim = 0.0;
  for (int yy = -1; yy <= 1; yy++){
    for (int xx = -1; xx <= 1; xx++){
      vec2 g = vec2(float(xx), float(yy));
      vec2 rk = hash22(i + g + vec2(57.0, 113.0));          /* радиус и «есть ли пузырь» */
      if (rk.y > 0.35) continue;
      float r = 0.5 * mix(0.35, 1.0, rk.x);                  /* в долях клетки */
      float depth = mix(0.6, 1.0, hash22(i + g + vec2(31.0, 7.0)).x);   /* своя глубина: не все одного серого */
      float d = length(g + hash22(i + g) - f);               /* до случайной точки клетки */
      /* профиль: глубже в центре, к краю сходит на нет; ширина края max(0.4r, 1.5 пикселя) */
      float R = 0.6 * r + max(0.4 * r, 1.5 * fpc);
      hole = max(hole, depth * (1.0 - smoothstep(0.0, R, d)));   /* показатель 1: тёмная середина шире */
      /* светлая стенка: тонкое мягкое кольцо у d ≈ r — по внутреннему краю дырки и чуть снаружи */
      float rw = max(0.15 * r, fpc);
      rim = max(rim, 1.0 - smoothstep(0.0, rw, abs(d - r)));
    }
  }
  return vec2(hole, rim) * fade;
}
/* Два слоя с некратным шагом (клетки 3,5 и 8 см: пузыри ~1,2–3,5 и ~2,8–8 см), берётся наибольший. p — в метрах. */
vec2 bubbles(vec2 p, float fp){
  return max(bubbleLayer(p, 0.035, fp), bubbleLayer(p + vec2(3.7, 1.9), 0.08, fp));
}

/* Плот мелких пузырей свежей пены (ближний ярус): пузыри 1–10 мм как мелкая светотень — купола светлее,
   промежутки между ними темнее. Расстояние до случайной точки клетки в долях радиуса пузыря (F1),
   берётся ближайший; мягкий край, без границ клеток; узор статичен. Слой гаснет, когда клетка мельче
   ~3 пикселей. Блик солнца — только на куполах, по нормали купола, слабый; гаснет у пузырей мельче
   ~2–3 пикселей. Без радужной плёнки. Hl — полувектор солнце–взгляд в осях p (вдоль ветра, вверх, поперёк).
   Итог: x — поправка яркости (около ±0,1), y — блик 0..1. */
vec2 raftLayer(vec2 p, float cell, float fp, vec3 Hl){
  float fpc = fp / cell;
  float fade = 1.0 - smoothstep(0.12, 0.35, fpc);
  if (fade <= 0.0) return vec2(0.0);
  vec2 x = p / cell;
  vec2 i = floor(x), f = x - i;
  float best = 8.0, br = 0.5;
  vec2 bv = vec2(0.0);
  for (int yy = -1; yy <= 1; yy++){
    for (int xx = -1; xx <= 1; xx++){
      vec2 g = vec2(float(xx), float(yy));
      float r = 0.5 * mix(0.4, 1.0, hash22(i + g + vec2(41.0, 17.0)).x);   /* радиус в долях клетки */
      vec2 v = g + hash22(i + g) - f;
      float dd = length(v) / r;
      if (dd < best){ best = dd; bv = v / r; br = r; }
    }
  }
  float cap = 1.0 - smoothstep(0.7, 1.0, best);               /* купол пузыря */
  float glint = 0.0;
  float wG = smoothstep(2.0, 3.0, 2.0 * br / fpc);             /* диаметр в пикселях */
  if (best < 1.0 && wG > 0.0){
    vec3 n = normalize(vec3(bv.x, sqrt(max(1.0 - dot(bv, bv), 0.0)), bv.y));
    glint = wG * pow(max(dot(n, Hl), 0.0), 60.0);
  }
  return vec2(0.2 * (cap - 0.5), glint) * fade;
}
/* Два слоя плота: клетки 4 и 9 мм (пузыри ~1,6–4 и ~3,6–9 мм). */
vec2 raft(vec2 p, float fp, vec3 Hl){
  vec2 a = raftLayer(p, 0.004, fp, Hl), b = raftLayer(p + vec2(1.3, 2.9), 0.009, fp, Hl);
  return vec2(a.x + b.x, max(a.y, b.y));
}

void main(){
  /* Режим сетки: линии красятся по высоте (впадина тёмная, гребень светлый), оранжевым — зона обрушения */
  if (uWire > 0.5){
    float hW = clamp(vWorld.y / (0.5 * uHs + 0.3), -1.0, 1.0) * 0.5 + 0.5;
    vec3 cW = mix(vec3(0.10, 0.45, 0.60), vec3(0.75, 0.95, 1.00), hW);
    cW = mix(cW, vec3(1.0, 0.55, 0.15), clamp(vBreak * 1.5, 0.0, 1.0));
    frag = vec4(cW, 1.0);
    return;
  }
  float t = uTime;
  vec3 S = uSun;
  float fpx = length(fwidth(vRest));   /* метров на пиксель; считаем вне ветвлений */

  /* Нормаль и якобиан из двух каскадов FFT */
  vec2 uv1 = vRest / uL1, uv2 = vRest / uL2;
  vec4 n1 = texture(uNrm1, uv1), n2 = texture(uNrm2, uv2);
  float c1 = texture(uDisp1, uv1).w, c2 = texture(uDisp2, uv2).w;
  /* Вблизи (клетка текстуры крупнее пикселя) — кубический B-сплайн вместо билинейной выборки: у билинейного
     увеличения излом наклонов на сетке клеток, неподвижной в мире; бегущие сквозь неё волны делают изломы
     видимыми как неподвижные линии поперёк ветра. Выборки с неявным уровнем остаются здесь, вне ветвлений. */
  float tC1 = uL1 / uTexN, tC2 = uL2 / uTexN;               /* клетки каскадов, м */
  float wB1 = 1.0 - smoothstep(0.5 * tC1, tC1, fpx), wB2 = 1.0 - smoothstep(0.5 * tC2, tC2, fpx);
  if (wB1 > 0.0){
    n1 = mix(n1, bspline4(uNrm1, uv1), wB1);
    c1 = mix(c1, bspline4(uDisp1, uv1).w, wB1);
  }
  if (wB2 > 0.0){
    n2 = mix(n2, bspline4(uNrm2, uv2), wB2);
    c2 = mix(c2, bspline4(uDisp2, uv2).w, wB2);
  }
  float c  = c1 + c2;
  float sx = n1.x + n2.x, sz = n1.y + n2.y, a = n1.z + n2.z, b = n1.w + n2.w;
  float J  = (1.0 - a) * (1.0 - b) - c * c;
  vec3 N = normalize(vec3(-(c * sz + (1.0 - b) * sx), max(J, 0.15), -(c * sx + (1.0 - a) * sz)));

  vec3 V = uCam - vWorld;
  float dist = length(V);
  V /= dist;

  /* Геометрическая нормаль треугольника (не зависит от интерполяции), повёрнутая вверх.
     Производные считаем здесь, вне ветвлений; ниже она нужна и для взгляда снизу, и для козырька. */
  vec3 NgUp = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (NgUp.y < 0.0) NgUp = -NgUp;

  /* Рябь: нормаль из аналитического градиента высоты ряби; без производных и текстур — ветвь безопасна */
  if (uRipple > 0.0){
    vec2 wdR = vec2(cos(uWindAng), sin(uWindAng));
    vec2 gR = rippleG(vRest, wdR, fpx);
    N = normalize(N + vec3(-gR.x, 0.0, -gR.y) * 0.06 * uRipple);
  }

  N = normalize(mix(N, vec3(0.0, 1.0, 0.0), clamp(1.0 - exp(-dist * 0.0025), 0.0, 0.6)));

  /* Выборки с неявным mip-уровнем (texture() внутри foamDens и jacLow) — здесь, до ветви взгляда снизу:
     она завершается return по условию от varying, и после неё производные на границе не определены.
     Пиксели, которые выходят в той ветви, эти значения просто не используют. */

  /* Пена из накопленной текстуры: родилась на гребне, тает позади него.
     Координаты выборки слегка искривлены шумом, чтобы контур не повторял клетки текстуры. */
  float tx1 = uL1 / uFoamN;
  /* Накопленный снос D ведёт узор вместе с пеной (её сносит foam.frag по кадрам): плотность берётся
     в точке покоя vRest, а узор — в pT = vRest − D. Искривление контура тоже по pT; сама выборка
     плотности — в vRest + wp1. Скорость ветра и угол входят в D интегралом, а не текущим U·t. */
  vec2 pT = vRest - uDriftPos;
  /* Фактура нулевая (uTex = 0) полностью выключается: ни шума формы, ни искривления контура. */
  float rampU = smoothstep(0.0, 0.1, uTex);
  vec2 wp1 = vec2(0.0);
  if (rampU > 0.0)
    wp1 = 0.35 * tx1 * rampU * vec2(gnoise(pT / (1.3 * tx1)), gnoise(pT / (1.3 * tx1) + 7.7));
  float fPers = foamDens(uFoamTex, (vRest + wp1) / uL1, tx1, fpx);

  /* Белая вода — только узкая зона обрушения на переднем склоне у самой вершины (едет вместе с гребнем):
     гребень обрушается чуть позади точки (против хода волны), не дальше ~1,8 м. След позади гребня
     даёт накопленная пена, а не эта полоса. */
  vec2 wd = vec2(cos(uWindAng), sin(uWindAng));
  float stp = 0.6;   /* шаг выборок, м */
  float ww = max(0.9 * breakAt(vRest - wd * stp),
             max(0.65 * breakAt(vRest - wd * 2.0 * stp), 0.4 * breakAt(vRest - wd * 3.0 * stp)));

  /* Поверхность видна снизу: камера под водой или часть объектива под волной (треугольник обращён
     от камеры). Козырёк обрушения исключён: его низ виден из воздуха.
     В конусе над головой сквозь поверхность видно небо, вне конуса — полное внутреннее отражение толщи.
     Пена снизу — тёмные пятна. Вместо тумана — толща. Ветвь зависит от varying: только textureLod. */
  bool fromBelow = uUnder > 0.5 || (dot(NgUp, V) < 0.0 && vBreak < 0.05);
  if (fromBelow){
    vec3 I = -V;                                  /* от камеры к поверхности */
    vec3 Nd = -N;                                 /* нормаль в сторону камеры */
    vec3 body = underColor(reflect(I, Nd), S);
    vec3 Tr = refract(I, Nd, 1.33);               /* из воды в воздух; нулевой вектор — полное отражение */
    vec3 cU = body;
    if (dot(Tr, Tr) > 1e-4){
      float Fu = 0.02 + 0.98 * pow(1.0 - clamp(dot(Tr, N), 0.0, 1.0), 5.0);
      cU = mix(skyCol(normalize(vec3(Tr.x, max(Tr.y, 0.01), Tr.z)), S), body, Fu);
    }
    cU *= 1.0 - 0.55 * clamp(textureLod(uFoamTex, vRest / uL1, 0.0).r, 0.0, 1.0);
    frag = vec4(tone(underFog(cU, I, dist, S)), 1.0);
    return;
  }
  /* козырёк обрушения: там вершины сдвинуты, нормаль берём из реальной геометрии (NgUp, к камере) */
  vec3 Ng = dot(NgUp, V) < 0.0 ? -NgUp : NgUp;
  N = normalize(mix(N, Ng, clamp(vBreak * 1.5, 0.0, 1.0) * 0.6));
  float nv = dot(N, V);
  if (nv < 0.02) N = normalize(N + V * (0.02 - nv));

  /* Френель и отражение неба */
  float cosv = clamp(dot(N, V), 0.0, 1.0);
  float F = 0.02 + 0.98 * pow(1.0 - cosv, 5.0);
  vec3 R = reflect(-V, N);
  R.y = max(R.y, 0.01);
  vec3 refl = skyCol(normalize(R), S);

  /* Преломление: толща воды и дно */
  float sunI = clamp(S.y + 0.2, 0.0, 1.0) * mix(1.0, 0.4, uStorm);
  vec3 T = refract(-V, N, 0.75);
  vec3 under;
  float depthHere = 1000.0;
  /* Дно выше поверхности (дно на -35 м и ниже, так практически не бывает): точка считается водой без
     видимого дна. Без discard: discard в шейдере может заставить драйвер проверять глубину после шейдера. */
  float hFloor = (uBottom > 0.5) ? vWorld.y - floorH(vWorld.xz) : 0.0;
  if (hFloor > 0.0){
    depthHere = hFloor;
    float ty = max(-T.y, 0.1);
    float len = depthHere / ty;
    for (int i = 0; i < 3; i++){
      vec3 q = vWorld + T * len;
      len = (vWorld.y - floorH(q.xz)) / ty;
    }
    vec3 p = vWorld + T * len;
    p.y = floorH(p.xz);
    len = length(p - vWorld);
    vec3 fc = floorColorFar(p, S);
    if (dist < 400.0)
      fc = mix(floorColor(p, S, t, fpx * (1.0 + len / dist), FLOOR_BLUR_K * len, true), fc, smoothstep(150.0, 400.0, dist));
    vec3 absV = exp(-(ABSORB + SCATTER_FLOOR) * len);   /* рассеяние тоже ослабляет дно, иначе оно видно на сотни метров */
    vec3 scat = vec3(0.02, 0.16, 0.19) * (0.25 + 0.75 * sunI);
    under = fc * absV + scat * (1.0 - exp(-SCATTER_FLOOR * len));
  } else {
    under = vec3(0.004, 0.03, 0.06) * (0.4 + 0.6 * sunI);
  }

  /* Подповерхностное рассеяние: свет сквозь гребни, ярче против солнца. Горизонтальная часть взгляда
     не нормируется: при крутом взгляде член гаснет, потому что свет сквозь гребень виден вдоль воды,
     а не сверху (и под камерой нет клина, который поворачивается вокруг точки под ней). */
  float hN = clamp(vWorld.y / (0.5 * uHs + 0.3), -1.0, 1.0) * 0.5 + 0.5;
  float back = pow(clamp(dot(-V.xz, normalize(S.xz + 1e-4)), 0.0, 1.0), 4.0);
  under += vec3(0.03, 0.38, 0.33) * hN * hN * (0.2 + 1.3 * back) * sunI;

  vec3 col = under * (1.0 - F) + refl * F;

  /* Белая вода сползает по переднему склону (выборки обрушения ww — выше, до ветви взгляда снизу) */
  float front = smoothstep(0.0, 0.25, dot(N.xz, wd));
  float whiteWater = uBreak * front * ww;

  /* Плотность пены -> вид: плотное белое ядро на гребне, вокруг полупрозрачная вуаль из волокон */
  float thick = clamp(fPers - 1.0, 0.0, 3.0) / 3.0;      /* запас пены в точке обрушения */
  float dens = max(min(fPers, 1.0), whiteWater);
  float age = 1.0 - smoothstep(0.7 * uAgeK, 1.6 * uAgeK, max(fPers, whiteWater * 2.0));   /* 0 свежая, 1 тает */
  /* узор — в дрейфующих координатах pT (выше, у выборки плотности) */
  /* Три яруса по размеру пикселя fpx, с плавными переходами:
     дальний (fpx от ~0,5 м) — только доля покрытия, ровная матовая белизна, без шума;
     средний (~1–50 см) — волокна и рваные края, клубы, кружево просветов в тающей пене;
     ближний (до ~1–2 см) — пузыри: плот мелких в свежей пене, лопнувшие в тающей, блики на куполах. */
  float wTex = 1.0 - smoothstep(0.3, 0.6, fpx);           /* вес среднего и ближнего ярусов */
  float wT = wTex * rampU;                                /* то же с силой фактуры: при uTex = 0 шум выключен */
  vec3 fl = vec3(0.0, 1.0, 0.5);
  float foam = 0.0;
  vec2 fw0 = vec2(0.0);
  /* Вид пены считается только там, где она есть; шум foamLook — только в среднем и ближнем ярусах.
     Производных foamLook не использует, поэтому ветвь безопасна; fl.y и fl.z дальше идут только в члены,
     которые умножаются на foam (или на sh, равное нулю при глубине дна ~35 м). */
  if (dens > 1e-3){
    fl = vec3(smoothstep(0.18, 0.80, dens), 1.0, 0.5);    /* дальний ярус: доля покрытия по плотности из mip */
    if (wT > 0.0){
      fw0 = foamWarp(pT, wd);
      fl = mix(fl, foamLook(pT, fw0, dens, fpx), wT);
    }
    foam = clamp(fl.x * uFoamK, 0.0, 1.0);
  }

  /* Фактура внутри пены (ползунок uTex, 0 = ровная матовая пена): свежая пена на гребне почти ровная белая;
     по мере таяния позади гребня проступают клубы, открывается кружево просветов, лопнувшие пузыри
     оставляют круглые голубоватые просветы с тонкой светлой стенкой. Вблизи свежая пена — плот мелких
     пузырей со слабыми бликами солнца на куполах. */
  float foamShade = 1.0;
  vec3 foamTint = vec3(1.0);
  float glint = 0.0;
  if (uTex > 0.0 && foam > 0.0 && wTex > 0.0){
    float wC;
    vec3 hc = foamClumpsD(fw0, fpx, wC);
    /* градиент клубов в мировых осях: dq/dp у foamWarp (растяжение вдоль ветра; завихрения не учтены) */
    vec2 gW = vec2(hc.y * wd.x / 1.15 - hc.z * wd.y, hc.y * wd.y / 1.15 + hc.z * wd.x);
    float k = uTex * wTex * wC * mix(0.25, 1.0, age);        /* свежая пена — слабая фактура */
    float side = clamp(-dot(gW, normalize(S.xz + 1e-4)) * 0.12, -1.0, 1.0);   /* склон выпуклости к солнцу светлее */
    /* Кружево: в тающей пене открываются просветы по своему, почти изотропному статичному узору
       (растяжение вдоль ветра 1,1; два уровня градиентного шума, ~1,25 м и ~0,5 м, со своим зерном) —
       не по вытянутым волокнам, иначе просветы выстраиваются гребёнкой. Порог растёт с возрастом
       и с падением плотности; мягкий край. У свежей пены (age 0) просветов нет. Уровни гаснут по размеру пикселя. */
    vec2 qL = vec2(dot(pT, wd) / 1.1, dot(pT, vec2(-wd.y, wd.x)));
    float wL1 = 1.0 - smoothstep(0.12, 0.35, 0.8 * fpx), wL2 = 1.0 - smoothstep(0.12, 0.35, 2.0 * fpx);
    float nL = 0.65 * wL1 * gnoise(qL * 0.8 + vec2(13.7, 4.1)) + 0.35 * wL2 * gnoise(qL * 2.0 + vec2(2.9, 21.3));
    float tL = clamp(0.5 + 1.1 * nL, 0.0, 1.0);
    float holeTh = age * (0.2 + 0.35 * (1.0 - min(dens, 1.0))) * uLaceK;
    float lace = (1.0 - smoothstep(holeTh - 0.08, holeTh + 0.04, tL)) * smoothstep(0.0, 0.15, age);
    foam *= 1.0 - uTex * wTex * lace * uHoleOn;
    /* пузыри: те же течение и завихрения, что у волокон; вдоль ветра растяжение 1,15 снято — размеры в метрах */
    vec2 pb = fw0 * vec2(1.15, 1.0);
    vec2 bb = bubbles(pb, fpx);
    /* Сила лопнувших пузырей — без веса клубов wC: дырки и стенки гаснут вдали вместе, по своему слою.
       Возраст входит один раз: у свежей пены пузыри слабее (четверть силы), у тающей — в полную силу.
       Порог по покрытию foam (до просветов) отсекает только самую тонкую вуаль. */
    float kb = uTex * mix(0.25, 1.0, age) * smoothstep(0.08, 0.3, foam);
    foamShade = 1.0 + k * (0.2 * side + 0.14 * (hc.x - 0.5)) + 0.20 * kb * bb.y;   /* светлая стенка пузыря */
    foamTint = mix(vec3(1.0), vec3(0.84, 0.92, 0.97), kb * bb.x * 0.8 * uHoleOn);   /* голубоватые просветы */
    foam *= 1.0 - kb * bb.x * uHoleOn;                       /* лопнувшие пузыри: мягкие круглые просветы */
    /* плот мелких пузырей свежей пены и блики — только в ближнем ярусе (клетки 4–9 мм видны при fpx < ~3 мм) */
    if (fpx < 0.0032){
      vec3 Hw = normalize(S + V);
      vec3 Hl = vec3(dot(Hw.xz, wd), Hw.y, dot(Hw.xz, vec2(-wd.y, wd.x)));
      vec2 rf = raft(pb, fpx, Hl);
      float wR = uTex * (1.0 - age) * smoothstep(0.3, 0.7, foam);
      foamShade += wR * rf.x;
      glint = wR * rf.y;
    }
  }

  float alpha = 1.0;
  if (uBottom > 0.5){
    float sh = 1.0 - smoothstep(0.0, 1.0, depthHere);
    float wv = 0.5 + 0.5 * sin(depthHere * 8.0 - t * 1.5 + vnoise(vRest * 0.6) * 6.0);
    foam = max(foam, sh * (0.4 + 0.6 * wv * fl.z) * uFoamK);
    alpha = smoothstep(0.0, 0.3, depthHere);
  }
  /* Матовая пена: рассеивает свет почти одинаково во всём видимом диапазоне, без зеркального блика.
     Цвет = альбедо x освещённость. Альбедо по возрасту: свежая ~0,92, старая тусклее и тоньше ~0,62,
     почти без цвета (чуть холоднее). Освещённость: солнце по нормали волны с «обёрнутым» Ламбертом
     (склон от солнца не чёрный) плюс небо — цвет у горизонта против солнца (без облачного шума). */
  vec3 alb = mix(0.92, 0.62, age) * vec3(0.97, 0.99, 1.0);
  float wrapL = clamp((dot(N, S) + 0.4) / 1.4, 0.0, 1.0);
  vec2 hzD = -normalize(S.xz + 1e-4);
  vec3 lightF = sunColor(S) * 0.55 * wrapL * smoothstep(-0.05, 0.1, S.y)
              + skyCol(vec3(hzD.x, 0.0, hzD.y), S) * 0.6;
  vec3 foamCol = alb * lightF * mix(1.0, fl.y, uTex) * (1.0 + 0.12 * thick) * foamShade * foamTint
               + sunColor(S) * 0.15 * glint;                /* слабый блик на куполах пузырей (ближний ярус) */
  col = mix(col, foamCol, foam);

  /* Водяная пыль: гуще над пеной и гребнями, плюс слой у поверхности вдоль луча */
  col = mix(col, mistColor(S), uMist * clamp(fPers * 1.2, 0.0, 1.0) * 0.5);   /* над точкой обрушения пыль гуще */
  col = applyMist(col, uCam.y, vWorld.y, dist, S);

  /* Дымка и туман */
  /* Цвет дымки — небо у горизонта в сторону взгляда. Прежняя формула normalize(vec3(-V.x, 0.02, -V.z))
     у надира (горизонтальная часть взгляда стремится к нулю) поднимала направление к зениту и вращала его
     по кругу, проходя через солнце: маленький яркий клин (диск солнца в цвете дымки) и тёмное пятно (зенит)
     прямо под камерой. Теперь направление — горизонт под постоянным углом ~1° в сторону взгляда, а у надира
     цвет плавно переходит к горизонту без азимута (поперёк солнца, без солнечного блика). */
  vec2 hzV = -V.xz;
  float lhV = length(hzV);
  vec2 sAz = normalize(S.xz + 1e-4);
  vec3 hazeC = skyCol(vec3(-sAz.y, 0.0, sAz.x), S);
  if (lhV > 1e-5) hazeC = mix(hazeC, skyCol(normalize(vec3(hzV.x / lhV, 0.02, hzV.y / lhV)), S), smoothstep(0.05, 0.25, lhV));
  col = applyFog(col, hazeC, dist, S);

  frag = vec4(tone(col), alpha);
}
