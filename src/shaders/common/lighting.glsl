uniform sampler2D uNrm1, uNrm2;   /* наклоны поверхности двух каскадов FFT */
uniform float uL1, uL2;
uniform float uUnder, uCamDepth;   /* 1 — камера под водой; глубина камеры под поверхностью, м */

/* Вода выбранного моря (js/ocean/seas.js): поглощение a, рассеяние частицами b_p и самой водой b_w типа
   Jerlov (Solonenko, Mobley 2015), каналы R/G/B — 600/550/450 нм, уже умноженные на поправку ползунка
   «Прозрачность». Рассеяние водой симметрично (доля назад 0,5), частицами — резко вперёд: средний косинус
   g = 0,924, доля назад 0,0183 (по Петцольду). Из a, b_w, b_p — все величины ниже, одни для воды сверху,
   снизу и для дна. t — пятна «массы воды» (0 — частиц в 1,4 раза больше, 1 — в 0,6), 0,5 — средняя вода. */
uniform vec3 uWaterA, uWaterBp, uWaterBw;
/* Постоянные кадра из JS (scene/env.js, те же формулы в double): освещённость от неба, вошедшая в воду
   (waterEdSky), и диффузное ослабление средней воды waterKd(WATER_T). В каждом пикселе их не считаем. */
uniform vec3 uEdSky, uKdT;
uniform sampler2D uCloudTex;   /* fbm облаков на их плоскости (scene/clouds.frag), окно ±3,6 вокруг сдвига ветром */
uniform float uScatK;     /* ползунок «Свет в толще»: множитель солнечного света в толще, 0 — нет */
uniform float uSurfLoss;  /* доля света, которую отражает пена на поверхности (по доле пены Монахана) */
const float WATER_GP = 0.924, WATER_BBP = 0.0183;
const float WATER_T = 0.5;   /* средняя вода: дно и подводный вид */
vec3 waterA(float t){ return uWaterA; }
vec3 waterBp(float t){ return uWaterBp * mix(1.4, 0.6, t); }
/* обратное рассеяние */
vec3 waterBb(float t){ return 0.5 * uWaterBw + WATER_BBP * waterBp(t); }
/* ослабление изображения на пути, 1/м: поглощение и рассеяние; рассеянное частицами вперёд (на угол ~g)
   из изображения почти не уходит — их вклад b_p·(1 − g) */
vec3 waterCt(float t){ return waterA(t) + uWaterBw + waterBp(t) * (1.0 - WATER_GP); }
/* диффузное ослабление освещённости с глубиной, 1/м, по Lee и др. 2005, 2013:
   (1 + 0,005·θ)·a + 4,259·(1 − 0,265·η_w)·(1 − 0,52·e^(−10,8·a))·b_b, θ — зенитный угол солнца в градусах,
   η_w — доля воды в обратном рассеянии */
vec3 waterKd(float t){
  vec3 a = waterA(t), bb = waterBb(t), eta = 0.5 * uWaterBw / bb;
  float th = degrees(acos(clamp(uSun.y, 0.0, 1.0)));
  return (1.0 + 0.005 * th) * a + 4.259 * (1.0 - 0.265 * eta) * (1.0 - 0.52 * exp(-10.8 * a)) * bb;
}
/* диффузное ослабление многократно рассеянного света (диффузионное приближение): √(3a(a + b')) */
vec3 waterMuD(float t){ vec3 a = waterA(t); return sqrt(3.0 * a * (a + uWaterBw + waterBp(t) * (1.0 - WATER_GP))); }
/* отражение толщи под поверхностью r_rs = L_u/E_d, 1/ср (QAA, Lee и др. 2002): 0,089·u + 0,125·u², u = b_b/(a + b_b) */
vec3 waterRrs(float t){ vec3 bb = waterBb(t); vec3 u = bb / (waterA(t) + bb); return 0.089 * u + 0.125 * u * u; }
#define ABSORB uKdT
/* Альбедо дна, измеренное (Maritorena, Morel, Gentili 1994, рис. 6; данные HydroLight/OSOAA), на 600/550/450 нм:
   коралловый песок, зелёные водоросли (Boodlea), бурые (Turbinaria и Sargassum), красные известковые. Для ила
   и живых кораллов измерений не нашлось: ил — тёмный серо-бурый, оценка; живые кораллы — как бурые водоросли
   (их цвет дают симбиотические водоросли), оценка. */
