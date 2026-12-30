/* Simulation passes per frame: spectrum, FFT, assembly, foam and breaking thresholds, foam accumulation. */
let hs = 0, hsWind = 0, sigma = 0, jFoam = -10, foamAmt = 0;
const SPRAY_FADE = 2.5;   /* decay of the spray field, 1/s */
/* Accumulated integrals of the surface current: D = ∫ currentAt(P, 0) dt (m, medium.js), the drift by the wind and the own current of the sea together,
   C = ∫ P.current dt (m), the own current alone, W = ∫ wind dt (s).
   Wind and current may change, but the drift history stays continuous: the foam pattern and
   the ripples come from D and W, not from the current U·t. */
let driftPosX = 0, driftPosZ = 0, ownPosX = 0, ownPosZ = 0;
/* Path of the gusts along the wind, m, modulo the period of their pattern (watersurface.glsl, gustK): gusts run over the water at 0.4 of the wind speed */
const GUST_PER = 17280;
let gustPos = 0;
/* Nothing is left of the sea so far: neither the foam with the bubbles, the spray and its plumes, nor the paths */
let foamStill = 0;
const FOAM_GONE = 9;
function simRestart(){
  foamStill = 0;
  for (const t of [...foamFB, ...plumeFB]) gpuClear(t, [0, 0, 0, 0]);
  foamTex.forEach(gpuMips);
  foamLive = plumeLive = false;
  spraySeekForget();
  driftPosX = driftPosZ = ownPosX = ownPosZ = gustPos = 0;
}

/* The FFT runs in radix-4 passes: N must be a power of four (and match const int N in fft.frag,
   fft_last.frag and spectrum.glsl) */
{
  let n = N;
  while (n > 1 && n % 4 === 0) n /= 4;
  if (n !== 1) fail(L('FFT grid size N = ' + N + ' is not a power of 4: the radix-4 inverse FFT will not work.',
                  'Размер сетки FFT N = ' + N + ' не степень четвёрки: обратное FFT с радиксом 4 работать не будет.'));
}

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
let specKey = '';

/* Simulation step. P — parameters (wind U, m/s; fetch F, m; direction wind, rad; swell — height swell, m, peak period swellT, s, direction swellDir, rad; steepness chop;
   depth; foam foam, foamDecay, foamBreakup; spray sprayAmt; breaking brk), time — time, s, dt — step, s. */
