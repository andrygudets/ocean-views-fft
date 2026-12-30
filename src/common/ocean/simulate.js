/* What a step of the sea needs besides the passes of the graphics card: the paths of the current and of the gusts, the heights of the sea, the thresholds of the foam. The passes stand in webgl/ocean/simulate.js and webgpu/ocean/simulate.js */
let hs = 0, hsWind = 0, sigma = 0, jFoam = -10, foamAmt = 0;   /* heights of the sea and of the wind waves, m; spread of the smoothed Jacobian; its threshold for the birth of foam; gain of the displayed foam */
const SPRAY_FADE = 2.5;   /* decay of the spray field, 1/s */
/* Accumulated integrals of the surface current: D = ∫ currentAt(P, 0) dt (m, medium.js), the drift by the wind and the own current of the sea together,
   C = ∫ P.current dt (m), the own current alone. Wind and current may change, but the drift history stays continuous: the foam pattern and
   the ripples come from D, not from the current U·t. */
let driftPosX = 0, driftPosZ = 0, ownPosX = 0, ownPosZ = 0;
/* Path of the gusts along the wind, m, modulo the period of their pattern (gustK of the water shaders): gusts run over the water at 0.4 of the wind speed */
const GUST_PER = 17280;
let gustPos = 0;
let foamStill = 0;   /* for how many times of its life the foam has been melting without a breaking crest; FOAM_GONE — e to this power is nothing */
const FOAM_GONE = 9;
/* The sea begins anew: all the paths at zero */
function seaAnew(){ foamStill = 0; driftPosX = driftPosZ = ownPosX = ownPosZ = gustPos = 0; }

/* The «Foam» slider -> gain on the displayed density, linear in visible foam. r = value / 0.015:
   0 — no foam, 1 — the default, 2 — twice the visible foam. The visible fraction V was measured on frames:
   top view from ~200 m, 200 frames, mean foam coverage (foam in water.frag) at winds 12, 20, 30 and 45 m/s.
   The ratio V(k) / V(1) hardly depends on the wind (spread ~10 %), FOAM_R is its mean at gain FOAM_K;
   the table is inverted piecewise-linearly. */
const FOAM_R = [0, 0.01, 0.145, 0.305, 0.521, 0.747, 1, 1.504, 1.966, 2.41];
const FOAM_K = [0, 0.25, 0.5, 0.625, 0.75, 0.875, 1, 1.25, 1.5, 1.75];
function foamGain(r){
  if (r <= 0) return 0;
  for (let i = 1; i < FOAM_R.length; i++)
    if (r <= FOAM_R[i]) return FOAM_K[i - 1] + (FOAM_K[i] - FOAM_K[i - 1]) * (r - FOAM_R[i - 1]) / (FOAM_R[i] - FOAM_R[i - 1]);
  return FOAM_K[FOAM_K.length - 1];
}

/* The spectrum parameters it was computed with: when they change the spectrum is recomputed (wind, fetch,
   direction, swell, depth — the floor and the sea change the depth). */
let specKey = '', specSwell = null;
/* One step, dt, s. P — parameters (wind U, m/s; fetch F, m; direction wind, rad; swell — height swell, m, peak period swellT, s, direction swellDir, rad; steepness chop;
   depth; foam foam, foamDecay, foamBreakup; spray sprayAmt; breaking brk). Result: spectrum — the waves are other ones than in the last step, their spectrum has to be drawn anew; swell — swellOf; wd — the wind as a unit vector; drift — the surface current, m/s;
   jW — width of the threshold of the Jacobian, jB — its threshold for the sharpest third of the foam; crest — speed of the breaking crest, m/s; bubK — decay of the bubbles, 1/s; reserve — how much foam a breaker may lay, in layers; foams — there is foam or spray to count; plumeWind —
   way of the plumes, tiles a second */