const vec3 ALB_SAND = vec3(0.518, 0.456, 0.339);
const vec3 ALB_GREEN = vec3(0.215, 0.269, 0.055);
const vec3 ALB_BROWN = vec3(0.094, 0.058, 0.024);
const vec3 ALB_RED = vec3(0.179, 0.073, 0.073);
const vec3 ALB_MUD = vec3(0.08, 0.07, 0.05);
/* среднее альбедо дна выбранного типа: для света от дна под водой */
vec3 floorAlbMean(){
  if (uFloorType > 2.5) return ALB_MUD;
  if (uFloorType > 1.5) return mix(ALB_SAND, ALB_BROWN, 0.35);
  if (uFloorType > 0.5) return ALB_SAND;
  return mix(ALB_SAND, ALB_GREEN, 0.3);
}

vec3 sunColor(vec3 S){
  return mix(vec3(1.0, 0.45, 0.2), vec3(1.0, 0.95, 0.85), smoothstep(0.0, 0.4, S.y)) * 2.0 * mix(1.0, 0.35, uStorm);
}

/* Прямой луч солнца (диск в небе и блик на воде — одна величина): облака закрывают диск, остаётся доля
   1 − 0,8·облачность. sunColor — вся освещённость от солнца (с рассеянной облаками частью, 0,35 при сплошной
   облачности) для света на пене, в толще и на дне; прямой луч — без неё. Прежде диск брал sunColor·(1 − 0,8·обл.),
   а блик — sunColor, и в пасмурный день блик был в 5 раз ярче диска, который его даёт. */
vec3 sunDir(vec3 S){
  return mix(vec3(1.0, 0.45, 0.2), vec3(1.0, 0.95, 0.85), smoothstep(0.0, 0.4, S.y)) * 2.0 * (1.0 - 0.8 * uStorm);
}
/* Доля прямого луча, которую оставляет туман на высоте солнца: та же примесь тумана, что у неба в sky.frag */
float sunFogK(vec3 S){ return 1.0 - uFog * mix(1.0, 0.3, smoothstep(0.0, 0.4, S.y)); }

/* Небо в направлении d; discK — доля диска солнца: 1 — небо как есть, 0 — без диска (отражение в воде: солнце
   на воде — блик GGX, второй раз его быть не должно). Диск выключается до облаков: облако закрывает и его. */
