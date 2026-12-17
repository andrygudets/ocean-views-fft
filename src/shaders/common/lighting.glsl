uniform sampler2D uNrm1, uNrm2;   /* наклоны поверхности двух каскадов FFT */
uniform float uL1, uL2;
const vec3 ABSORB_SEA = vec3(0.17, 0.05, 0.03);
vec3 absorbK(){ return ABSORB_SEA * mix(1.0, 0.12, uBottom); }   /* с дном: очень прозрачная вода */
#define ABSORB absorbK()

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
  float w = 1.0 - exp(-mix(0.08, 0.025, uBottom) * dist);
  return col * exp(-ABSORB * dist) + inC * w;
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
  col += sunColor(S) * (pow(sd, 8000.0) * 60.0 * (1.0 - 0.8 * uStorm) + pow(sd, 100.0) * 0.4 + pow(sd, 6.0) * 0.15);
  if (d.y > 0.02){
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
  x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return pow(clamp(x, 0.0, 1.0), vec3(1.0 / 2.2));
}

/* Наклон поверхности воды (dh/dx, dh/dz) в точке x, сглаженный до масштаба foot через mip-уровни */
vec2 surfSlope(vec2 x, float lod1, float lod2){
  return textureLod(uNrm1, x / uL1, lod1).xy + textureLod(uNrm2, x / uL2, lod2).xy;
}

/* Свет и тень на дне от настоящих волн. Луч солнца Tr (уже преломлённый, идёт вниз) входит в воду
   в точке x и попадает на дно в y = x + D*(r0 + K*grad h): наклон волны отклоняет луч.
   Яркость = 1/|det dy/dx|: под гребнем лучи сходятся (светлая жила), под впадиной расходятся (тень). */
float waveCaustic(vec3 p, vec3 Tr){
  const float K = 0.25;                                  /* 1 - 1/1.33 */
  float D = max(-p.y, 0.0);
  vec2 r0 = Tr.xz / max(-Tr.y, 0.3);
  float foot = max(0.05 * D, 0.4);                       /* мельче этого волны на такой глубине размыты */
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

/* Ближайшая ячейка Вороного: x — расстояние до её центра, yz — случайные числа ячейки */
vec3 voroCell(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec3 best = vec3(8.0, 0.0, 0.0);
  for (int y = -1; y <= 1; y++){
    for (int x = -1; x <= 1; x++){
      vec2 g = vec2(float(x), float(y));
      vec2 h = hash22(i + g);
      vec2 r = g + h - f;
      float d = dot(r, r);
      if (d < best.x) best = vec3(d, h);
    }
  }
  best.x = sqrt(best.x);
  return best;
}

/* Мелкий рельеф песка: гряды ~0,9 м с острыми гребнями и рябь ~0,24 м. fp — метров на пиксель,
   деталь гаснет, когда становится мельче пикселя. */
float floorDetail(vec2 p, float fp){
  float w1 = 1.0 - smoothstep(0.25, 0.7, fp);
  float w2 = 1.0 - smoothstep(0.06, 0.18, fp);
  float r1 = 1.0 - abs(sin(p.x * 3.5 + 3.0 * fbm(p * 0.35)));
  r1 *= r1;
  float r2 = 0.5 + 0.5 * sin(p.x * 26.0 + 4.0 * vnoise(p * 1.5) + 5.0 * r1);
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

/* Цвет дна: песок с грядами и зерном, россыпи камней, луга водорослей, ракушки.
   Освещение: преломлённое солнце с каустикой от волн + рассеянный свет. */
vec3 floorColor(vec3 p, vec3 S, float t, float fp){
  vec2 q = p.xz;

  /* нормаль: крупный рельеф + мелкая рябь песка */
  float e = 0.15, e2 = 0.04;
  float hx = floorH(q + vec2(e, 0.0)) - p.y;
  float hz = floorH(q + vec2(0.0, e)) - p.y;
  float d0 = floorDetail(q, fp);
  float dx = floorDetail(q + vec2(e2, 0.0), fp) - d0;
  float dz = floorDetail(q + vec2(0.0, e2), fp) - d0;
  vec3 Nf = normalize(vec3(-hx / e - dx / e2, 1.0, -hz / e - dz / e2));

  /* песок: крупные пятна тона, светлые гребни гряд, зерно */
  float wGrain = 1.0 - smoothstep(0.01, 0.04, fp);
  float wMid   = 1.0 - smoothstep(0.05, 0.2, fp);
  vec3 alb = mix(vec3(0.44, 0.36, 0.25), vec3(0.64, 0.56, 0.41), fbm(q * 0.06));
  alb *= 0.9 + 0.2 * clamp(d0 / 0.07, 0.0, 1.0);
  alb *= 1.0 + wGrain * 0.25 * (vnoise(q * 60.0) - 0.5) + wMid * 0.15 * (vnoise(q * 11.0) - 0.5);

  /* россыпи камней */
  float wS = 1.0 - smoothstep(0.15, 0.5, fp);
  float field = smoothstep(0.45, 0.70, fbm(q * 0.045 + 5.0));
  vec3 vc = voroCell(q * 1.6);
  float rad = 0.16 + 0.22 * vc.z;
  float stone = step(vc.y, 0.35 * field) * (1.0 - smoothstep(rad - 0.06, rad, vc.x));
  vec3 stCol = mix(vec3(0.10, 0.10, 0.11), vec3(0.30, 0.27, 0.23), vc.z) * (0.75 + 0.5 * vnoise(q * 9.0));
  stCol *= 0.6 + 0.6 * (1.0 - vc.x / rad);               /* выпуклость камня */
  alb = mix(alb, stCol, stone * wS);
  alb *= 1.0 - 0.1 * field * (1.0 - wS);                 /* вдали россыпь просто темнее */

  /* луга водорослей: вблизи видны полосы листьев, они колышутся */
  float wB = 1.0 - smoothstep(0.1, 0.35, fp);
  float grass = smoothstep(0.52, 0.70, fbm(q * 0.035 + 9.0));
  float blades = vnoise(vec2(q.x * 7.0 + 2.0 * sin(t * 0.6 + q.y * 0.3), q.y * 1.3));
  float gm = grass * mix(0.75, smoothstep(0.2, 0.6, blades + 0.4 * grass), wB);
  alb = mix(alb, mix(vec3(0.03, 0.10, 0.05), vec3(0.09, 0.24, 0.09), blades), gm);

  /* ракушки */
  float shell = step(0.985, hash21(floor(q * 25.0))) * wGrain;
  alb = mix(alb, vec3(0.80, 0.78, 0.70), shell * 0.7 * (1.0 - gm));

  /* свет: под водой солнце светит по преломлённому лучу */
  float depth = max(-p.y, 0.0);
  vec3 lit = vec3(0.0);
  if (S.y > 0.0){
    vec3 Tr = refract(-S, vec3(0.0, 1.0, 0.0), 0.75);
    float c = mix(waveCaustic(p, Tr), 1.0, 0.6 * uStorm);    /* под облаками свет рассеянный, узор слабее */
    lit = sunColor(S) * max(dot(Nf, -Tr), 0.0) * exp(-ABSORB * depth / max(-Tr.y, 0.3)) * c * 0.8;
  }
  vec3 amb = vec3(0.25, 0.35, 0.5) * 0.6 * (0.4 + 0.6 * Nf.y)
           * exp(-ABSORB * depth * 0.8) * clamp(S.y + 0.3, 0.15, 1.0);
  return alb * (lit + amb);
}
