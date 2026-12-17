layout(location = 0) in vec2 aPos;          /* (u, v) в [0,1]: азимут и угол под горизонтом в координатах камеры */
uniform mat4 uVP;
uniform float uL1, uL2, uJBreak, uBreak, uHs, uWindAng;
uniform float uYaw0, uPhi, uPsiLo, uPsiHi, uHm;
uniform vec2 uEyeXZ, uGrid;                  /* вершина веера в плоскости xz, чуть позади камеры; (RAD_COLS, RAD_ROWS) */
uniform sampler2D uDisp1, uDisp2, uNrm1, uNrm2;
out vec3 vWorld;
out vec2 vRest;
out float vBreak;

/* Кубический B-сплайн на mip-уровне 0 за 4 билинейные выборки (как bicubicR в water.frag, но все 4 канала).
   Волны мелкого каскада у предела Найквиста (~2 клетки на длину) при билинейной фильтрации пульсируют
   на месте вместо того, чтобы бежать; B-сплайн их подавляет и даёт гладкую поверхность. Мелкие детали
   остаются в карте нормалей фрагментного шейдера. */
/* Билинейная выборка уровня 0 с весами во float: 4 texelFetch, повтор плитки — по mod (у текстур REPEAT).
   Аппаратный фильтр считает веса в фиксированной точке, а сетка едет вместе с камерой: ближние вершины
   прыгают между ступенями весов (у каскада 1000 м шаг ~15 мм), и с 1 м над водой это видно как дрожь. */
vec4 bilinFetch(sampler2D tex, vec2 uv){
  ivec2 n = textureSize(tex, 0);
  vec2 sz = vec2(n);
  vec2 x = uv * sz - 0.5;
  vec2 i = floor(x), f = x - i;
  ivec2 a = ivec2(mod(i, sz)) % n, b = ivec2(mod(i + 1.0, sz)) % n;   /* % от неотрицательных — на случай округления до sz */
  vec4 t00 = texelFetch(tex, a, 0),            t10 = texelFetch(tex, ivec2(b.x, a.y), 0);
  vec4 t01 = texelFetch(tex, ivec2(a.x, b.y), 0), t11 = texelFetch(tex, b, 0);
  return mix(mix(t00, t10, f.x), mix(t01, t11, f.x), f.y);
}

vec4 cubicW(float v){
  vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v;
  vec4 s = n * n * n;
  float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x;
  return vec4(x, y, z, 6.0 - x - y - z) / 6.0;
}
vec4 bspline(sampler2D tex, vec2 uv){
  vec2 size = vec2(textureSize(tex, 0));
  uv = uv * size - 0.5;
  vec2 f = fract(uv);
  uv -= f;
  vec4 xc = cubicW(f.x), yc = cubicW(f.y);
  vec4 c = uv.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 o = (c + vec4(xc.yw, yc.yw) / s) / size.xxyy;
  vec4 s0 = bilinFetch(tex, o.xz), s1 = bilinFetch(tex, o.yz);   /* веса фильтра во float, не аппаратные */
  vec4 s2 = bilinFetch(tex, o.xw), s3 = bilinFetch(tex, o.yw);
  float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
  return mix(mix(s3, s2, sx), mix(s1, s0, sx), sy);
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
  vec4 n1 = textureLod(uNrm1,  p0 / uL1, lod1), n2 = textureLod(uNrm2,  p0 / uL2, lod2);
  vec3 d = d1.xyz + d2.xyz;

  /* Обрушение (барашек): где гребень схлопывается, верхушка уходит вперёд по ходу волны.
     Сдвиг ~ квадрату высоты над средним уровнем: двигается только верх, склон нависает. */
  float lodJ = max(lod2, LODJ);                      /* рябь гребень не обрушивает */
  vec4 m2 = textureLod(uNrm2, p0 / uL2, lodJ);
  float c = d1.w + textureLod(uDisp2, p0 / uL2, lodJ).w;
  float J = (1.0 - (n1.z + m2.z)) * (1.0 - (n1.w + m2.w)) - c * c;
  float b = 1.0 - smoothstep(uJBreak - 0.15, uJBreak + 0.02, J);
  float hp = clamp(d.y / (0.5 * uHs + 0.3), 0.0, 1.5);
  float lip = uBreak * b * hp * hp * (0.25 * uHs + 0.2);
  vec2 wd = vec2(cos(uWindAng), sin(uWindAng));

  vWorld = vec3(p0.x + d.x + wd.x * lip, d.y - 0.25 * lip * hp, p0.y + d.z + wd.y * lip);
  vRest = p0;
  vBreak = uBreak * b;
  gl_Position = uVP * vec4(vWorld, 1.0);
}
