uniform sampler2D uDisp1, uNrm1, uDisp2, uNrm2, uPrev;
uniform sampler2D uPrevS;                 /* прошлое поле брызг */
uniform float uL1, uL2, uDt, uJT, uJW, uDecay, uJB, uBreak;
uniform float uJS, uSRate;                /* порог брызг по якобиану; таяние поля брызг, 1/с */
uniform vec2 uWd;
uniform float uCrest;                     /* скорость обрушающегося гребня, м/с (~0,8 фазовой скорости пика) */
layout(location = 0) out vec4 oFoam;
layout(location = 1) out vec4 oSpray;

/* Гладкий градиентный шум с целочисленным хэшем (без синуса), сглаживание пятой степени.
   Решётка повторяется через period клеток, чтобы шум совпадал на краях плитки пены. Диапазон примерно -0,7..0,7. */
vec2 ghashP(vec2 p, float period){
  uvec2 q = uvec2(ivec2(mod(p, period))) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  return vec2(uvec2(n, n * 48271u) >> 8u) / 8388608.0 - 1.0;
}
float gnoiseP(vec2 p, float period){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(ghashP(i, period), f);
  float b = dot(ghashP(i + vec2(1.0, 0.0), period), f - vec2(1.0, 0.0));
  float c = dot(ghashP(i + vec2(0.0, 1.0), period), f - vec2(0.0, 1.0));
  float d = dot(ghashP(i + vec2(1.0, 1.0), period), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float jac(vec2 uv){
  vec2 u2 = uv * (uL1 / uL2);
  vec4 n1 = textureLod(uNrm1, uv, 0.0), n2 = textureLod(uNrm2, u2, LODJ);
  float c = textureLod(uDisp1, uv, 0.0).w + textureLod(uDisp2, u2, LODJ).w;
  return (1.0 - (n1.z + n2.z)) * (1.0 - (n1.w + n2.w)) - c * c;
}
void main(){
  vec2 px = 1.0 / vec2(textureSize(uPrev, 0));
  vec2 uv = gl_FragCoord.xy * px;
  float J = jac(uv);
  /* Пена рождается только на вершине гребня, а не на всём склоне перед ним: активная зона обрушения —
     небольшая область на переднем склоне у самой вершины. Пена копится в координатах покоя, а гребень
     идёт сквозь них с фазовой скоростью, поэтому след позади гребня складывается сам и тает за секунды. */
  /* маска вершины гребня: якобиан здесь не выше, чем в ~2 м вперёд и назад по ходу волны */
  float Jf = jac(uv + uWd * px * 2.0), Jb = jac(uv - uWd * px * 2.0);
  float crest = 1.0 - smoothstep(0.0, 0.03, J - min(Jf, Jb));
  /* острее гребень — плотнее пена: сила задаётся сразу глубиной схлопывания, без накопления по времени,
     иначе быстрый гребень не успевает оставить след */
  float inj = crest * pow(clamp((uJT - J) / uJW, 0.0, 1.0), 0.7);

  /* Гребень выдыхается. Настоящий бурун теряет энергию, и активная стадия обрушения коротка; гребень FFT
     энергии не теряет и обрушался бы без конца, оставляя сплошной след. Поэтому длина следа ограничена:
     когда свежая пена от гребня лежит в tA секундах позади него (на пройденном за tA пути), он больше
     не рождает пену и идёт чистым, пока след позади не растает. tA меняется по морю (0,6–1,4 с, пятна
     ~20 м), чтобы следы длинного гребня не складывались в ровный пунктир. */
  float cells = floor(uL1 / 20.0 + 0.5);                       /* клеток шума на плитку: шаг ~20 м */
  float tA = mix(0.6, 1.4, clamp(0.5 + 0.75 * gnoiseP(uv * cells, cells), 0.0, 1.0));
  float back = textureLod(uPrev, uv - uWd * (uCrest * tA / uL1), 0.0).r;
  float spent = smoothstep(0.6, 1.0, back);
  inj *= 1.0 - spent;

  /* Обрушение: в точке обрушения пены больше — до 2 «слоёв»: выше 1 (сплошная пена) держится ~1,5 с,
     потом пена распадается на вуаль. Обрушение тоже гаснет, когда гребень выдохся (spent). Пятно шире гребня в стороны (~2 м) и захватывает ~1 м позади гребня, но не перед ним:
     точка получает пену, если обрушается гребень в ней, сбоку или чуть впереди неё по ходу волны. */
  if (uBreak > 0.0){
    vec2 sd = vec2(-uWd.y, uWd.x);
    float Jm = min(J, jac(uv + uWd * px));
    Jm = min(Jm, min(jac(uv + sd * px * 2.0), jac(uv - sd * px * 2.0)));
    inj = max(inj, (1.0 - spent) * crest * uBreak * 2.0 * sqrt(clamp((uJB - Jm) / uJW, 0.0, 1.0)));
  }
  float prev = texelFetch(uPrev, ivec2(gl_FragCoord.xy), 0).r;
  oFoam = vec4(max(prev * exp(-uDt * uDecay), inj), 0.0, 0.0, 1.0);

  /* Поле брызг (0..1): где гребень схлопывается сильнее порога брызг. Тает линейно: в 8 битах
     экспоненциальное таяние застревает на малых значениях, линейное доходит ровно до нуля. */
  float sInj = clamp((uJS - J) / uJW, 0.0, 1.0);
  float sPrev = texelFetch(uPrevS, ivec2(gl_FragCoord.xy), 0).r;
  oSpray = vec4(max(sPrev - uDt * uSRate, sInj), 0.0, 0.0, 1.0);
}
