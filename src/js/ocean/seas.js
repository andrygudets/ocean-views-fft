/* Моря: тип воды, дно и значения ползунков по умолчанию.

   Свойства воды — поглощение a и рассеяние b типов Jerlov из таблиц 4–6 Solonenko, Mobley 2015 (Applied
   Optics 54(17)), на 600/550/450 нм (каналы R/G/B). Тип I почти без частиц: его b — рассеяние самой морской
   воды b_w; сверх него — рассеяние частицами b_p. Обратное рассеяние: у воды доля 0,5, у частиц 0,0183
   (по Петцольду). Тип воды для моря — по измерениям:
   - Тихий океан, открытый: I — южнотихоокеанский круговорот, самая чистая природная вода (Morel и др. 2007);
   - Средиземное море: I — «очень чистая» и тип 1 на станциях северо-востока (диссертация METU, табл. 10);
   - Чёрное море: III — тип 5 (= Jerlov III) в западной части, много растворённой органики (там же);
   - Карибский бассейн: IA — бедные планктоном синие воды (Kd(490) от 0,03 м⁻¹, NOAA, Zhao и др. 2013);
     бирюза — от мелкого карбонатного песка;
   - Сурин, Андаманское море: II — прозрачность по белому диску 8–15 м на рифах юга моря (SJST); для самого
     Сурина измерений нет, тип — оценка. */
const JERLOV = {
  I:   { a: [0.228, 0.062, 0.018],    b: [0.00122, 0.0017, 0.00381] },
  IA:  { a: [0.228, 0.0622, 0.0221],  b: [0.00283, 0.00354, 0.00631] },
  IB:  { a: [0.2278, 0.0623, 0.0235], b: [0.0488, 0.0536, 0.068] },
  II:  { a: [0.228, 0.0622, 0.0241],  b: [0.309, 0.358, 0.504] },
  III: { a: [0.229, 0.0646, 0.0388],  b: [0.845, 0.980, 1.38] },
};
const WATER_BW = JERLOV.I.b;
/* Поглощение чистой воды, 1/м, на 600/550/450 нм (Pope, Fry 1997, Applied Optics 36: 0,002224 / 0,000565 / 0,0000922
   1/см). Сверх него — примеси: частицы и растворённая органика; их и меняет ползунок «Прозрачность». */
const WATER_AW = [0.2224, 0.0565, 0.0092];
/* floor: 0 — песок с лугами водорослей, 1 — белый карбонатный песок, 2 — кораллы с песком, 3 — тёмный ил */
const SEAS = {
  pacific: { type: 'I',   floor: 0, floorDepth: 35 },
  med:     { type: 'I',   floor: 0, floorDepth: 20 },
  black:   { type: 'III', floor: 3, floorDepth: 15 },
  carib:   { type: 'IA',  floor: 1, floorDepth: 8 },
  surin:   { type: 'II',  floor: 2, floorDepth: 10 },
};

/* Обратное рассеяние b_b и доля воды в нём η_w по каналам */
function waterBb(t){
  const J = JERLOV[t];
  return J.b.map((b, i) => {
    const bp = Math.max(b - WATER_BW[i], 0), bbw = 0.5 * WATER_BW[i];
    return { bb: bbw + 0.0183 * bp, eta: bbw / (bbw + 0.0183 * bp) };
  });
}
/* Kd по Lee и др. 2005, 2013: (1 + 0,005·θ)·a + 4,259·(1 − 0,265·η_w)·(1 − 0,52·e^(−10,8·a))·b_b; θ — зенитный угол
   солнца, градусы */
function kdLee(a, bb, eta, theta){
  return (1 + 0.005 * theta) * a + 4.259 * (1 - 0.265 * eta) * (1 - 0.52 * Math.exp(-10.8 * a)) * bb;
}
/* Глубина видимости белого диска (Секки), м, по Lee и др. 2015: ln(|0,14 − R_rs|/0,013) / (2,5·min Kd), R_rs —
   над водой, в канале с наименьшим Kd: r_rs = 0,089·u + 0,125·u² под водой и R_rs = 0,52·r_rs/(1 − 1,7·r_rs)
   (QAA, Lee и др. 2002). Солнце на 30° от зенита. */
function secchiIOP(a, bp){
  let best = -1, kdB = 0, rB = 0;
  for (let i = 0; i < 3; i++){
    const bbw = 0.5 * WATER_BW[i], bb = bbw + 0.0183 * bp[i], eta = bbw / bb;
    const kd = kdLee(a[i], bb, eta, 30);
    if (best < 0 || kd < kdB){ best = i; kdB = kd; const u = bb / (a[i] + bb); rB = 0.089 * u + 0.125 * u * u; }
  }
  const Rrs = 0.52 * rB / (1 - 1.7 * rB);
  return Math.log(Math.abs(0.14 - Rrs) / 0.013) / (2.5 * kdB);
}
/* Свойства воды типа t при множителе примесей k: a = a_w + k·(a − a_w), b_p = k·b_p; рассеяние самой воды b_w — то же */
function waterIOP(t, k){
  const J = JERLOV[t];
  return { a: J.a.map((v, i) => WATER_AW[i] + k * Math.max(v - WATER_AW[i], 0)),
           bp: J.b.map((v, i) => k * Math.max(v - WATER_BW[i], 0)) };
}
function secchiOf(t){ const w = waterIOP(t, 1); return secchiIOP(w.a, w.bp); }
/* Множитель примесей k, при котором видимость диска равна s, м (делением пополам по ln k; видимость падает с k).
   Чище чистой морской воды не бывает: при s выше её видимости k = 0. */
function clarityK(t, s){
  const sec = k => { const w = waterIOP(t, k); return secchiIOP(w.a, w.bp); };
  if (s >= sec(0)) return 0;
  let lo = Math.log(1e-4), hi = Math.log(1e4);
  for (let i = 0; i < 40; i++){ const m = 0.5 * (lo + hi); if (sec(Math.exp(m)) > s) lo = m; else hi = m; }
  return Math.exp(0.5 * (lo + hi));
}
