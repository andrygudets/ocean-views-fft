uniform float uTime, uWindAng, uStorm, uBottom, uFog, uMist;   /* облачность, туман, водяная пыль */
uniform vec3  uSun;

/* Высота дна. Вода в покое на y = 0. Дно целиком под водой: около −uFloorDepth, без пляжа и скал.
   uFloorDrop опускает его ещё ниже, когда волны выше ~20 м, чтобы впадины не доставали до песка. */
uniform float uFloorDrop;
uniform float uFloorDepth;   /* глубина дна выбранного моря, м */
uniform float uFloorType;    /* 0 — песок с лугами водорослей, 1 — белый карбонатный песок, 2 — кораллы с песком, 3 — тёмный ил */
/* Коралловые головы (тип дна 2): в клетке 4 м с вероятностью 0,55 — голова в случайной точке, радиус 0,6–1,8 м,
   высота 0,3–1,2 м, гладкий купол H·(1 − r²)² (r — до центра в долях радиуса). Итог: x — высота, yz — её
   градиент, w — доля головы (0 — песок между головами, 1 — коралл): для цвета дна. */
vec4 coralHeads(vec2 p){
  vec2 x = p / 4.0;
  vec2 i = floor(x), f = x - i;
  vec4 r = vec4(0.0);
  /* клетка решётки — целыми: q = клетка·K, соседи и сдвиги — сложением постоянных (хэш тот же побитно) */
  uvec2 q0 = uvec2(ivec2(i)) * uvec2(HK1, HK2);
  for (int yy = -1; yy <= 1; yy++){
    for (int xx = -1; xx <= 1; xx++){
      vec2 c = vec2(float(xx), float(yy));
      uvec2 qc = q0 + uvec2(ivec2(xx, yy)) * uvec2(HK1, HK2);
      vec2 rk = hash22Q(qc + uvec2(71u * HK1, 29u * HK2));
      if (rk.y > 0.55) continue;
      float R = mix(0.15, 0.45, rk.x);
      float H = mix(0.3, 1.2, hash22Q(qc + uvec2(13u * HK1, 91u * HK2)).x);
      vec2 d = (f - c - hash22Q(qc)) / R;
      float s = 1.0 - dot(d, d);
      if (s <= 0.0) continue;
      r.x += H * s * s;
      r.yz += H * 2.0 * s * (-2.0 * d) / (4.0 * R);
      r.w = max(r.w, smoothstep(0.0, 0.25, s));
    }
  }
  return r;
}
/* Сила гряд по типу дна: у ила рельеф гладкий, между кораллами песок тоньше */
float floorDuneK(){ return uFloorType > 2.5 ? 0.25 : (uFloorType > 1.5 ? 0.6 : 1.0); }
/* Дно — одна повторяющаяся плитка FT_N x FT_N с периодом FT_T м (scene/floortex.js, scene/floortex.frag), рисуется
   один раз при включении дна. uFloorA: rgb — рельеф плитки и его наклон; uFloorB: тон песка, поле лугов, цвет
   колоний кораллов, шероховатость колоний. Плитка читается в трёх масштабах с поворотом между ними:
   ×1 — гряды и пятна; ×8 (период 1 км) — крупные котловины; ×1/8 (период 16 м) — мелкие бугры у камеры.
   Поворот и разные масштабы сбивают повтор плитки. Волны, свет, глубина моря и головы кораллов — в пикселе.
   Только textureLod с уровнем по размеру пикселя: функции зовутся в ветвлениях и в вершинах. */
