uniform sampler2D uDisp1, uFoamTex, uDisp2;   /* uNrm1, uNrm2, uL1, uL2 объявлены в LIGHTING */
uniform float uJFoam, uFoamK, uHs, uJBreak, uBreak, uTex;   /* uTex: ползунок «Фактура пены» */
uniform float uWire;   /* 1 — режим сетки */
uniform float uRipple;   /* сила ряби: ползунок × зависимость от ветра; 0 — ряби нет */
uniform vec3 uCam;
in vec3 vWorld;
in vec2 vRest;
in float vBreak;
out vec4 frag;

/* Обрушается ли гребень в точке p (якобиан двух каскадов ниже порога обрушения) */
/* Сглаженный якобиан: крупные волны целиком, мелкий каскад — только детали крупнее ~3 м (mip-уровень 3
   или грубее). Пена, обрушение и брызги идут по нему: пенятся гребни волн, а не каждая рябь. */
float gLodJ;
float jacLow(vec2 p){
  vec2 u1 = p / uL1, u2 = p / uL2;
  vec4 a1 = texture(uNrm1, u1), a2 = textureLod(uNrm2, u2, gLodJ);
  float cc = texture(uDisp1, u1).w + textureLod(uDisp2, u2, gLodJ).w;
  return (1.0 - (a1.z + a2.z)) * (1.0 - (a1.w + a2.w)) - cc * cc;
}
float breakAt(vec2 p){
  return 1.0 - smoothstep(uJBreak - 0.15, uJBreak + 0.02, jacLow(p));
}

