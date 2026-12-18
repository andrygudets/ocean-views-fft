uniform sampler2D uNrm1, uNrm2;   /* наклоны поверхности двух каскадов FFT */
uniform float uL1, uL2;
const vec3 ABSORB_SEA = vec3(0.17, 0.05, 0.03);
vec3 absorbK(){ return ABSORB_SEA * mix(1.0, 0.12, uBottom); }   /* с дном: очень прозрачная вода */
#define ABSORB absorbK()
/* Рассеяние в толще, 1/м: с дном (вода прозрачная) и без дна. Взгляд на дно сверху (water.frag)
   и снизу (underFog) должны брать одно и то же значение. */
const float SCATTER_FLOOR = 0.025;
const float SCATTER_DEEP = 0.08;

uniform float uUnder, uCamDepth;   /* 1 — камера под водой; глубина камеры под поверхностью, м */

/* Цвет толщи воды в направлении d для камеры под водой.
   Без дна: к поверхности светлее, в глубину темнее; чем глубже камера, тем темнее всё.
   С дном вода прозрачная и светлая: та же бирюза рассеянного света, что видна сверху, плюс свет,
   отражённый песком; к поверхности чуть светлее. */
vec3 underColor(vec3 d, vec3 S){
  float sunI = clamp(S.y + 0.2, 0.0, 1.0) * mix(1.0, 0.4, uStorm);
  vec3 dim = exp(-ABSORB * uCamDepth * 0.7);
  float g = smoothstep(-1.0, 1.0, d.y);                      /* 0 — взгляд вниз, 1 — вверх */
  vec3 deep = vec3(0.02, 0.20, 0.24) * (0.25 + 0.75 * sunI) * dim
            * mix(0.12, 1.5, g * g) * exp(-ABSORB * max(-d.y, 0.0) * 12.0);
  vec3 scat = vec3(0.02, 0.16, 0.19) * (0.25 + 0.75 * sunI);
  vec3 lit = (scat * (0.7 + 0.6 * g) + vec3(0.47, 0.41, 0.29) * 0.18 * sunI) * dim;
  return mix(deep, lit, uBottom);
}
/* Толща между камерой под водой и точкой на расстоянии dist по лучу d. Формулы те же, что при взгляде
   на дно сверху (water.frag): ослабление exp(-ABSORB*dist) и рассеянный свет, растущий с путём.
   С дном рассеянный свет тот же бирюзовый, что сверху; без дна — цвет толщи с градиентом в глубину. */
vec3 underFog(vec3 col, vec3 d, float dist, vec3 S){
  float sunI = clamp(S.y + 0.2, 0.0, 1.0) * mix(1.0, 0.4, uStorm);
  vec3 scat = vec3(0.02, 0.16, 0.19) * (0.25 + 0.75 * sunI);
  vec3 inC = mix(underColor(d, S), scat, uBottom);
  float sig = mix(SCATTER_DEEP, SCATTER_FLOOR, uBottom);   /* рассеяние тоже ослабляет сам предмет, иначе дно видно сотни метров */
  float w = 1.0 - exp(-sig * dist);
  return col * exp(-(ABSORB + sig) * dist) + inC * w;
}

vec3 sunColor(vec3 S){
  return mix(vec3(1.0, 0.45, 0.2), vec3(1.0, 0.95, 0.85), smoothstep(0.0, 0.4, S.y)) * 2.0 * mix(1.0, 0.35, uStorm);
}

vec3 skyCol(vec3 d, vec3 S){
  float y = max(d.y, 0.0);
  float sf = 1.0 - smoothstep(0.0, 0.5, S.y);
  vec3 hor = mix(vec3(0.45, 0.62, 0.85), vec3(0.95, 0.5, 0.3), sf * 0.65);
  vec3 zen = vec3(0.05, 0.15, 0.45) * mix(1.0, 0.35, sf);
  hor = mix(hor, vec3(0.40, 0.44, 0.48), uStorm * 0.8);
  zen = mix(zen, vec3(0.16, 0.19, 0.23), uStorm * 0.8);
  vec3 col = mix(hor, zen, pow(y, 0.45));
  float sd = max(dot(d, S), 0.0);
  /* диск солнца: pow(sd, 8000.0) = exp2(8000·log2(sd)); при sd около 1 log2(sd) ≈ (sd − 1)/ln2, поэтому
     одной экспоненты достаточно, и она совпадает с исходной степенью до 0,1 % на видимой яркости */
  float disc = exp2(-11542.4 * (1.0 - sd));
  col += sunColor(S) * (disc * 60.0 * (1.0 - 0.8 * uStorm) + pow(sd, 100.0) * 0.4 + pow(sd, 6.0) * 0.15);
  /* облачность 0: облака умножились бы на ноль — шум не считается (отражение в каждом пикселе воды, небо) */
  if (d.y > 0.02 && uStorm > 0.0){
    vec2 uv = d.xz / (d.y + 0.15) * 0.6 + uTime * (0.01 + 0.02 * uStorm);
    float c = smoothstep(0.5 - 0.35 * uStorm, 0.85 - 0.2 * uStorm, fbm(uv));
    vec3 cc = vec3(0.9) * (0.45 + 0.7 * clamp(S.y + 0.2, 0.0, 1.0)) * mix(1.0, 0.5, uStorm);
    /* облачность 0 = чистое небо: облака появляются только вместе с ползунком */
    col = mix(col, cc, c * mix(0.6, 0.9, uStorm) * smoothstep(0.02, 0.2, d.y) * smoothstep(0.0, 0.15, uStorm));
  }
  return col;
}

