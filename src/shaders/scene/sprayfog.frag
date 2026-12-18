uniform vec3 uF, uR, uU, uCam;
uniform sampler2D uDisp1, uDisp2;       /* смещение поверхности: луч кончается на воде */
uniform sampler2D uPlume;               /* шлейфы: R — плотность, G — возраст, с */
uniform float uHs, uJit, uWindSpd;      /* uJit — номер кадра для дрожания шага */
in vec2 vUV;
out vec4 frag;

/* Туман брызг: объёмные шлейфы водяной пыли, луч из камеры в половинном разрешении.
   Слой y от -0,6*Hs до 1,6*Hs + 4, не дальше 130 м, 16 шагов с дрожанием по пикселю и кадру.
   К 80–130 м плотность плавно гаснет: дальние волны не дают мелкого шума у горизонта.
   Выход — с предумноженной альфой (цвет уже после тон-маппинга, альфа = 1 - пропускание). */
const float SIGMA = 0.6;                /* ослабление на единицу плотности, 1/м */
const float G_HG = 0.6;                 /* Хеньи — Гринстейн: сильное свечение в сторону солнца */
const float SPRAY_FAR = 130.0, SPRAY_FADE0 = 80.0;   /* предел луча и начало спада плотности, м */
const int SPRAY_STEPS = 16;             /* шагов трассировки */

float waterH(vec2 xz, float step){
  float l1 = log2(max(step / (uL1 / 256.0), 1.0)), l2 = log2(max(step / (uL2 / 256.0), 1.0));
  return textureLod(uDisp1, xz / uL1, l1).y + textureLod(uDisp2, xz / uL2, l2).y;
}
/* плотность тумана в точке p над водой высотой h: шлейфы водяной пыли */
float fogDens(vec3 p, float h){
  vec2 pl = plumeSample(uPlume, p.xz / uL1);
  if (!(pl.r >= 1e-3)) return 0.0;
  float z = max(p.y - h, 0.0);
  float a = pl.g;
  float H = 0.4 + 1.2 * a;                                   /* с возрастом шлейф поднимается */
  float rho = pl.r * exp(-z / H) / (1.0 + 1.5 * a);           /* расходясь, редеет */
  /* рваные пряди: объёмный шум из двух уровней, плывёт по ветру */
  vec2 wd = vec2(cos(uWindAng), sin(uWindAng));
  vec3 q = (p - vec3(wd.x, 0.0, wd.y) * (0.6 * uWindSpd * uTime)) * 0.45;
  float nz = 0.65 * vnoise3(q) + 0.35 * vnoise3(q * 2.3 + 7.1);
  return rho * smoothstep(0.3, 0.7, nz);
}
void main(){
  vec3 d = normalize(uF + uR * vUV.x + uU * vUV.y);
  if (rayStartsUnder(d)){ frag = vec4(0.0); return; }   /* луч начинается под водой: брызг не видно */
  float y0 = -0.6 * uHs, y1 = 1.6 * uHs + 4.0;
  float t0 = 0.0, t1 = SPRAY_FAR;
  if (abs(d.y) > 1e-4){
    float ta = (y0 - uCam.y) / d.y, tb = (y1 - uCam.y) / d.y;
    t0 = max(t0, min(ta, tb));
    t1 = min(t1, max(ta, tb));
  } else if (uCam.y < y0 || uCam.y > y1){
    t1 = -1.0;
  }
  if (t1 <= t0){ frag = vec4(0.0); return; }
  float jit = hash21(gl_FragCoord.xy + vec2(mod(uJit, 64.0) * 37.0, mod(uJit, 64.0) * 11.0));
  float dt = (t1 - t0) / float(SPRAY_STEPS);
  float cosT = dot(d, uSun);
  float phase = (1.0 - G_HG * G_HG) / pow(1.0 + G_HG * G_HG - 2.0 * G_HG * cosT, 1.5);   /* 1 — изотропно */
  vec3 sunC = sunColor(uSun) * smoothstep(-0.05, 0.1, uSun.y);
  vec3 amb = skyCol(vec3(0.0, 1.0, 0.0), uSun) * 0.6;       /* рассеянный свет неба сверху */
  float T = 1.0;
  vec3 L = vec3(0.0);
  for (int i = 0; i < SPRAY_STEPS; i++){
    float t = t0 + (float(i) + jit) * dt;
    vec3 p = uCam + d * t;
    float h = waterH(p.xz, dt);
    if (p.y < h) break;                                       /* луч дошёл до воды */
    float fade = 1.0 - smoothstep(SPRAY_FADE0, SPRAY_FAR, t);
    float rho = fogDens(p, h) * fade;
    if (!(rho >= 1e-4)) continue;
    /* дешёвая самотень: плотность в 1,5 м к солнцу */
    float sh = exp(-SIGMA * fogDens(p + uSun * 1.5, h) * fade * 1.5);
    float tr = exp(-SIGMA * rho * dt);
    L += T * (1.0 - tr) * (sunC * phase * sh + amb);
    T *= tr;
    if (T < 0.02) break;
  }
  float al = 1.0 - T;
  if (!(al > 1e-4) || !(al <= 1.0)){ frag = vec4(0.0); return; }
  vec3 col = tone(L / al);
  col = mix(vec3(0.0), col, greaterThanEqual(col, vec3(0.0)));
  col = min(col, vec3(1.0));
  frag = vec4(col * al, al);
}
