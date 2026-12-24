/* Seas: water type, floor and default slider values.

   Water properties — absorption a and scattering b of Jerlov types from tables 4–6 of Solonenko, Mobley 2015 (Applied
   Optics 54(17)), at 600/550/450 nm (R/G/B channels). Type I has almost no particles: its b is the scattering of sea
   water itself b_w; on top of it — particle scattering b_p. Backscatter: water fraction 0.5, particles 0.0183
   (Petzold). The water type for each sea follows measurements:
   - Pacific Ocean, open: I — South Pacific gyre, the clearest natural water (Morel et al. 2007);
   - Mediterranean Sea: I — "very clear" and type 1 at north-eastern stations (METU thesis, table 10);
   - Black Sea: III — type 5 (= Jerlov III) in the western part, much dissolved organic matter (ibid.);
   - Caribbean Sea: IA — plankton-poor blue waters (Kd(490) from 0.03 m⁻¹, NOAA, Zhao et al. 2013);
     the turquoise comes from shallow carbonate sand;
   - Surin, Andaman Sea: II — Secchi disc visibility 8–15 m on the reefs in the south of the sea (SJST); for Surin
     itself there are no measurements, the type is an estimate. */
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
/* secchi — default clarity, m (the slider «Clarity»): from measurements where they differ from the value computed for the
   water type (secchiOf: I — 39, IA — 32, II — 16, III — 7).
   - Mediterranean: 24 m on average by satellite, eastern part together with the Red Sea (Frontiers in Marine Science, 2024, 1358899);
   - Black Sea: 7.4 m in the worst years (early 1990s), 20–22 m the record of 2016; 14 m is an estimate between them;
   - Surin: 8–15 m on the reefs in the south of the sea.
   lat, doy — latitude and day of the year for the sun, the moon and the stars (scene/celestial.js): the middle of the local summer, January in the South
   Pacific, July in the northern seas; for Surin the Thai summer, April: from May to October the monsoon closes the islands.
   set — settings of a typical summer day, the rest are the defaults of index.html: wind speed and direction (0 — to the east, 90 — to the south),
   fetch, clouds, foam. Wind speed and direction — means of the ERA5 reanalysis for 2020–2024 at one point of each sea; clouds are taken
   lower where the reanalysis counts thin high ones (Pacific, Caribbean, Surin). Fetch, crests and foam are an estimate; foam of the less salty
   Black Sea decays faster.
   swell — peak period, s, and direction of travel, degrees (as the wind) of the swell; its height is set.swell, m. Period and direction — means of the wave
   model of Open-Meteo for the same month of 2022–2025 (peak = 1.2 of the mean period); the height brings the whole sea to the mean height
   there (Pacific 2 m, Mediterranean and Black Sea 0.7, Surin 0.65), in the Caribbean it is the mean of the swell itself.
   bio — glow of the plankton at night: light that can be shaken out of the water, as cells/ml of 6·10⁸ photons each, and the share of it in large single
   sparks (Noctiluca, Pyrocystis, crustaceans). Right by the order of magnitude only:
   - Black Sea: ten times the central Mediterranean (Tokarev et al. 1999), many Noctiluca (Piontkovski et al. 2021);
   - Caribbean: as the open Sargasso Sea in summer, 600–1200 flashes per m³ (Van Keuren et al. 1990); a bay with Pyrodinium is about 160, by the slider;
   - Pacific and Surin: no measurements found, an estimate.
   floor: 0 — sand with seagrass meadows, 1 — white carbonate sand, 2 — coral with sand, 3 — dark mud */
const SEAS = {
  pacific: { type: 'I',   floor: 0, floorDepth: 35, lat: -26, doy: 20, swell: [12, -72], bio: [0.05, 0.8],
             set: { amp: 5.5, wind: 176, fetch: 800, swell: 1.9, chop: 1.2, brk: 0.4, sprayAmt: 0.15, foam: 0.015, foamDecay: 0.7, cloud: 0.35 } },
  med:     { type: 'I',   floor: 0, floorDepth: 20, secchi: 25, lat: 35, doy: 200, swell: [5.8, 64], bio: [0.1, 0.6],
             set: { amp: 4.5, wind: 63, fetch: 200, swell: 0.6, chop: 1.2, brk: 0.35, sprayAmt: 0.1, foam: 0.014, foamDecay: 0.8, cloud: 0.03 } },
  black:   { type: 'III', floor: 3, floorDepth: 15, secchi: 14, lat: 43.5, doy: 200, swell: [5, 64], bio: [1, 0.4],
             set: { amp: 5.5, wind: 94, fetch: 150, swell: 0.2, chop: 1.25, brk: 0.35, sprayAmt: 0.1, foam: 0.012, foamDecay: 1.1, foamBreakup: 0.65, cloud: 0.15 } },
  carib:   { type: 'IA',  floor: 1, floorDepth: 8, lat: 15, doy: 200, swell: [8, -177], bio: [0.2, 0.8],
             set: { amp: 10, wind: 174, fetch: 50, swell: 0.9, chop: 1.2, brk: 0.45, sprayAmt: 0.2, foam: 0.015, foamDecay: 0.7, cloud: 0.35, bottom: true } },
  surin:   { type: 'II',  floor: 2, floorDepth: 10, secchi: 12, lat: 9.4, doy: 105, swell: [13, -42], bio: [1, 0.6],
             set: { amp: 3, wind: 75, fetch: 60, swell: 0.6, chop: 1.1, brk: 0.25, sprayAmt: 0.05, foam: 0.012, foamDecay: 0.8, cloud: 0.3, bottom: true } },
};

/* Peak period of the swell, s: that of the sea, longer for a swell raised with the slider, so that it is never steeper than 0.04 (height to length;
   waves break at 0.14, and a swell is much gentler) */
function swellPeriod(sea, H){ return Math.max(sea.swell[0], Math.sqrt(2 * Math.PI * H / (0.04 * G))); }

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
