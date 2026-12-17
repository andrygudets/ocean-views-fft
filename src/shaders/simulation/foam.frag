uniform sampler2D uDisp1, uNrm1, uDisp2, uNrm2, uPrev;
uniform sampler2D uPrevS;                 /* прошлое поле брызг */
uniform float uL1, uL2, uDt, uJT, uJW, uDecay, uJB, uBreak;
uniform float uJS, uSRate;                /* порог брызг по якобиану; таяние поля брызг, 1/с */
uniform vec2 uWd;
layout(location = 0) out vec4 oFoam;
layout(location = 1) out vec4 oSpray;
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
  /* острее гребень — плотнее пена: сила задаётся сразу глубиной схлопывания, без накопления по времени,
     иначе быстрый гребень не успевает оставить след */
  float inj = pow(clamp((uJT - J) / uJW, 0.0, 1.0), 0.7);

  /* Обрушение: в точке обрушения пены больше — до 4 «слоёв» (значение выше 1 дольше остаётся сплошным
     и дольше тает). Пятно шире гребня: вода падает вперёд по ходу волны (~3 м) и в стороны (~2 м),
     поэтому точка получает пену, если обрушается гребень чуть позади неё или сбоку. */
  if (uBreak > 0.0){
    vec2 sd = vec2(-uWd.y, uWd.x);
    float Jm = min(min(J, jac(uv - uWd * px * 1.5)), min(jac(uv - uWd * px * 3.0), jac(uv + uWd * px)));
    Jm = min(Jm, min(jac(uv + sd * px * 2.0), jac(uv - sd * px * 2.0)));
    inj = max(inj, uBreak * 4.0 * sqrt(clamp((uJB - Jm) / uJW, 0.0, 1.0)));
  }
  float prev = texelFetch(uPrev, ivec2(gl_FragCoord.xy), 0).r;
  oFoam = vec4(max(prev * exp(-uDt * uDecay), inj), 0.0, 0.0, 1.0);

  /* Поле брызг (0..1): где гребень схлопывается сильнее порога брызг. Тает линейно: в 8 битах
     экспоненциальное таяние застревает на малых значениях, линейное доходит ровно до нуля. */
  float sInj = clamp((uJS - J) / uJW, 0.0, 1.0);
  float sPrev = texelFetch(uPrevS, ivec2(gl_FragCoord.xy), 0).r;
  oSpray = vec4(max(sPrev - uDt * uSRate, sInj), 0.0, 0.0, 1.0);
}