vec3 skySun(vec3 d, vec3 S, float discK){
  /* Цвет — mediump (FP16, где драйвер его даёт: ≤ 2 ступеней, numpy); близость к солнцу — через
     om = |d − S|²/2 = 1 − d·S (единичные векторы): в FP16 разность 1 − d·S теряет точность и диск разваливается. */
  mediump float y = max(d.y, 0.0);
  mediump float sf = 1.0 - smoothstep(0.0, 0.5, S.y);
  mediump vec3 hor = mix(vec3(0.45, 0.62, 0.85), vec3(0.95, 0.5, 0.3), sf * 0.65);
  mediump vec3 zen = vec3(0.05, 0.15, 0.45) * mix(1.0, 0.35, sf);
  hor = mix(hor, vec3(0.40, 0.44, 0.48), uStorm * 0.8);
  zen = mix(zen, vec3(0.16, 0.19, 0.23), uStorm * 0.8);
  mediump vec3 col = mix(hor, zen, pow(y, 0.45));
  vec3 dS = d - S;
  float om = 0.5 * dot(dS, dS);
  mediump float sd = max(1.0 - om, 0.0);
  /* диск солнца: pow(sd, 8000.0) = exp2(8000·log2(sd)); при sd около 1 log2(sd) ≈ (sd − 1)/ln2, поэтому
     одной экспоненты достаточно, и она совпадает с исходной степенью до 0,1 % на видимой яркости */
  mediump float disc = exp2(-11542.4 * min(om, 1.0));
  mediump float s2 = sd * sd, s4 = s2 * s2, s8 = s4 * s4, s16 = s8 * s8, s32 = s16 * s16, s64 = s32 * s32;   /* степени умножениями */
  col += sunDir(S) * disc * 60.0 * discK + sunColor(S) * (s64 * s32 * s4 * 0.4 + s4 * s2 * 0.15);
  /* облачность 0: облака умножились бы на ноль — шум не считается (отражение в каждом пикселе воды, небо) */
  if (d.y > 0.02 && uStorm > 0.0){
    vec2 uv = d.xz / (d.y + 0.15) * 0.6;   /* |uv| ≤ 3,53 при d.y > 0,02; сдвиг ветром — в текстуре */
    float c = smoothstep(0.5 - 0.35 * uStorm, 0.85 - 0.2 * uStorm, textureLod(uCloudTex, (uv + 3.6) / 7.2, 0.0).r * 0.875);
    vec3 cc = vec3(0.9) * (0.45 + 0.7 * clamp(S.y + 0.2, 0.0, 1.0)) * mix(1.0, 0.5, uStorm);
    /* облачность 0 = чистое небо: облака появляются только вместе с ползунком */
    col = mix(col, cc, c * mix(0.6, 0.9, uStorm) * smoothstep(0.02, 0.2, d.y) * smoothstep(0.0, 0.15, uStorm));
  }
  return col;
}
vec3 skyCol(vec3 d, vec3 S){ return skySun(d, S, 1.0); }

/* Освещённость, входящая в воду через площадку с нормалью N: солнце по N·S (освещённость в единицах sunColor,
   как у пены) и небо — π · средняя яркость полусферы (зенит и горизонт против солнца поровну), минус свет,
   отражённый пеной на поверхности (uSurfLoss). sunK — множитель солнечной части. Для света толщи N — вертикаль:
   r_rs отнесено к освещённости горизонтальной площадки, а не грани. */
/* π · средняя яркость неба (зенит и горизонт против солнца поровну) · 0,94 · (1 − uSurfLoss) — считает JS
   (scene/env.js, edSkyJS) по skyCol: от пикселя не зависит. */
vec3 waterEdSky(vec3 S){ return uEdSky; }
vec3 waterEd(vec3 N, vec3 S, float sunK){
  return sunColor(S) * clamp(dot(N, S), 0.0, 1.0) * smoothstep(-0.05, 0.1, S.y) * sunK * (1.0 - uSurfLoss) + waterEdSky(S);
}
/* Яркость толщи под водой по направлению взгляда v при освещённости E: вниз — r_rs·E (свет, рассеянный
   толщей обратно), вверх — E/π, между ними плавно по ((1 + v.y)/2)^2,5 (форма подобрана, не измерена).
   Одна функция для взгляда из-под воды, для света на пути сквозь гребень и до дна и для толщи сверху. */
vec3 waterRad(vec3 v, vec3 E, float t){
  float w = pow(clamp(0.5 + 0.5 * v.y, 0.0, 1.0), 2.5);
  return E * mix(waterRrs(t), vec3(0.31831), w);
}
/* Толща, видимая сверху по преломлённому лучу T (направление взгляда в воде): яркость в воде делится на n² =
   1,7689 при выходе в воздух и делится на 1 − 1,7·r_rs — свет, отражённый поверхностью обратно в толщу
   (R_rs = 0,52·r_rs/(1 − 1,7·r_rs), QAA; пропускание поверхности (1 − F) — в water.frag). */
