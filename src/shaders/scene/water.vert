layout(location = 0) in vec2 aPos;          /* (u, v) в [0,1]: азимут и угол под горизонтом в координатах камеры */
uniform mat4 uVP;
uniform float uL1, uL2, uJT, uBreak, uHs;   /* uJT — порог рождения пены по якобиану (по ветру); uWindAng, uBottom — в SCENE */
uniform float uTexN;                         /* сторона текстур FFT (N) */
uniform float uYaw0, uPhi, uPsiLo, uPsiHi, uHm;
uniform vec2 uEyeXZ, uGrid;                  /* вершина веера в плоскости xz, чуть позади камеры; (RAD_COLS, RAD_ROWS) */
uniform sampler2D uDisp1, uDisp2;
uniform sampler2D uJac;                      /* составляющие сглаженного якобиана (A, B, C) на плитке крупного каскада */
out vec3 vWorld;
out vec2 vRest;
out vec2 vLip;                               /* сдвиг козырька по горизонтали, м */
out float vLipW;                             /* растяжение козырьком: 0 — нет, 1 — сильное; узор пены берётся без сдвига по этой доле */
out float vLipK;                             /* множитель ограничения козырька (без складок), для поиска точки покоя в water.frag */
out float vBreak;
out float vFloorY;                           /* высота дна под вершиной, м (если дно включено) */

/* Билинейная выборка уровня 0 с весами во float: 4 texelFetch, повтор плитки — по mod (у текстур REPEAT).
   Аппаратный фильтр считает веса в фиксированной точке, а сетка едет вместе с камерой: ближние вершины
   прыгают между ступенями весов (у каскада 1000 м шаг ~15 мм), и с 1 м над водой это видно как дрожь. */
vec4 bilinFetch(sampler2D tex, vec2 uv){
  vec2 sz = vec2(uTexN);
  int m = int(uTexN) - 1;   /* N — степень четвёрки (simulate.js): повтор плитки — маской */
  vec2 x = uv * sz - 0.5;
  vec2 i = floor(x), f = x - i;
  ivec2 a = ivec2(i) & m, b = (ivec2(i) + 1) & m;
  vec4 t00 = texelFetch(tex, a, 0),            t10 = texelFetch(tex, ivec2(b.x, a.y), 0);
  vec4 t01 = texelFetch(tex, ivec2(a.x, b.y), 0), t11 = texelFetch(tex, b, 0);
  return mix(mix(t00, t10, f.x), mix(t01, t11, f.x), f.y);
}

/* Кубический B-сплайн на mip-уровне 0 за 4 билинейные выборки (как bicubicR в water.frag, но все 4 канала).
   Волны мелкого каскада у предела Найквиста (~2 клетки на длину) при билинейной фильтрации пульсируют
   на месте вместо того, чтобы бежать; B-сплайн их подавляет и даёт гладкую поверхность. Мелкие детали
   остаются в карте нормалей фрагментного шейдера. */
vec4 bspline(sampler2D tex, vec2 uv){
  vec2 size = vec2(uTexN);
  uv = uv * size - 0.5;
  vec2 f = fract(uv);
  uv -= f;
  vec4 xc = cubicW(f.x), yc = cubicW(f.y);
  vec4 c = uv.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 o = (c + vec4(xc.yw, yc.yw) / s) / size.xxyy;
  vec4 s0 = bilinFetch(tex, o.xz), s1 = bilinFetch(tex, o.yz);   /* веса фильтра во float, не аппаратные */
  vec4 s2 = bilinFetch(tex, o.xw), s3 = bilinFetch(tex, o.yw);
  return mix(mix(s3, s2, s.x), mix(s1, s0, s.x), s.z);   /* s.x + s.y = 1, s.z + s.w = 1: веса пар B-сплайна */
}

/* Сдвиг козырька (x) и смещение волн вдоль хода волны (y) в точке покоя p, обычными выборками с уровней
   lod1, lod2: для оценки растяжения козырьком по соседним точкам. */
vec2 lipAlong(vec2 p, float lod1, float lod2, vec2 wd){
  vec3 d = textureLod(uDisp1, p / uL1, lod1).xyz + textureLod(uDisp2, p / uL2, lod2).xyz;
  vec3 jc = textureLod(uJac, p / uL1, lod1).xyz;
  float b = 1.0 - smoothstep(uJT - 0.15, uJT + 0.02, (1.0 - jc.x) * (1.0 - jc.y) - jc.z * jc.z);
  float hp = clamp(d.y / (0.5 * uHs + 0.3), 0.0, 1.5);
  return vec2(uBreak * b * hp * hp * (0.25 * uHs + 0.2), dot(d.xz, wd));
}