/* Туман отдельно от облачности: ясный штормовой день тоже бывает */
vec3 fogColor(vec3 S){
  return vec3(0.62, 0.66, 0.70) * (0.3 + 0.9 * clamp(S.y + 0.2, 0.0, 1.0)) * mix(1.0, 0.55, uStorm);
}
vec3 applyFog(vec3 col, vec3 hazeCol, float dist, vec3 S){
  float fd = 0.0012 + 0.02 * uFog * uFog;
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
  float r2 = 0.5 + 0.5 * sin(dot(w, vec2(cos(ang + 1.1), sin(ang + 1.1))) * 26.0
                              + 4.0 * vnoise(p * 1.5) + 5.0 * r1);
  return 0.07 * w1 * r1 + 0.008 * w2 * r2;
}

/* Дно вдали: его средний цвет под тем же светом, без деталей и каустики. Дёшево и без скачка тона:
   с расстоянием пропадают только детали, а не само дно. */
vec3 floorColorFar(vec3 p, vec3 S){
  float depth = max(-p.y, 0.0);
  vec3 lit = vec3(0.0);
  if (S.y > 0.0){
    vec3 Tr = refract(-S, vec3(0.0, 1.0, 0.0), 0.75);
    lit = sunColor(S) * max(-Tr.y, 0.0) * exp(-ABSORB * depth / max(-Tr.y, 0.3)) * 0.8;
  }
  vec3 amb = vec3(0.25, 0.35, 0.5) * 0.6 * exp(-ABSORB * depth * 0.8) * clamp(S.y + 0.3, 0.15, 1.0);
  return vec3(0.47, 0.41, 0.29) * (lit + amb);
}

/* Коэффициент размытия дна толщей воды, м размытия на метр пути луча под водой.
   На пути 35 м это ~0.28 м: зерно песка и мелкая рябь гаснут, гряды песка (дюны) остаются видны,
   каустика становится немного мягче. */
const float FLOOR_BLUR_K = 0.008;

/* Цвет дна: песок с грядами и зерном, мягкие луга водорослей.
   Освещение: преломлённое солнце с каустикой от волн + рассеянный свет.
   fp — метров на пиксель на дне, blur — размытие толщей воды, м.
   lite — облегчённый расчёт для вида сверху и дали: без мелкой ряби, зерна и полос листьев,
   которые там размыты толщей воды и не видны. */
vec3 floorColor(vec3 p, vec3 S, float t, float fp, float blur, bool lite){
  vec2 q = p.xz;
  float fpEff = max(fp, blur);   /* размытие рассеянием воды складывается с размером пикселя */

  /* нормаль: крупный рельеф (градиент аналитически, floorHD) + мелкая рябь песка */
  vec2 gH = floorHD(q).yz;
  float d0 = 0.0;
  vec3 Nf;
  if (lite){
    Nf = normalize(vec3(-gH.x, 1.0, -gH.y));
  } else {
    float e2 = 0.04;
    d0 = floorDetail(q, fpEff);
    float dx = floorDetail(q + vec2(e2, 0.0), fpEff) - d0;
    float dz = floorDetail(q + vec2(0.0, e2), fpEff) - d0;
    Nf = normalize(vec3(-gH.x - dx / e2, 1.0, -gH.y - dz / e2));
  }

  /* песок: крупные пятна тона, светлые гребни гряд, зерно */
  float wGrain = 1.0 - smoothstep(0.01, 0.04, fpEff);
  float wMid   = 1.0 - smoothstep(0.05, 0.2, fpEff);
  vec3 alb = mix(vec3(0.45, 0.37, 0.26), vec3(0.65, 0.57, 0.41), fbm(q * 0.055));
  if (!lite){
    alb *= 0.92 + 0.16 * clamp(d0 / 0.07, 0.0, 1.0);
    alb *= 1.0 + wGrain * 0.16 * (vnoise(q * 60.0) - 0.5) + wMid * 0.10 * (vnoise(q * 11.0) - 0.5);
  }

  /* мягкие луга водорослей: пятна двух масштабов, полосы листьев только вблизи */
  float wB = 1.0 - smoothstep(0.1, 0.35, fpEff);
  float grass = smoothstep(0.30, 0.52, fbm(q * 0.055 + 2.0) + 0.30 * (vnoise(q * 0.16 + 4.0) - 0.5));
  float blades = 0.5;
  float gm;
  if (lite){
    gm = grass * 0.68;
  } else {
    blades = vnoise(vec2(q.x * 6.0 + 1.6 * sin(t * 0.6 + q.y * 0.3), q.y * 1.1));
    gm = grass * mix(0.68, smoothstep(0.25, 0.65, blades + 0.35 * grass), wB);
  }
  alb = mix(alb, mix(vec3(0.04, 0.13, 0.05), vec3(0.09, 0.28, 0.09), blades), gm * 0.95);

  /* свет: под водой солнце светит по преломлённому лучу */
  float depth = max(-p.y, 0.0);
  vec3 lit = vec3(0.0);
  if (S.y > 0.0){
    vec3 Tr = refract(-S, vec3(0.0, 1.0, 0.0), 0.75);
    float c = mix(waveCaustic(p, Tr, blur), 1.0, 0.6 * uStorm);    /* под облаками свет рассеянный, узор слабее */
    lit = sunColor(S) * max(dot(Nf, -Tr), 0.0) * exp(-ABSORB * depth / max(-Tr.y, 0.3)) * c * 0.8;
  }
  vec3 amb = vec3(0.25, 0.35, 0.5) * 0.6 * (0.4 + 0.6 * Nf.y)
           * exp(-ABSORB * depth * 0.8) * clamp(S.y + 0.3, 0.15, 1.0);
  return alb * (lit + amb);
}