vec3 waterLinf(vec3 T, vec3 N, vec3 S, float t, float sunK){
  return waterRad(T, waterEd(N, S, sunK), t) / (1.7689 * (1.0 - 1.7 * waterRrs(t)));
}

/* Яркость толщи для камеры под водой в направлении d: waterRad при освещённости на глубине камеры
   E_d(z) = E_d(0)·exp(−Kd·z) (E_d(0) — солнце и небо, вошедшие в воду, минус отражённое пеной). На малой глубине
   светло, с глубиной темнее и синее. С дном взгляд вниз видит дно на глубине D: альбедо·E_d(D)/π, ослабленное
   на пути exp(−c·путь), поверх рассеянного света толщи. */
vec3 underColor(vec3 d, vec3 S){
  vec3 Ed0 = waterEd(vec3(0.0, 1.0, 0.0), S, uScatK);
  vec3 L = waterRad(d, Ed0 * exp(-uKdT * uCamDepth), WATER_T);
  if (uBottom > 0.5 && d.y < 0.0){
    float D = uFloorDepth + uFloorDrop;
    vec3 Lf = floorAlbMean() * Ed0 * exp(-uKdT * D) * 0.31831;
    vec3 tr = exp(-waterCt(WATER_T) * max(D - uCamDepth, 0.0) / max(-d.y, 0.05));
    L = mix(L, Lf, tr);
  }
  return L;
}
/* Толща между камерой под водой и точкой на расстоянии dist по лучу d: то же, что при взгляде сверху
   (water.frag) — изображение ослабляется на пути exp(−c·dist), рассеянный свет толщи растёт как 1 − exp(−c·dist). */
vec3 underFog(vec3 col, vec3 d, float dist, vec3 S){
  vec3 tr = exp(-waterCt(WATER_T) * dist);
  return col * tr + underColor(d, S) * (1.0 - tr);
}

/* Туман отдельно от облачности: ясный штормовой день тоже бывает */
vec3 fogColor(vec3 S){
  return vec3(0.62, 0.66, 0.70) * (0.3 + 0.9 * clamp(S.y + 0.2, 0.0, 1.0)) * mix(1.0, 0.55, uStorm);
}
/* Воздушная дымка при тумане 0 — ясный морской воздух: видимость ~23 км (модель MODTRAN Rural-VIS-23km), ослабление
   по Кошмидеру 3,912 / 23 км = 1,7·10⁻⁴ 1/м (3,912 = ln 50, порог контраста 2 %). Прежние 0,0012 1/м — видимость
   3,3 км: светлая вуаль ложилась на тёмную воду уже у лодки, и вода вблизи выглядела матовой. */
vec3 applyFog(vec3 col, vec3 hazeCol, float dist, vec3 S){
  float fd = 0.00017 + 0.02 * uFog * uFog;
  vec3 fc = mix(hazeCol, fogColor(S), smoothstep(0.0, 0.3, uFog));
  return mix(col, fc, 1.0 - exp(-dist * fd));
}

/* Водяная пыль у поверхности при сильном ветре: плотность rho0*exp(-y/H), интеграл вдоль луча */
vec3 mistColor(vec3 S){
  return vec3(0.82, 0.86, 0.90) * (0.35 + 1.1 * clamp(S.y + 0.2, 0.0, 1.0)) * mix(1.0, 0.6, uStorm);
}
float mistDepth(float ye, float yp, float d){
  const float H = 4.0;
  ye = max(ye, 0.0);
  yp = max(yp, 0.0);
  float rho0 = 0.015 * uMist;
  float dy = ye - yp;
  float avg = (abs(dy) < 0.01) ? exp(-yp / H) : H * (exp(-yp / H) - exp(-ye / H)) / dy;
  return rho0 * d * avg;
}
vec3 applyMist(vec3 col, float ye, float yp, float d, vec3 S){
  return mix(col, mistColor(S), 1.0 - exp(-mistDepth(ye, yp, d)));
}

