/* Water of the seas: its optics, the silt and the plankton in it, the period of the swell.

   Water properties — absorption a and scattering b of Jerlov types from tables 4–6 of Solonenko, Mobley 2015 (Applied
   Optics 54(17)), at 600/550/450 nm (R/G/B channels). Type I has almost no particles: its b is the scattering of sea
   water itself b_w; on top of it — particle scattering b_p. Backscatter: water fraction 0.5, particles 0.0183
   (Petzold). Which sea has which type — src/scenes. */
const JERLOV = {
  I:   { a: [0.228, 0.062, 0.018],    b: [0.00122, 0.0017, 0.00381] },
  IA:  { a: [0.228, 0.0622, 0.0221],  b: [0.00283, 0.00354, 0.00631] },
  IB:  { a: [0.2278, 0.0623, 0.0235], b: [0.0488, 0.0536, 0.068] },
  II:  { a: [0.228, 0.0622, 0.0241],  b: [0.309, 0.358, 0.504] },
  III: { a: [0.229, 0.0646, 0.0388],  b: [0.845, 0.980, 1.38] },
};
const WATER_BW = JERLOV.I.b;
/* Absorption of pure water, 1/m, at 600/550/450 nm (Pope, Fry 1997, Applied Optics 36: 0.002224 / 0.000565 / 0.0000922
   1/cm). On top of it — impurities: particles and dissolved organic matter; the «Clarity» slider changes them. */
const WATER_AW = [0.2224, 0.0565, 0.0092];
/* Types of the floor by the words of a scene (floor.kind, src/scenes/scene.schema.json); the place in the list is the number of the type in the shaders (uFloorType, common/scene.glsl) */
const FLOOR_KINDS = ['sand', 'carbonate', 'coral', 'mud'];
/* Peak period of the swell, s: that of the scene, T, longer for a swell of a greater height H, m, so that it is never steeper than 0.04 (height to length;
   waves break at 0.14, and a swell is much gentler) */
function swellPeriod(T, H){ return Math.max(T, Math.sqrt(2 * Math.PI * H / (0.04 * G))); }

/* Backscatter b_b and the water fraction in it η_w per channel */
function waterBb(t){
  const J = JERLOV[t];
  return J.b.map((b, i) => {
    const bp = Math.max(b - WATER_BW[i], 0), bbw = 0.5 * WATER_BW[i];
    return { bb: bbw + 0.0183 * bp, eta: bbw / (bbw + 0.0183 * bp) };
  });
}
/* Kd after Lee et al. 2005, 2013: (1 + 0.005·θ)·a + 4.259·(1 − 0.265·η_w)·(1 − 0.52·e^(−10.8·a))·b_b; θ — sun zenith
   angle, degrees */
function kdLee(a, bb, eta, theta){
  return (1 + 0.005 * theta) * a + 4.259 * (1 - 0.265 * eta) * (1 - 0.52 * Math.exp(-10.8 * a)) * bb;
}
/* Secchi disc visibility depth, m, after Lee et al. 2015: ln(|0.14 − R_rs|/0.013) / (2.5·min Kd), R_rs —
   above water, in the channel with the smallest Kd: r_rs = 0.089·u + 0.125·u² under water and R_rs = 0.52·r_rs/(1 − 1.7·r_rs)
   (QAA, Lee et al. 2002). Sun at 30° from the zenith. */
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
/* Water properties of type t with impurity factor k: a = a_w + k·(a − a_w), b_p = k·b_p; water scattering b_w stays the same */
function waterIOP(t, k){
  const J = JERLOV[t];
  return { a: J.a.map((v, i) => WATER_AW[i] + k * Math.max(v - WATER_AW[i], 0)),
           bp: J.b.map((v, i) => k * Math.max(v - WATER_BW[i], 0)) };
}
function secchiOf(t){ const w = waterIOP(t, 1); return secchiIOP(w.a, w.bp); }
/* Impurity factor k at which the disc visibility equals s, m (bisection over ln k; visibility falls with k).
   There is nothing clearer than pure sea water: for s above its visibility k = 0. */