void main(){
  float az  = uYaw0 + (aPos.x - 0.5) * 2.0 * uPhi;
  float psi = mix(uPsiHi, uPsiLo, aPos.y);                          /* v = 0 — ближний край, v = 1 — дальний */
  float sp = sin(psi), cp = cos(psi);
  float r = uHm * cp / max(sp, 1e-4);                               /* расстояние от точки под камерой */
  vec2 p0 = uEyeXZ + r * vec2(cos(az), sin(az));
  float st = r * 2.0 * uPhi / uGrid.x;                              /* сторона ячейки вдоль дуги */
  float sr = uHm * (uPsiHi - uPsiLo) / uGrid.y / max(sp * sp, 1e-6); /* сторона ячейки вдоль луча */
  float s = max(st, sr);                                            /* шаг выборки — по большей стороне */
  float lod1 = log2(max(s / (uL1 / 256.0), 1.0));
  float lod2 = log2(max(s / (uL2 / 256.0), 1.0));
  vec4 d1 = textureLod(uDisp1, p0 / uL1, lod1), d2 = textureLod(uDisp2, p0 / uL2, lod2);
  /* у камеры (lod1 < 1) крупный каскад — билинейно с весами во float (см. bilinFetch), к lod1 = 1 — обычная выборка */
  if (lod1 < 1.0) d1 = mix(bilinFetch(uDisp1, p0 / uL1), d1, smoothstep(0.5, 1.0, lod1));
  /* у камеры (lod2 < 1) мелкий каскад — через B-сплайн, к lod2 = 1 плавно переходим к обычной выборке */
  if (lod2 < 1.0) d2 = mix(bspline(uDisp2, p0 / uL2), d2, smoothstep(0.5, 1.0, lod2));
  vec3 d = d1.xyz + d2.xyz;

  /* Обрушение (барашек): где гребень схлопывается сильнее порога рождения пены (тот же uJT, что в foam.frag,
     плавный переход), верхушка уходит вперёд по ходу волны. Сдвиг ~ квадрату высоты над средним уровнем:
     двигается только верх, склон нависает. */
  vec3 jc = textureLod(uJac, p0 / uL1, lod1).xyz;   /* мелкий каскад в jacTex — с LODJ: рябь гребень не обрушивает */
  /* у камеры — B-сплайн составляющих: билинейные изломы на клетках jacTex (~3,9 м) сдвигали бы козырёк ступеньками */
  if (lod1 < 1.0) jc = mix(bspline(uJac, p0 / uL1).xyz, jc, smoothstep(0.5, 1.0, lod1));
  float J = (1.0 - jc.x) * (1.0 - jc.y) - jc.z * jc.z;
  float b = 1.0 - smoothstep(uJT - 0.15, uJT + 0.02, J);
  float hp = clamp(d.y / (0.5 * uHs + 0.3), 0.0, 1.5);
  float lip = uBreak * b * hp * hp * (0.25 * uHs + 0.2);
  vec2 wd = vec2(cos(uWindAng), sin(uWindAng));

  /* Растяжение козырьком вдоль хода волны: во сколько раз козырёк растягивает (или сжимает) поверхность
     сверх смещения волн, по соседним точкам на шаг ячейки. Считается по вершинам и интерполируется
     гладко: по производным во фрагменте оно было бы постоянным в треугольнике и ломалось бы на рёбрах.
     Сжатие ограничено долей 0,3: сильнее козырёк складывал бы сетку — ряд вершин переезжал бы через
     соседний, треугольники выворачивались изнанкой или вставали ребром, и у гребня шла бы тёмная
     зубчатая полоса. Козырёк в этой вершине уменьшается в lipK раз; нависание становится крутой стенкой. */
  vLipW = 0.0;
  float lipK = 1.0;
  if (uBreak > 0.0){
    float e = max(s, 0.3);
    vec2 fA = lipAlong(p0 + wd * e, lod1, lod2, wd), fB = lipAlong(p0 - wd * e, lod1, lod2, wd);
    float base = 1.0 + (fA.y - fB.y) / (2.0 * e);
    float dl = (fA.x - fB.x) / (2.0 * e);
    float dmin = -0.7 * max(base, 0.05);
    if (dl < dmin) lipK = dmin / dl;
    float sig = (base + lipK * dl) / max(base, 0.05);
    vLipW = smoothstep(0.1, 0.5, abs(log(max(sig, 0.05))));
  }
  lip *= lipK;

  vWorld = vec3(p0.x + d.x + wd.x * lip, d.y - 0.25 * lip * hp, p0.y + d.z + wd.y * lip);
  vRest = p0;
  vLip = wd * lip;
  vLipK = lipK;
  vBreak = uBreak * b;
  /* Высота дна — в вершинах, а не в каждом пикселе: во фрагменте она только начальная оценка пути луча до дна
     (его уточняют три шага по точной высоте) и порог прибойной пены, а дно всех морей лежит глубже 1 м под водой. */
  vFloorY = (uBottom > 0.5) ? floorHc(vWorld.xz, 0.0) : 0.0;
  gl_Position = uVP * vec4(vWorld, 1.0);
}