vec3 tone(vec3 x){
  /* NaN и отрицательные значения (сравнение с NaN ложно) обнуляем, бесконечность ограничиваем:
     иначе в RGBA8 драйвер превращает их в произвольный цвет по каналам */
  x = mix(vec3(0.0), x, greaterThanEqual(x, vec3(0.0)));
  x = min(x, vec3(64.0));
  if (TONE_OUT < 0.5) return x;   /* линейный выход для движка-хозяина (js/config.js) */
  x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return pow(clamp(x, 0.0, 1.0), vec3(1.0 / 2.2));
}

/* Наклон поверхности воды (dh/dx, dh/dz) в точке x, сглаженный до масштаба foot через mip-уровни */
vec2 surfSlope(vec2 x, float lod1, float lod2){
  return textureLod(uNrm1, x / uL1, lod1).xy + textureLod(uNrm2, x / uL2, lod2).xy;
}

/* Свет и тень на дне от настоящих волн. Луч солнца Tr (уже преломлённый, идёт вниз) входит в воду
   в точке x и попадает на дно в y = x + D*(r0 + K*grad h): наклон волны отклоняет луч.
   Яркость = 1/|det dy/dx|: под гребнем лучи сходятся (светлая жила), под впадиной расходятся (тень).
   blur — размытие толщей воды, м: увеличивает шаг усреднения наклонов, и узор каустики гаснет. */
float waveCaustic(vec3 p, vec3 Tr, float blur){
  const float K = 0.25;                                  /* 1 - 1/1.33 */
  float D = max(-p.y, 0.0);
  vec2 r0 = Tr.xz / max(-Tr.y, 0.3);
  float foot = max(0.05 * D, 0.4) + blur;                /* мельче этого волны на такой глубине размыты */
  float lod1 = max(log2(foot / (uL1 / 256.0)), 0.0);
  float lod2 = max(log2(foot / (uL2 / 256.0)), 0.0);
  vec2 x = p.xz - D * r0;
  x = p.xz - D * (r0 + K * surfSlope(x, lod1, lod2));    /* уточнение точки входа луча */
  vec2 sxp = surfSlope(x + vec2(foot, 0.0), lod1, lod2), sxm = surfSlope(x - vec2(foot, 0.0), lod1, lod2);
  vec2 szp = surfSlope(x + vec2(0.0, foot), lod1, lod2), szm = surfSlope(x - vec2(0.0, foot), lod1, lod2);
  float hxx = (sxp.x - sxm.x) / (2.0 * foot);
  float hzz = (szp.y - szm.y) / (2.0 * foot);
  float hxz = 0.5 * ((sxp.y - sxm.y) + (szp.x - szm.x)) / (2.0 * foot);
  float kd = K * D;
  float det = (1.0 + kd * hxx) * (1.0 + kd * hzz) - kd * kd * hxz * hxz;
  return clamp(1.05 / (abs(det) + 0.2), 0.0, 5.0);
}

/* Мелкий рельеф песка: гряды ~0,9 м с острыми гребнями и рябь ~0,24 м. fp — метров на пиксель,
   деталь гаснет, когда становится мельче пикселя. */
