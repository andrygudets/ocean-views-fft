/* Накопление пены в координатах покоя воды и поле брызг. */
struct FoamP {
  a: vec4<f32>,   /* uL1, uDt, uJT, uJW */
  b: vec4<f32>,   /* uDecay, uJB, uBreak, uJS */
  c: vec4<f32>,   /* uSRate, uWd.x, uWd.y, uCrest */
  d: vec4<f32>,   /* uFoamN, 0, 0, 0 */
};
@group(0) @binding(0) var<uniform> P: FoamP;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var uJac: texture_2d<f32>;
@group(0) @binding(3) var uPrev: texture_2d<f32>;
@group(0) @binding(4) var uPrevS: texture_2d<f32>;
struct Out { @location(0) oFoam: vec4<f32>, @location(1) oSpray: vec4<f32> }

fn jac(uv: vec2<f32>) -> f32 {
  let j = textureSampleLevel(uJac, samp, uv, 0.0).xyz;
  return (1.0 - j.x) * (1.0 - j.y) - j.z * j.z;
}
@fragment fn fs(@builtin(position) pos: vec4<f32>) -> Out {
  let uv = pos.xy / P.d.x;
  let px = vec2<f32>(1.0 / P.d.x);
  let wd = P.c.yz;
  let J = jac(uv);
  /* Пена рождается только на вершине гребня, а не на всём склоне перед ним: активная зона обрушения —
     небольшая область на переднем склоне у самой вершины. Пена копится в координатах покоя, а гребень
     идёт сквозь них с фазовой скоростью, поэтому след позади гребня складывается сам и тает за секунды. */
  /* маска вершины гребня: якобиан здесь не выше, чем в ~2 м вперёд и назад по ходу волны */
  let Jf = jac(uv + wd * px * 2.0);
  let Jb = jac(uv - wd * px * 2.0);
  let crest = 1.0 - smoothstep(0.0, 0.03, J - min(Jf, Jb));
  /* острее гребень — плотнее пена: сила задаётся сразу глубиной схлопывания, без накопления по времени,
     иначе быстрый гребень не успевает оставить след */
  var inj = crest * pow(clamp((P.a.z - J) / P.a.w, 0.0, 1.0), 0.7);

  /* Гребень выдыхается. Настоящий бурун теряет энергию, и активная стадия обрушения коротка; гребень FFT
     энергии не теряет и обрушался бы без конца, оставляя сплошной след. Поэтому длина следа ограничена:
     когда свежая пена от гребня лежит в tA секундах позади него (на пройденном за tA пути), он больше
     не рождает пену и идёт чистым, пока след позади не растает. tA меняется по морю (0,6–1,4 с, пятна
     ~20 м), чтобы следы длинного гребня не складывались в ровный пунктир. */
  let cells = floor(P.a.x / 20.0 + 0.5);                       /* клеток шума на плитку: шаг ~20 м */
  let tA = mix(0.6, 1.4, clamp(0.5 + 0.75 * gnoiseP(uv * cells, cells), 0.0, 1.0));
  let back = textureSampleLevel(uPrev, samp, uv - wd * (P.c.w * tA / P.a.x), 0.0).r;
  let spent = smoothstep(0.6, 1.0, back);
  inj *= 1.0 - spent;

  /* Обрушение: в точке обрушения пены больше — до 2 «слоёв»: выше 1 (сплошная пена) держится ~1,5 с,
     потом пена распадается на вуаль. Обрушение тоже гаснет, когда гребень выдохся (spent). Пятно шире гребня в стороны (~2 м) и захватывает ~1 м позади гребня, но не перед ним:
     точка получает пену, если обрушается гребень в ней, сбоку или чуть впереди неё по ходу волны. */
  if (P.b.z > 0.0) {
    let sd = vec2<f32>(-wd.y, wd.x);
    var Jm = min(J, jac(uv + wd * px));
    Jm = min(Jm, min(jac(uv + sd * px * 2.0), jac(uv - sd * px * 2.0)));
    inj = max(inj, (1.0 - spent) * crest * P.b.z * 2.0 * sqrt(clamp((P.b.y - Jm) / P.a.w, 0.0, 1.0)));
  }
  let ij = vec2<i32>(vec2<i32>(pos.xy));
  let prev = textureLoad(uPrev, ij, 0).r;
  let oFoam = vec4<f32>(max(prev * exp(-P.a.y * P.b.x), inj), 0.0, 0.0, 1.0);

  /* Поле брызг (0..1): где гребень схлопывается сильнее порога брызг. Тает линейно: в 8 битах
     экспоненциальное таяние застревает на малых значениях, линейное доходит ровно до нуля. */
  let sInj = clamp((P.b.w - J) / P.a.w, 0.0, 1.0);
  let sPrev = textureLoad(uPrevS, ij, 0).r;
  let oSpray = vec4<f32>(max(sPrev - P.a.y * P.c.x, sInj), 0.0, 0.0, 1.0);
  return Out(oFoam, oSpray);
}
