uniform sampler2D uPrev;        /* прошлое поле шлейфов: R — плотность, G — возраст, с (взвешенный плотностью) */
uniform sampler2D uSprayTex;    /* поле брызг (0..1): откуда ветер срывает водяную пыль */
uniform float uDt, uInj, uTexel;   /* шаг, с; сила впрыска (ползунки «Брызги» и «Капли ↔ туман»); клетка поля, м */
uniform vec2 uDrift;            /* снос по ветру, доли плитки в секунду */
out vec4 frag;

/* Шлейфы водяной пыли на плитке крупного каскада (как пена, координаты покоя uv = xz / L1).
   Снос по ветру (полулагранжев шаг), сильное рассеяние, затухание; впрыск из поля брызг.
   Подобрано под ветер 20–30 м/с: шлейф у гребня плотный и узкий (не уже ~2 клеток, ~3 м), за 5–10 м
   расходится на несколько метров, к 15–20 м — лёгкая пелена, к 25–30 м почти исчезает:
   коэффициент рассеяния K = 3 + 12*возраст, м²/с; затухание exp(-t/0,8 с); в тумане ещё 1/(1 + 1,5*возраст). */
const float K0 = 3.0, K1 = 12.0, TAU = 0.8, RATE = 6.0;
void main(){
  vec2 n = vec2(textureSize(uPrev, 0));
  vec2 uv = gl_FragCoord.xy / n;
  vec2 src = uv - uDrift * uDt;                              /* откуда пришёл воздух за шаг */
  vec2 c0 = textureLod(uPrev, src, 0.0).rg;
  /* рассеяние: 5 выборок, радиус растёт с возрастом; вес соседей задаёт коэффициент K за шаг:
     дисперсия за шаг (w/2)*r^2 = 2*K*dt по каждой оси */
  float a0 = c0.g;
  float rm = uTexel * clamp(0.75 + 1.5 * a0, 0.75, 3.0);     /* радиус, м */
  float w = min(0.8, 4.0 * (K0 + K1 * a0) * uDt / (rm * rm));
  vec2 o = vec2(rm / uTexel) / n;
  vec2 s1 = textureLod(uPrev, src + vec2(o.x, 0.0), 0.0).rg, s2 = textureLod(uPrev, src - vec2(o.x, 0.0), 0.0).rg;
  vec2 s3 = textureLod(uPrev, src + vec2(0.0, o.y), 0.0).rg, s4 = textureLod(uPrev, src - vec2(0.0, o.y), 0.0).rg;
  float wn = 0.25 * w;
  float d = (1.0 - w) * c0.r + wn * (s1.r + s2.r + s3.r + s4.r);
  float da = (1.0 - w) * c0.r * c0.g + wn * (s1.r * s1.g + s2.r * s2.g + s3.r * s3.g + s4.r * s4.g);
  float a = da / max(d, 1e-5);
  d *= exp(-uDt / TAU);                                      /* затухание */
  float inj = uInj * textureLod(uSprayTex, uv, 0.0).r * RATE * uDt;   /* свежий впрыск, возраст 0 */
  float dn = d + inj;
  float an = a * d / max(dn, 1e-5) + uDt;
  frag = vec4(min(dn, 4.0), dn > 1e-5 ? min(an, 30.0) : 0.0, 0.0, 1.0);
}