float floorDetail(vec2 p, float fp){
  float w1 = 1.0 - smoothstep(0.25, 0.7, fp);
  float w2 = 1.0 - smoothstep(0.06, 0.18, fp);
  vec2 w = p + 2.0 * vec2(vnoise(p * 0.18), vnoise(p * 0.18 + 7.7));
  float ang = 0.9 * (vnoise(p * 0.07 + 3.0) - 0.5);
  vec2 dir = vec2(cos(ang), sin(ang));
  float a = dot(w, dir);
  float r1 = 1.0 - abs(sin(a * 3.5 + 2.2 * vnoise(w * 0.5)));
  r1 *= r1;
  r1 *= 0.45 + 0.55 * vnoise(w * 0.35 + 4.0);
  float r2 = 0.0;
  if (w2 > 0.0) r2 = 0.5 + 0.5 * sin(dot(w, vec2(cos(ang + 1.1), sin(ang + 1.1))) * 26.0   /* мелкая рябь — только видимая */
                                    + 4.0 * vnoise(p * 1.5) + 5.0 * r1);
  return 0.07 * w1 * r1 + 0.008 * w2 * r2;
}

/* Дно вдали: его средний цвет под тем же светом, без деталей и каустики. Дёшево и без скачка тона:
   с расстоянием пропадают только детали, а не само дно. */
vec3 floorColorFar(vec3 p, vec3 S){
  float depth = max(-p.y, 0.0);
  /* освещённость дна: солнце и небо, вошедшие в воду, ослабленные по Kd (Kd по Lee уже учитывает угол
     солнца); яркость — альбедо · E / π */
  vec3 E = (sunColor(S) * smoothstep(-0.05, 0.1, S.y) * max(S.y, 0.0) * 0.97 * (1.0 - uSurfLoss) * uScatK + waterEdSky(S))
         * exp(-ABSORB * depth);
  return floorAlbMean() * E * 0.31831;
}

/* Коэффициент размытия дна толщей воды, м размытия на метр пути луча под водой.
   На пути 35 м это ~0.28 м: зерно песка и мелкая рябь гаснут, гряды песка (дюны) остаются видны,
   каустика становится немного мягче. */
const float FLOOR_BLUR_K = 0.008;

/* Цвет дна: песок с грядами и зерном, мягкие луга водорослей.
   Освещение: преломлённое солнце с каустикой от волн + рассеянный свет.
   fp — метров на пиксель на дне, blur — размытие толщей воды, м.
   lite — облегчённый расчёт для вида сверху и дали: без мелкой ряби, зерна и полос листьев,
   которые там размыты толщей воды и не видны.
   f — точка дна (floorAt: высота, наклон, параметры альбедо из плитки дна, доля головы коралла), q — её xz. */