uniform highp sampler2D uFloorA, uFloorB;
const float FT_H0 = -1.0, FT_HR = 4.0, FT_SR = 1.0;   /* рельеф плитки −1…3 м, наклон ±1 (floortex.frag) */
const float FT_D = FT_T / FT_N;                       /* клетка плитки, м */
const float FT_HM = 0.6;                              /* средний рельеф плитки, м */
const float FT_K8 = 2.0, FT_K18 = 0.1;                /* амплитуды масштабов ×8 и ×1/8 */
const mat2 FT_R8 = mat2(0.7986, 0.6018, -0.6018, 0.7986);    /* поворот 37° для ×8 */
const mat2 FT_R18 = mat2(0.6018, -0.7986, 0.7986, 0.6018);   /* поворот −53° для ×1/8 */
vec2 ftU8(vec2 p){ return (FT_R8 * p) / (8.0 * FT_T) + vec2(0.37, 0.61); }
vec2 ftU18(vec2 p){ return (FT_R18 * p) * (8.0 / FT_T) + vec2(0.13, 0.79); }
/* mip-уровень плитки при клетке d м и размере пикселя на дне fp м (fp = 0 — полная деталь) */
float ftLod(float fp, float d){ return log2(max(fp, 1e-4) / d); }
/* рельеф плитки и его наклон в точке плитки u: vec3(высота, d/dx, d/dz) */
vec3 ftRel(vec2 u, float lod){
  vec4 a = textureLod(uFloorA, u, lod);
  return vec3(FT_H0 + FT_HR * a.r, (a.gb * 2.0 - 1.0) * FT_SR);
}
/* Мелкий масштаб гаснет по размеру пикселя: его бугры ~0,7–2,7 м */
float ftW18(float fp){ return 1.0 - smoothstep(0.1, 0.3, fp); }
/* Рельеф дна без глубины моря и без голов кораллов, м, и его наклон: vec3(высота, d/dx, d/dz).
   Средний рельеф 2,1 м, как у прежнего процедурного дна. Наклон масштаба M = s·R — sᵀ·Rᵀ·g (g·R в GLSL). */
vec3 floorRelief(vec2 p, float fp){
  vec3 r = ftRel(p / FT_T, ftLod(fp, FT_D));
  vec3 r8 = ftRel(ftU8(p), ftLod(fp, 8.0 * FT_D));
  r.x += FT_K8 * (r8.x - FT_HM) + 1.5;
  r.yz += (FT_K8 / 8.0) * (r8.yz * FT_R8);
  float w18 = ftW18(fp);
  if (w18 > 0.0){
    vec3 r18 = ftRel(ftU18(p), ftLod(fp, FT_D / 8.0));
    r.x += w18 * FT_K18 * (r18.x - FT_HM);
    r.yz += w18 * FT_K18 * 8.0 * (r18.yz * FT_R18);
  }
  return r;
}
bool floorCoral(){ return uFloorType > 1.5 && uFloorType < 2.5; }
/* Высота дна, м: плитка + глубина моря + головы кораллов; fp — размер пикселя на дне, м */
float floorHc(vec2 p, float fp){
  float h = -uFloorDepth - uFloorDrop + floorRelief(p, fp).x;
  if (floorCoral()) h += coralHeads(p).x;
  return h;
}
/* Точка дна: высота h, наклон g, параметры альбедо b, доля головы коралла m.
   b: r — тон песка (плитка и крупный масштаб), g — луга после порога (порог сдвигает крупный масштаб: луга не
   повторяются через период), b — цвет колоний, a — шероховатость колоний (мелкий масштаб; 0,5 — вдали). */
struct FloorPt { float h; vec2 g; vec4 b; float m; };
FloorPt floorAt(vec2 p, float fp){
  vec3 r = floorRelief(p, fp);
  FloorPt f;
  f.h = -uFloorDepth - uFloorDrop + r.x;
  f.g = r.yz;
  vec4 b = textureLod(uFloorB, p / FT_T, ftLod(fp, FT_D));
  vec4 b8 = textureLod(uFloorB, ftU8(p), ftLod(fp, 8.0 * FT_D));
  float gr = b.g + 0.3 * (b8.g - 0.49);   /* поле лугов в долях записи: (поле + 0,2)/1,3 */
  f.b = vec4(0.75 * b.r + 0.25 * b8.r, smoothstep(0.38, 0.55, gr), b.b, 0.5);
  f.m = 0.0;
  if (floorCoral()){
    vec4 c = coralHeads(p);
    f.h += c.x; f.g += c.yz; f.m = c.w;
    if (ftW18(fp) > 0.0) f.b.a = textureLod(uFloorB, ftU18(p), ftLod(fp, FT_D / 8.0)).a;
  }
  return f;
}
