uniform sampler2D uDisp1, uFoamTex, uDisp2;   /* uNrm1, uNrm2, uL1, uL2 объявлены в LIGHTING */
uniform sampler2D uJac;   /* составляющие сглаженного якобиана (A, B, C) на плитке крупного каскада */
uniform float uFoamK, uHs, uJBreak, uBreak, uTex;   /* uTex: ползунок «Фактура пены» */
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
   Каждый уровень сносится по ветру со скоростью волны своей длины. fp — метров на пиксель:
   уровень включается, когда его деталь крупнее ~3 пикселей. Высота в условных единицах.
   Возвращает градиент высоты dh/dp сразу, за один проход: градиентный шум с производной (gnoiseD)
   и цепочка через поворот уровня, растяжение 1,6 вдоль ветра и амплитуду 1/s. */
vec2 rippleG(vec2 p, vec2 wd, float fp, float t){
  mat2 Mq = mat2(1.6 * wd.x, -wd.y, 1.6 * wd.y, wd.x);         /* q = Mq*p: вдоль ветра короче — гребешки поперёк ветра */
  mat2 Rot = mat2(0.8, 0.6, -0.6, 0.8);                         /* поворот каждого уровня */
  mat2 RM = Rot * Mq;
  vec2 q = Mq * p;
  vec2 g = vec2(0.0);
  float s = 2.5, a = 1.0;                                       /* s — 1/длина, м⁻¹; первая длина 40 см */
  for (int i = 0; i < 5; i++){
    float wgt = 1.0 - smoothstep(0.12, 0.35, s * fp);
    if (wgt <= 0.0) break;
    float c = sqrt(9.81 / (6.2831853 * s));                     /* скорость волны длиной 1/s */
    vec2 x = (q - vec2(c * t * 1.6, 0.0)) * s;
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
/* Плотность накопленной пены: вблизи бикубическая (клетки текстуры не проступают), вдали обычная с mip.
   texel — размер клетки в метрах, fp — метров на пиксель. Вызывать только вне ветвлений. */
float foamDens(sampler2D tex, vec2 uv, float texel, float fp){
  float mipped = texture(tex, uv).r;
  float wN = 1.0 - smoothstep(0.5 * texel, texel, fp);
  return (wN > 0.0) ? mix(mipped, bicubicR(tex, uv, uFoamN), wN) : mipped;
}

/* Координаты фактуры пены: вдоль хода волны wd растянуты в 1,5 раза и искривлены медленными завихрениями
   (дрейф по времени t). Общие для волокон (foamLook) и клубов (foamClumps): они лежат одинаково. */
vec2 foamWarp(vec2 p, vec2 wd, float t){
  vec2 q = vec2(dot(p, wd) / 1.5, dot(p, vec2(-wd.y, wd.x)));
  return q + 0.9  * vec2(gnoise(q * 0.23 + vec2(t * 0.03, 0.0)), gnoise(q * 0.23 + vec2(31.7 - t * 0.03, 11.3)))
           + 0.25 * vec2(gnoise(q * 0.9 + vec2(5.1, 0.0)), gnoise(q * 0.9 + vec2(17.9, 7.7)));
}

/* Вид пены по плотности dens (0..1). Формула проверена на картинках в numpy до переноса сюда.
   x: непрозрачность, y: яркость, z: фактура волокон.
   - крупная неравномерность (19 м и 7 м): редкая пена ложится пятнами, а не ровным слоем;
   - волокна вытянуты вдоль хода волны wd и искривлены медленными завихрениями;
   - прозрачность плавная: плотная пена сплошная, редкая — полупрозрачная вуаль из волокон;
   - мелкие октавы (4 см .. 9 мм) дают только мягкую зернистость яркости.
   fp — метров на пиксель: октава включается, когда её деталь крупнее ~3 пикселей. */
vec3 foamLook(vec2 p, float dens, vec2 wd, float fp, float t){
  float wM = 1.0 - smoothstep(1.0, 3.0, fp);
  float M = clamp(0.5 + wM * 1.6 * (0.6 * gnoise(p / 19.0 + vec2(3.3, -1.7))
            + 0.4 * gnoise(vec2(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y) / 7.0 + vec2(9.1, 4.2))), 0.0, 1.0);
  float d = clamp(dens * mix(0.25 + 1.5 * M, 1.0, dens * dens), 0.0, 1.0);

  vec2 w = foamWarp(p, wd, t);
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
   fp — метров на пиксель (мелкое гаснет вдали). w — вес фактуры: 0, когда даже крупные комки мельче пикселя. */
float foamClumps(vec2 p, float fp, out float w){
  float h = 0.0, nrm = 0.0, s = 6.0, a = 0.5;
  vec2 x = p * s;
  w = 0.0;
  for (int i = 0; i < 5; i++){
    float wgt = 1.0 - smoothstep(0.12, 0.35, s * fp);
    if (i == 0) w = wgt;
    if (wgt <= 0.0) break;
    h += wgt * a * gnoise(x + vec2(float(i) * 7.1, float(i) * 3.3));
    nrm += a;
    x = mat2(0.8, 0.6, -0.6, 0.8) * x * 2.2;
    s *= 2.2;
    a *= 0.55;
  }
  return clamp(0.5 + 0.9 * h / max(nrm, 1e-4), 0.0, 1.0);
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
  float c  = texture(uDisp1, uv1).w + texture(uDisp2, uv2).w;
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
    vec2 gR = rippleG(vRest, wdR, fpx, t);
    N = normalize(N + vec3(-gR.x, 0.0, -gR.y) * 0.06 * uRipple);
  }

  N = normalize(mix(N, vec3(0.0, 1.0, 0.0), clamp(1.0 - exp(-dist * 0.0025), 0.0, 0.6)));

  /* Выборки с неявным mip-уровнем (texture() внутри foamDens и jacLow) — здесь, до ветви взгляда снизу:
     она завершается return по условию от varying, и после неё производные на границе не определены.
     Пиксели, которые выходят в той ветви, эти значения просто не используют. */

  /* Пена из накопленной текстуры: родилась на гребне, тает позади него.
     Координаты выборки слегка искривлены шумом, чтобы контур не повторял клетки текстуры. */
  float tx1 = uL1 / uFoamN;
  vec2 wp1 = 0.35 * tx1 * vec2(gnoise(vRest / (1.3 * tx1)), gnoise(vRest / (1.3 * tx1) + 7.7));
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
  /* Вид пены считается только там, где она есть: при малой плотности smoothstep(0.18, 0.80, …) в foamLook
     всё равно даёт ноль (порог недостижим при d < 0.068), а его шум — самая дорогая часть шейдера.
     Производных foamLook не использует, поэтому ветвь безопасна; fl.y и fl.z дальше идут только в члены,
     которые умножаются на foam (или на sh, равное нулю при глубине дна ~35 м). */
  vec3 fl = vec3(0.0, 1.0, 0.5);
  float foam = 0.0;
  if (dens > 1e-3){
    fl = foamLook(vRest, dens, wd, fpx, t);
    foam = clamp(fl.x * uFoamK, 0.0, 1.0);
  }

  /* Фактура внутри пены (ползунок uTex, 0 = ровная пена): мелкие клубы, вытянутые вдоль хода волны,
     со светлым и тёмным боком. Фактура зависит от возраста пены: свежая пена на гребне почти ровная белая;
     по мере таяния позади гребня проступают клубы, а лопнувшие пузыри оставляют круглые голубоватые
     просветы разного размера с тонкой светлой стенкой. */
  float foamShade = 1.0;
  vec3 foamTint = vec3(1.0);
  if (uTex > 0.0 && foam > 0.0){
    float wC, wC2;
    vec2 fw0 = foamWarp(vRest, wd, t);
    float h0 = foamClumps(fw0, fpx, wC);
    float e = max(2.0 * fpx, 0.01);   /* шаг к солнцу: заметно меньше клуба ~17 см */
    float h1 = foamClumps(foamWarp(vRest + normalize(S.xz + 1e-4) * e, wd, t), fpx, wC2);
    float age = 1.0 - smoothstep(0.7, 1.6, max(fPers, whiteWater * 2.0));   /* 0 свежая, 1 тает */
    float k = uTex * wC * mix(0.25, 1.0, age);               /* свежая пена — слабая фактура */
    float side = clamp((h0 - h1) / e * 0.12, -1.0, 1.0);     /* склон выпуклости к солнцу светлее */
    /* пузыри: те же течение и завихрения, что у волокон; вдоль ветра растяжение 1,5 снято — размеры в метрах */
    vec2 bb = bubbles(fw0 * vec2(1.5, 1.0), fpx);
    /* Сила пузырей — без веса клубов wC: дырки и стенки гаснут вдали вместе, по своему слою в bubbles.
       Возраст входит один раз: у свежей пены пузыри слабее (четверть силы), у тающей — в полную силу.
       Порог по покрытию foam (до просветов) отсекает только самую тонкую вуаль: тающая пена тонкая,
       и как раз в ней видны лопающиеся пузыри; плотная пена почти всегда свежая. */
    float kb = uTex * mix(0.25, 1.0, age) * smoothstep(0.08, 0.3, foam);
    foamShade = 1.0 + k * (0.2 * side + 0.14 * (h0 - 0.5)) + 0.20 * kb * bb.y;   /* светлая стенка пузыря */
    foamTint = mix(vec3(1.0), vec3(0.84, 0.92, 0.97), kb * bb.x * 0.8);   /* голубоватые просветы */
    foam *= 1.0 - kb * bb.x;                                 /* лопнувшие пузыри: мягкие круглые просветы */
  }

  float alpha = 1.0;
  if (uBottom > 0.5){
    float sh = 1.0 - smoothstep(0.0, 1.0, depthHere);
    float wv = 0.5 + 0.5 * sin(depthHere * 8.0 - t * 1.5 + vnoise(vRest * 0.6) * 6.0);
    foam = max(foam, sh * (0.4 + 0.6 * wv * fl.z) * uFoamK);
    alpha = smoothstep(0.0, 0.3, depthHere);
  }
  /* тонкая пена чуть темнее, зерно; склон волны, отвёрнутый от солнца, темнее — у пены появляется объём */
  vec3 foamCol = vec3(0.85, 0.9, 0.95) * (0.35 + 1.3 * sunI) * mix(0.94, fl.y, uTex)
                 * (0.72 + 0.4 * clamp(dot(N, S), 0.0, 1.0)) * (1.0 + 0.12 * thick) * foamShade * foamTint;
  col = mix(col, foamCol, foam);

  /* Водяная пыль: гуще над пеной и гребнями, плюс слой у поверхности вдоль луча */
  col = mix(col, mistColor(S), uMist * clamp(fPers * 1.2, 0.0, 1.0) * 0.5);   /* над точкой обрушения пыль гуще */
  col = applyMist(col, uCam.y, vWorld.y, dist, S);

  /* Дымка и туман */
  col = applyFog(col, skyCol(normalize(vec3(-V.x, 0.02, -V.z)), S), dist, S);

  frag = vec4(tone(col), alpha);
}