vec3 floorColor(FloorPt f, vec2 q, vec3 S, float t, float fp, float blur, bool lite){
  vec3 p = vec3(q.x, f.h, q.y);
  float fpEff = max(fp, blur);   /* размытие рассеянием воды складывается с размером пикселя */

  /* нормаль: крупный рельеф + мелкая рябь песка. Наклон рельефа — из плитки дна в трёх масштабах (средний по клетке
     плитки, floorRelief) плюс наклон голов кораллов (аналитически, coralHeads). */
  vec2 gH = f.g;
  float d0 = 0.0;
  vec3 Nf;
  if (lite){
    Nf = normalize(vec3(-gH.x, 1.0, -gH.y));
  } else {
    float e2 = 0.04;
    float kD = uFloorType > 2.5 ? 0.2 : 1.0;   /* ил гладкий: мелкой ряби песка почти нет */
    d0 = kD * floorDetail(q, fpEff);
    float dx = kD * floorDetail(q + vec2(e2, 0.0), fpEff) - d0;
    float dz = kD * floorDetail(q + vec2(0.0, e2), fpEff) - d0;
    Nf = normalize(vec3(-gH.x - dx / e2, 1.0, -gH.y - dz / e2));
  }

  /* песок: крупные пятна тона, светлые гребни гряд, зерно */
  float wGrain = 1.0 - smoothstep(0.01, 0.04, fpEff);
  float wMid   = 1.0 - smoothstep(0.05, 0.2, fpEff);
  /* Альбедо по типу дна — измеренные спектры (ALB_*), пятна тона ±15 % */
  float fbS = f.b.r;   /* тон песка из плитки дна */
  vec3 alb = ALB_SAND * mix(0.85, 1.15, fbS);
  if (uFloorType > 2.5) alb = ALB_MUD * mix(0.85, 1.15, fbS);
  if (!lite){
    alb *= 0.92 + 0.16 * clamp(d0 / 0.07, 0.0, 1.0);
    alb *= 1.0 + wGrain * 0.16 * (vnoise(q * 60.0) - 0.5) + wMid * 0.10 * (vnoise(q * 11.0) - 0.5);
  }

  /* мягкие луга водорослей: пятна двух масштабов, полосы листьев только вблизи */
  float wB = 1.0 - smoothstep(0.1, 0.35, fpEff);
  float grass = f.b.g;   /* луга из плитки дна */
  float blades = 0.5;
  float gm;
  if (lite){
    gm = grass * 0.68;
  } else {
    if (uFloorType < 0.5){   /* полосы листьев — только у песка с лугами */
      blades = vnoise(vec2(q.x * 6.0 + 1.6 * sin(t * 0.6 + q.y * 0.3), q.y * 1.1));
      gm = grass * mix(0.68, smoothstep(0.25, 0.65, blades + 0.35 * grass), wB);
    } else gm = 0.0;
  }
  if (uFloorType > 0.5) gm = 0.0;   /* луга водорослей — только у песка с водорослями */
  alb = mix(alb, ALB_GREEN * mix(0.6, 1.0, blades), gm * 0.95);
  /* Кораллы: на головах — цвет колоний пятнами по ~3 м, шероховатая
     поверхность темнее в углублениях (fbm ~0,3 м, гаснет по размеру пикселя) */
  if (uFloorType > 1.5 && uFloorType < 2.5){
    float m = f.m;
    if (m > 0.0){
      float k = f.b.b * 3.0;   /* колонии пятнами (~3 м, из плитки дна): бурые, красные известковые, зелёные */
      vec3 cc = k < 1.0 ? mix(ALB_BROWN, ALB_RED, k) : (k < 2.0 ? mix(ALB_RED, ALB_GREEN, k - 1.0) : mix(ALB_GREEN, ALB_BROWN, k - 2.0));
      float wR = 1.0 - smoothstep(0.08, 0.3, fpEff);
      cc *= 0.75 + 0.5 * mix(0.5, f.b.a, wR);   /* шероховатость колоний (~0,3 м, мелкий масштаб плитки) */
      alb = mix(alb, cc, m);
    }
  }

  /* свет: под водой солнце светит по преломлённому лучу */
  float depth = max(-p.y, 0.0);
  /* Освещённость дна: солнце по преломлённому лучу Tr — освещённость горизонтали E_sun·S.y·0,97 (Френель при
     входе), на наклонной площадке ·(Nf·(−Tr))/(−Tr.y), с каустикой; небо — освещённость входящего неба, на
     наклонной площадке (0,5 + 0,5·Nf.y). Ослабление с глубиной по Kd (Lee: угол солнца в нём уже учтён).
     Яркость — альбедо · E / π, в тех же единицах, что толща (waterRad). */
  vec3 Esun = vec3(0.0);
  if (S.y > 0.0){
    vec3 Tr = refract(-S, vec3(0.0, 1.0, 0.0), 0.75);
    float c = mix(waveCaustic(p, Tr, blur), 1.0, 0.6 * uStorm);    /* под облаками свет рассеянный, узор слабее */
    Esun = sunColor(S) * smoothstep(-0.05, 0.1, S.y) * S.y * 0.97 * (1.0 - uSurfLoss) * uScatK   /* «Свет в толще» */
         * max(dot(Nf, -Tr), 0.0) / max(-Tr.y, 0.05) * c;
  }
  vec3 E = (Esun + waterEdSky(S) * (0.5 + 0.5 * Nf.y)) * exp(-ABSORB * depth);
  return alb * E * 0.31831;
}