function clarityK(t, s){
  const sec = k => { const w = waterIOP(t, k); return secchiIOP(w.a, w.bp); };
  if (s >= sec(0)) return 0;
  let lo = Math.log(1e-4), hi = Math.log(1e4);
  for (let i = 0; i < 40; i++){ const m = 0.5 * (lo + hi); if (sec(Math.exp(m)) > s) lo = m; else hi = m; }
  return Math.exp(0.5 * (lo + hi));
}
/* Silt the waves raise from the floor: added particle scattering, 1/m, the same in every channel. The water at the floor moves
   with the speed of linear waves u = Hs·ω/(2√2·sinh(kD)) (ω — spectrum peak, D — floor depth); above the threshold
   (sand 0.25 m/s, mud 0.12 m/s) the amount grows as (u/u_t)² − 1 and levels off. The thresholds and the amount are chosen by eye, not
   measured. Wind waves and swell add up as energy. P — frame parameters, P.silt — the slider «Silt from waves», 0 — none. */
function siltB(floor, P){
  if (P.silt <= 0) return 0;
  const at = (H, w) => {   /* speed at the floor of waves of height H and frequency w */
    const k0 = w * w / G;
    let k = k0;
    for (let i = 0; i < 40; i++) k = 0.5 * (k + k0 / Math.tanh(k * P.depth));
    return H * w / (2.828 * Math.sinh(Math.min(k * P.depth, 50)));
  };
  const u = Math.hypot(at(hsAt(P.U, P.F), peakOmega(P.U, P.F)), P.swell > 0 ? at(P.swell, 2 * Math.PI / P.swellT) : 0), mud = floor === 3;
  const x = Math.max(Math.pow(u / (mud ? 0.12 : 0.25), 2) - 1, 0);
  return P.silt * (mud ? 0.24 : 0.12) * x / (1 + x / 12);
}
/* Absorption of the silt as a share of its scattering: more in the blue, the water turns yellowish-green */
const SILT_A = [0.01, 0.02, 0.05];
/* Plankton on top of the water of the sea: added absorption a, scattering bp and backscattering bb, 1/m, at 600/550/450 nm.
   chl — chlorophyll, mg/m³: absorption of particles A·chl^E (Bricaud et al. 1998, table as published in the Ocean Optics Web Book) and of the organic
   matter dissolved with them, 20 % of it at 440 nm, exp(−0.014·(λ − 440)); scattering 0.416·chl^0.766 at 550 nm (Loisel and Morel 1998) and its
   backward share 0.002 + 0.01·(0.5 − 0.25·lg chl)·(λ/550)^ν (Morel et al. 2002).
   cocco — cells of coccolithophores, millions per litre: their chalk plates scatter all colours and hardly absorb. 0.0017 1/m of backscattering per million
   cells is fitted to the brightness of a bloom in the Black Sea: reflectance Rrs 0.018 1/sr at 555 nm for 10 million cells (Stanichny, Kubryakova, Kubryakov 2021);
   the backward share of ~0.02 is taken the same as for other particles. Result: the sums of both, ch — backscattering of the chalk alone. */
const CHL_A = [0.0085, 0.0118, 0.0479], CHL_E = [0.8049, 0.8385, 0.6151], LAMBDA = [600, 550, 450];
function planktonIOP(chl, cocco){
  const r = { a: [0, 0, 0], bp: [0, 0, 0], bb: [0, 0, 0], ch: [0, 0, 0] };
  if (chl > 0){
    const lg = Math.log10(Math.max(chl, 0.02)), nu = chl < 2 ? 0.5 * (lg - 0.3) : 0, ay = 0.2 * 0.0520 * Math.pow(chl, 0.6350);
    LAMBDA.forEach((l, i) => {
      const w = Math.pow(l / 550, nu), bp = 0.416 * Math.pow(chl, 0.766) * w;
      r.a[i] = CHL_A[i] * Math.pow(chl, CHL_E[i]) + ay * Math.exp(-0.014 * (l - 440));
      r.bp[i] = bp;
      r.bb[i] = bp * (0.002 + 0.01 * (0.5 - 0.25 * lg) * w);
    });
  }
  LAMBDA.forEach((l, i) => { const bb = 0.0017 * cocco * Math.pow(550 / l, 1.2); r.ch[i] = bb; r.bb[i] += bb; r.bp[i] += bb / 0.02; });
  return r;
}