/* Градиентный шум с целочисленным хэшем: без синуса и без видимой решётки. Диапазон примерно -0,7..0,7. */
vec2 ghash(vec2 p){
  uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  return vec2(uvec2(n, n * 48271u) >> 8u) / 8388608.0 - 1.0;
}
float gnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(ghash(i), f);
  float b = dot(ghash(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(ghash(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(ghash(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

/* Рябь: пять уровней градиентного шума длиной от 40 см до 1,3 см, вытянутых поперёк ветра.
   Каждый уровень сносится по ветру со скоростью волны своей длины. fp — метров на пиксель:
   уровень включается, когда его деталь крупнее ~3 пикселей. Высота в условных единицах. */
float rippleH(vec2 p, vec2 wd, float fp, float t){
  vec2 q = vec2(dot(p, wd) * 1.6, dot(p, vec2(-wd.y, wd.x)));   /* вдоль ветра короче: гребешки поперёк ветра */
  float h = 0.0, s = 2.5, a = 1.0;                              /* s — 1/длина, м⁻¹; первая длина 40 см */
  for (int i = 0; i < 5; i++){
    float wgt = 1.0 - smoothstep(0.12, 0.35, s * fp);
    if (wgt <= 0.0) break;
    float c = sqrt(9.81 / (6.2831853 * s));                     /* скорость волны длиной 1/s */
    vec2 x = (q - vec2(c * t * 1.6, 0.0)) * s;
    x = mat2(0.8, 0.6, -0.6, 0.8) * x + vec2(float(i) * 11.3, float(i) * 5.7);
    h += wgt * a * gnoise(x) / s;                               /* амплитуда ~ длине: наклон у уровней одинаковый */
    s *= 2.35;
    a *= 0.85;
  }
  return h;
}

/* Бикубическая выборка красного канала (B-сплайн за 4 выборки): без клеток при увеличении. size — размер текстуры */
vec4 cubicW(float v){
  vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v;
  vec4 s = n * n * n;
  float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x;
  return vec4(x, y, z, 6.0 - x - y - z) / 6.0;
}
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
  return (wN > 0.0) ? mix(mipped, bicubicR(tex, uv, float(textureSize(tex, 0).x)), wN) : mipped;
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

  vec2 q = vec2(dot(p, wd) / 1.5, dot(p, vec2(-wd.y, wd.x)));
  vec2 w = q + 0.9  * vec2(gnoise(q * 0.23 + vec2(t * 0.03, 0.0)), gnoise(q * 0.23 + vec2(31.7 - t * 0.03, 11.3)))
             + 0.25 * vec2(gnoise(q * 0.9 + vec2(5.1, 0.0)), gnoise(q * 0.9 + vec2(17.9, 7.7)));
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
   5 уровней от 60 см до 2,5 см, каждый повёрнут. fp — метров на пиксель (мелкое гаснет вдали).
   w — вес фактуры: 0, когда даже крупные комки мельче пикселя. */
float foamClumps(vec2 p, float fp, out float w){
  float h = 0.0, nrm = 0.0, s = 1.6, a = 0.5;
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
  return clamp(0.5 + 1.8 * h / max(nrm, 1e-4), 0.0, 1.0);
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
  gLodJ = max(LODJ, log2(max(fpx / (uL2 / 256.0), 1e-3)));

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

  /* Рябь: нормаль из конечных разностей высоты ряби; без производных и текстур — ветвь безопасна */
  if (uRipple > 0.0){
    vec2 wdR = vec2(cos(uWindAng), sin(uWindAng));
    float eR = max(fpx, 0.004);
    float h0 = rippleH(vRest, wdR, fpx, t);
    vec2 gR = vec2(rippleH(vRest + vec2(eR, 0.0), wdR, fpx, t) - h0,
                   rippleH(vRest + vec2(0.0, eR), wdR, fpx, t) - h0) / eR;
    N = normalize(N + vec3(-gR.x, 0.0, -gR.y) * 0.06 * uRipple);
  }

  N = normalize(mix(N, vec3(0.0, 1.0, 0.0), clamp(1.0 - exp(-dist * 0.0025), 0.0, 0.6)));

  /* Выборки с неявным mip-уровнем (texture() внутри foamDens и jacLow) — здесь, до ветви взгляда снизу:
     она завершается return по условию от varying, и после неё производные на границе не определены.
     Пиксели, которые выходят в той ветви, эти значения просто не используют. */

  /* Пена из накопленной текстуры: родилась на гребне, тает позади него.
     Координаты выборки слегка искривлены шумом, чтобы контур не повторял клетки текстуры. */
  float tx1 = uL1 / float(textureSize(uFoamTex, 0).x);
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
  if (uBottom > 0.5){
    depthHere = vWorld.y - floorH(vWorld.xz);
    if (depthHere <= 0.0) discard;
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
      fc = mix(floorColor(p, S, t, fpx * (1.0 + len / dist)), fc, smoothstep(150.0, 400.0, dist));
    vec3 absV = exp(-ABSORB * len);
    vec3 scat = vec3(0.02, 0.16, 0.19) * (0.25 + 0.75 * sunI);
    under = fc * absV + scat * (1.0 - exp(-0.025 * len));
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
  vec3 fl = foamLook(vRest, dens, wd, fpx, t);
  float foam = clamp(fl.x * uFoamK, 0.0, 1.0);

  /* Фактура внутри пены (ползунок uTex, 0 = ровная пена): клубы со светлым и тёмным боком,
     тёмные складки между ними; когда пена тает, по складкам первыми открываются просветы воды. */
  float foamShade = 1.0;
  vec3 foamTint = vec3(1.0);
  if (uTex > 0.0 && foam > 0.0){
    float wC, wC2;
    float h0 = foamClumps(vRest, fpx, wC);
    float e = max(2.0 * fpx, 0.03);
    float h1 = foamClumps(vRest + normalize(S.xz + 1e-4) * e, fpx, wC2);
    float k = uTex * wC;
    float side = clamp((h0 - h1) / e * 0.12, -1.0, 1.0);     /* склон выпуклости к солнцу светлее */
    float low = 1.0 - smoothstep(0.22, 0.50, h0);            /* широкая мягкая низина */
    float age = 1.0 - smoothstep(0.7, 1.6, max(fPers, whiteWater * 2.0));   /* 0 свежая, 1 тает */
    foamShade = 1.0 + k * (0.45 * side + 0.14 * (h0 - 0.5) - 0.10 * low);
    foamTint = mix(vec3(1.0), vec3(0.84, 0.92, 0.97), k * low * 0.8);
    foam *= 1.0 - k * age * low * 0.9;                       /* тающая пена редеет в низинах: мягкие просветы */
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