function simulate(time, dt, P){
  /* Drift integrals: the same step dt and the same current as the foam advection (below) and the water drawing.
     When the wind or the current changes, the accumulated history does not jump. */
  const drift = currentAt(P, 0);
  const wdx = Math.cos(P.wind), wdz = Math.sin(P.wind);
  driftPosX += drift[0] * dt;
  driftPosZ += drift[1] * dt;
  ownPosX += P.current[0] * dt;
  ownPosZ += P.current[1] * dt;
  gustPos = (gustPos + 0.4 * P.U * dt) % GUST_PER;

  const key = P.U + '|' + P.F + '|' + P.wind + '|' + P.depth + '|' + P.swell + '|' + P.swellT + '|' + P.swellDir;
  if (key !== specKey){
    const sw = swellOf(P.swell, P.swellT, P.swellDir, P.depth);
    /* initial spectrum: each cascade into its own third of the atlas (the window is shifted by N) */
    for (let k = 0; k < cascades.length; k++){
      const c = cascades[k];
      gpuPass({ prog: progInit, target: simFBH0, viewport: [k * N, 0, N, N],
        uni: { uTile: c.tile, uComp: c.comp, uDepth: P.depth, uU: P.U, uFetch: P.F, uWindAng: P.wind,
               uKmin: c.kmin, uKmax: c.kmax, uSwell: [k === 0 ? sw.a : 0, sw.w, sw.dx, sw.dz], uSeed: GPU.ui(c.seed) } });
    }
    spectrumStats(P.U, P.F, P.wind, P.depth, sw);
    specKey = key;
  }

  /* thresholds: the foam fraction by Monahan, the Jacobian threshold by the Gaussian σ */
  for (const c of cascades) c.sigma = P.chop * c.k2sum;
  /* spread of the smoothed Jacobian: the foam and breaking thresholds are computed from it */
  sigma = P.chop * Math.hypot(...cascades.map(c => c.k2low));
  hs = 4 * Math.sqrt(cascades.reduce((s, c) => s + c.var, 0));
  hsWind = Math.sqrt(Math.max(hs * hs - P.swell * P.swell, 0));   /* wind waves only: they break, the swell does not */
  /* Where a crest breaks and foam is born — from the wind, not from the «Foam» slider: this threshold is
     used by foam, spray (foam.frag), the lip and the white water (water.vert, water.frag). The area fraction
     below the threshold is the one the slider used to give at its default position (0.015): Monahan's norm
     W = 3.84e-6 * U^3.41, visible fraction 0.15 * min(2W, 0.45), area from the dependence measured on
     frames V = 1.35 * c^1.36 (measurements at winds 12-60 m/s; here it is inverted).
     The «Foam» slider is a gain on the displayed density foamAmt, linear in visible foam (foamGain). */
  const WM = 3.84e-6 * Math.pow(P.U, 3.41);
  const coverOf = v => Math.min(0.5, Math.pow(Math.min(v, 0.45) / 1.35, 0.735));
  const coverD = coverOf(0.15 * Math.min(2 * WM, 0.45));
  jFoam = coverD > 1e-4 ? 1 - invNorm(1 - coverD) * sigma : -10;
  foamAmt = foamGain(P.foam / 0.015);

  /* Inverse FFT of the three cascades at once, over a 3N x N atlas, radix 4: 4 passes in X and 4 in Z
     (steps 4, 16, 64, 256) — 8 passes per frame instead of 20. The time shift is folded into the first X
     pass, the assembly of displacement, slopes and Jacobian — into the last Z one, which runs per cascade. */
  /* 1. X, step 4, with the spectrum shifted in time: h0 -> simA[0], simB[0] */
  /* Time and drift as integers (fft_first.frag): ticks of 1/4096 s modulo 2^24; drift D — the same as for
     foam and ripples (the current carries the waves as it does the foam), in tile coordinates of the cascade,
     modulo 1, × 2^24. Computed in double. */
  const Q = 16777216;
  const dq = ([a, b]) => GPU.uv2([a * driftPosX + b * driftPosZ, a * driftPosZ - b * driftPosX].map(x => Math.floor((x / L1 - Math.floor(x / L1)) * Q) % Q));
  gpuPass({ prog: progFFTFirst, target: simFBAB[0], tex: { uH0: simH0 }, mesh: simRows,
    uni: { uTile1: TILES[0], uTile2: TILES[1], uTile3: TILES[2], uDepth: P.depth, uTimeQ: GPU.ui(Math.floor(time * 4096) % Q),
           uDriftQ1: dq(TILES[0]), uDriftQ2: dq(TILES[1]), uDriftQ3: dq(TILES[2]) } });
  /* 2. middle passes: X steps 16, 64, 256; Z steps 4, 16, 64 */
  let src = 0;
  /* X passes — only over the rows with waves (simRows). The Z passes read all rows: the target of the last X pass is cleared first. */
  const fftPass = (horiz, s) => {
    if (horiz && s === N) gpuClear(simFBAB[1 - src], [0, 0, 0, 0]);
    gpuPass({ prog: progFFT, target: simFBAB[1 - src], tex: { uIn0: simA[src], uIn1: simB[src] },
      uni: { uHoriz: GPU.i(horiz), uSub: GPU.i(s) }, mesh: horiz ? simRows : null });
    src = 1 - src;
  };
  for (let s = 16; s <= N; s *= 4) fftPass(1, s);
  for (let s = 4; s < N; s *= 4) fftPass(0, s);
  /* 3. Z, step N, and assembly: N x N window per cascade, writes its displacement and its layers of waveTex and heightTex */
  for (let k = 0; k < cascades.length; k++)
    gpuPass({ prog: progFFTLast, target: simFBOut[k], tex: { uIn0: simA[src], uIn1: simB[src] }, uni: { uChop: P.chop, uCas: GPU.i(k) } });
  for (const c of cascades) gpuMips(c.disp);
  gpuMips(waveTex);
  gpuMips(heightTex);

  /* 4. components of the smoothed Jacobian on the tile of the coarse cascade (after mip: the fine cascade
     with LODJ) */
  gpuPass({ prog: progJac, target: jacFB,
    tex: { uDisp1: cascades[0].disp, uDisp2: cascades[1].disp, uWaves: waveTex },
    uni: { uJT: jFoam, uJacNrm: jacNrmU, uJacDisp: jacDispU } });
  gpuMips(jacTex);
  const jW = Math.max(0.8 * sigma, 1e-3);   /* width of the Jacobian threshold for foam */
  const jB = coverD > 1e-4 ? 1 - invNorm(1 - 0.35 * coverD) * sigma : -10;   /* breaking foam threshold */
  const crestSpd = 0.8 * G / peakOmega(P.U, P.F);   /* speed of the breaking crest, m/s */

  /* 5. foam and spray field: born on crests, decay behind them (the Jacobian comes from jacTex). Foam 0 and
     spray 0 — no pass; the targets are cleared once, and when switched on the foam accumulates from zero. */
  /* In a wind so light that no crest breaks anywhere (jFoam) it stops too, as soon as the last foam and its bubbles have melted: foamStill — by how many times of theirs, FOAM_GONE — e to this power is nothing */
  const bubK = P.foamDecay / (1.5 + 2.5 * (1 - Math.exp(-hsWind / 18)));
  foamStill = jFoam > -5 ? 0 : Math.min(foamStill + dt * Math.min(bubK, P.foamDecay, SPRAY_FADE), 2 * FOAM_GONE);
  if ((P.foam > 0 || P.sprayAmt > 0) && foamStill < FOAM_GONE){
    gpuPass({ prog: progFoam, target: foamFB[1 - foamCur],
      tex: { uJac: jacTex, uPrev: foamTex[foamCur], uPrevS: sprayTex[foamCur] },
      uni: { uL1: L1, uDt: dt, uJT: jFoam, uJW: jW, uJacMip: jacNrmU,
        uDecay: P.foamDecay,   /* «Foam decay» slider, 1/s (0.7 by default: a time constant of ~1.4 s) */
        /* bubbles outlive the foam: 1.5 times on small waves, 2 at Hs 4 m, up to 4 in a heavy storm (deeper clouds
           rise longer) */
        uBubK: bubK,
        /* breaking foam reserve, in «layers»: 2^(2 - 2b) from the «Foam breakup» slider — 4 / 2 / 1 at
           b = 0 / 0.5 / 1 */
        uReserve: Math.pow(2, 2 - 2 * P.foamBreakup),
        /* enhanced breaking foam — the sharpest third of the foam area (from the wind, as the foam itself) */
        uJB: jB, uBreak: P.brk, uWd: [wdx, wdz], uSRate: SPRAY_FADE, uCrest: crestSpd, uFoamN: FOAM_N,
        uDrift: drift,   /* the surface current carries the foam, m/s */
        uSprayOn: P.sprayAmt > 0 ? 1 : 0 } });
    foamCur = 1 - foamCur;
    gpuMips(foamTex[foamCur]);   /* the spray field has no mip levels */
    foamLive = true;
  } else if (foamLive){
    for (const t of foamFB) gpuClear(t, [0, 0, 0, 0]);
    foamLive = false;
  }

  /* 6. sea spray haze plumes: only at a non-zero spray amount; otherwise the field is cleared once */
  if (P.sprayAmt > 0 && foamStill < FOAM_GONE){
    const vd = 0.95 * P.U / L1;                                    /* the spray flies a little slower than the wind, but faster than the crest */
    gpuPass({ prog: progPlume, target: plumeFB[1 - plumeCur], tex: { uPrev: plumeTex[plumeCur], uSprayTex: sprayTex[foamCur] },
      uni: { uDt: dt,
        /* 0.6 — the former default of the «droplets ↔ haze» slider (it no longer exists): haze of the same
           density */
        uInj: P.sprayAmt * 0.6, uTexel: L1 / PLUME_N, uPlumeManual: plumeManualU, uPlumeEnc: plumeEncU,
        uDrift: [Math.cos(P.wind) * vd, Math.sin(P.wind) * vd] } });
    plumeCur = 1 - plumeCur;
    plumeLive = true;
    spraySeek(plumeTex[plumeCur]);   /* js/ocean/sprayseek.js */
  } else if (plumeLive){
    for (const t of plumeFB) gpuClear(t, [0, 0, 0, 0]);
    plumeLive = false;
    spraySeekForget();
  }
}