function seaStep(dt, P){
  /* The same step dt and the same current as the foam advection and the water drawing: when the wind or the current changes, the accumulated history does not jump. */
  const drift = currentAt(P, 0), wd = [Math.cos(P.wind), Math.sin(P.wind)];
  driftPosX += drift[0] * dt;
  driftPosZ += drift[1] * dt;
  ownPosX += P.current[0] * dt;
  ownPosZ += P.current[1] * dt;
  gustPos = (gustPos + 0.4 * P.U * dt) % GUST_PER;

  const key = [P.U, P.F, P.wind, P.depth, P.swell, P.swellT, P.swellDir].join('|'), spectrum = key !== specKey;
  if (spectrum){
    specSwell = swellOf(P.swell, P.swellT, P.swellDir, P.depth);
    spectrumStats(P.U, P.F, P.wind, P.depth, specSwell);
    specKey = key;
  }

  /* thresholds: the foam fraction by Monahan, the Jacobian threshold by the Gaussian σ */
  for (const c of cascades) c.sigma = P.chop * c.k2sum;
  /* spread of the smoothed Jacobian: the foam and breaking thresholds are computed from it */
  sigma = P.chop * Math.hypot(...cascades.map(c => c.k2low));
  hs = 4 * Math.sqrt(cascades.reduce((s, c) => s + c.var, 0));
  hsWind = Math.sqrt(Math.max(hs * hs - P.swell * P.swell, 0));   /* wind waves only: they break, the swell does not */
  /* Where a crest breaks and foam is born — from the wind, not from the «Foam» slider: this threshold is
     used by foam, spray, the lip and the white water. The area fraction
     below the threshold is the one the slider used to give at its default position (0.015): Monahan's norm
     W = 3.84e-6 * U^3.41, visible fraction 0.15 * min(2W, 0.45), area from the dependence measured on
     frames V = 1.35 * c^1.36 (measurements at winds 12-60 m/s; here it is inverted).
     The «Foam» slider is a gain on the displayed density foamAmt, linear in visible foam (foamGain). */
  const WM = 3.84e-6 * Math.pow(P.U, 3.41);
  const coverOf = v => Math.min(0.5, Math.pow(Math.min(v, 0.45) / 1.35, 0.735));
  const coverD = coverOf(0.15 * Math.min(2 * WM, 0.45)), under = share => coverD > 1e-4 ? 1 - invNorm(1 - share * coverD) * sigma : -10;
  jFoam = under(1);
  foamAmt = foamGain(P.foam / 0.015);
  /* bubbles outlive the foam: 1.5 times on small waves, 2 at Hs 4 m, up to 4 in a heavy storm (deeper clouds rise longer) */
  const bubK = P.foamDecay / (1.5 + 2.5 * (1 - Math.exp(-hsWind / 18)));
  /* In a wind so light that no crest breaks anywhere (jFoam) the foam is not counted either, as soon as the last of it and its bubbles have melted */
  foamStill = jFoam > -5 ? 0 : Math.min(foamStill + dt * Math.min(bubK, P.foamDecay, SPRAY_FADE), 2 * FOAM_GONE);
  const fly = 0.95 * P.U / L1;   /* the spray flies a little slower than the wind, but faster than the crest */
  return { spectrum, swell: specSwell, wd, drift, jW: Math.max(0.8 * sigma, 1e-3), jB: under(0.35), crest: 0.8 * G / peakOmega(P.U, P.F), bubK,
    reserve: Math.pow(2, 2 - 2 * P.foamBreakup),   /* 2^(2 - 2b) from the «Foam breakup» slider — 4 / 2 / 1 at b = 0 / 0.5 / 1 */
    foams: (P.foam > 0 || P.sprayAmt > 0) && foamStill < FOAM_GONE, plumeWind: wd.map(v => v * fly) };
}
/* Time and drift as integers, for the phase of the waves: ticks of 1/4096 s modulo 2^24; the drift D — the same as for foam and ripples (the current carries the waves as it does the foam) — in the
   coordinates of the tile [a, b] of a cascade, modulo 1, × 2^24. Computed in double. */
const WHOLE = 16777216, ticksOf = time => Math.floor(time * 4096) % WHOLE;
const driftTicks = ([a, b]) => [a * driftPosX + b * driftPosZ, a * driftPosZ - b * driftPosX].map(x => Math.floor((x / L1 - Math.floor(x / L1)) * WHOLE) % WHOLE);
