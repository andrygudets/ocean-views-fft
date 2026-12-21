/* Simulation passes per frame: spectrum, FFT, assembly, foam and breaking thresholds, foam accumulation. */
let hs = 0, sigma = 0, jFoam = -10, foamAmt = 0;
const SPRAY_FADE = 2.5;   /* decay of the spray field, 1/s */
/* Accumulated integrals of the surface current: D = ∫ 0.03·U·wind dt (m), W = ∫ wind dt (s).
   Wind speed and direction may change, but the drift history stays continuous: the foam pattern and
   the ripples come from D and W, not from the current U·t. */
let driftPosX = 0, driftPosZ = 0, windTimeX = 0, windTimeZ = 0;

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
   direction, depth — the floor and the sea change the depth). */
let specKey = '';

/* Simulation step. P — parameters (wind U, m/s; fetch F, m; direction wind, rad; steepness chop;
   depth; foam foam, foamDecay, foamBreakup; spray sprayAmt; breaking brk), time — time, s, dt — step, s. */
function simulate(time, dt, P){
  /* Drift integrals: the same step dt and the same wind as the foam advection (below) and the water drawing.
     When the wind speed or direction changes, the accumulated history does not jump. */
  const uDrift = 0.03 * P.U;
  const wdx = Math.cos(P.wind), wdz = Math.sin(P.wind);
  driftPosX += uDrift * wdx * dt;
  driftPosZ += uDrift * wdz * dt;
  windTimeX += wdx * dt;
  windTimeZ += wdz * dt;

  const key = P.U + '|' + P.F + '|' + P.wind + '|' + P.depth;
  if (key !== specKey){
    /* initial spectrum: each cascade into its own half of the atlas (the window is shifted by N) */
    for (let k = 0; k < cascades.length; k++){
      const c = cascades[k];
      gpuPass({ prog: progInit, target: simFBH0, viewport: [k * N, 0, N, N],
        uni: { uL: c.L, uDepth: P.depth, uU: P.U, uFetch: P.F, uWindAng: P.wind,
               uKmin: c.kmin, uKmax: c.kmax, uSeed: GPU.ui(c.seed) } });
    }
    spectrumStats(P.U, P.F, P.wind, P.depth);
    specKey = key;
  }

  /* thresholds: the foam fraction by Monahan, the Jacobian threshold by the Gaussian σ */
  for (const c of cascades) c.sigma = P.chop * c.k2sum;
  /* spread of the smoothed Jacobian: the foam and breaking thresholds are computed from it */
  sigma = P.chop * Math.hypot(cascades[0].k2low, cascades[1].k2low);
  hs = 4 * Math.sqrt(cascades[0].var + cascades[1].var);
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

  /* Inverse FFT of both cascades at once, over a 2N x N atlas, radix 4: 4 passes in X and 4 in Z
     (steps 4, 16, 64, 256) — 8 passes per frame instead of 20. The time shift is folded into the first X
     pass, the assembly of displacement, slopes and Jacobian — into the last Z one. */
  /* 1. X, step 4, with the spectrum shifted in time: h0 -> simA[0], simB[0] */
  /* Time and drift as integers (fft_first.frag): ticks of 1/4096 s modulo 2^24; drift D — the same as for
     foam and ripples (the current carries the waves as it does the foam), modulo the cascade tile, in
     fractions of the tile × 2^24. Computed in double. */
  const Q = 16777216;
  const dq = L => [driftPosX, driftPosZ].map(x => Math.floor((((x % L) + L) % L) / L * Q) % Q);
  gpuPass({ prog: progFFTFirst, target: simFBAB[0], tex: { uH0: simH0 },
    uni: { uLs: [cascades[0].L, cascades[1].L], uDepth: P.depth, uTimeQ: GPU.ui(Math.floor(time * 4096) % Q),
           uDriftQ1: GPU.uv2(dq(cascades[0].L)), uDriftQ2: GPU.uv2(dq(cascades[1].L)) } });
  /* 2. middle passes: X steps 16, 64, 256; Z steps 4, 16, 64 */
  let src = 0;
  const fftPass = (horiz, s) => {
    gpuPass({ prog: progFFT, target: simFBAB[1 - src], tex: { uIn0: simA[src], uIn1: simB[src] },
      uni: { uHoriz: GPU.i(horiz), uSub: GPU.i(s) } });
    src = 1 - src;
  };
  for (let s = 16; s <= N; s *= 4) fftPass(1, s);
  for (let s = 4; s < N; s *= 4) fftPass(0, s);
  /* 3. Z, step N, and assembly: N x N window, reads both halves of the atlas, writes disp and nrm of both
     cascades */
  gpuPass({ prog: progFFTLast, target: simFBOut, tex: { uIn0: simA[src], uIn1: simB[src] }, uni: { uChop: P.chop } });
  for (const c of cascades){
    for (const t of [c.disp, c.nrm]) gpuMips(t);
  }

  /* 4. components of the smoothed Jacobian on the tile of the coarse cascade (after mip: the fine cascade
     with LODJ) */
  gpuPass({ prog: progJac, target: jacFB,
    tex: { uDisp1: cascades[0].disp, uNrm1: cascades[0].nrm, uDisp2: cascades[1].disp, uNrm2: cascades[1].nrm },
    uni: { uL1: L1, uL2: L2, uJacNrm: jacNrmU, uJacDisp: jacDispU } });
  gpuMips(jacTex);
  /* breaking mask after the Jacobian: the same threshold jFoam as foam birth (above); with «Crest breaking» 0 the
     field is not read */
  if (P.brk > 0){
    gpuPass({ prog: progBreakMask, target: breakFB, tex: { uJac: jacTex }, uni: { uJT: jFoam } });
    gpuMips(breakTex);
  }

  const jW = Math.max(0.8 * sigma, 1e-3);   /* width of the Jacobian threshold for foam */
  const jB = coverD > 1e-4 ? 1 - invNorm(1 - 0.35 * coverD) * sigma : -10;   /* breaking foam threshold */
  const crestSpd = 0.8 * G / peakOmega(P.U, P.F);   /* speed of the breaking crest, m/s */

  /* 5. foam and spray field: born on crests, decay behind them (the Jacobian comes from jacTex). Foam 0 and
     spray 0 — no pass; the targets are cleared once, and when switched on the foam accumulates from zero. */
  if (P.foam > 0 || P.sprayAmt > 0){
    gpuPass({ prog: progFoam, target: foamFB[1 - foamCur],
      tex: { uJac: jacTex, uPrev: foamTex[foamCur], uPrevS: sprayTex[foamCur] },
      uni: { uL1: L1, uDt: dt, uJT: jFoam, uJW: jW,
        uDecay: P.foamDecay,   /* «Foam decay» slider, 1/s (0.7 by default: a time constant of ~1.4 s) */
        /* breaking foam reserve, in «layers»: 2^(2 - 2b) from the «Foam breakup» slider — 4 / 2 / 1 at
           b = 0 / 0.5 / 1 */
        uReserve: Math.pow(2, 2 - 2 * P.foamBreakup),
        /* enhanced breaking foam — the sharpest third of the foam area (from the wind, as the foam itself) */
        uJB: jB, uBreak: P.brk, uWd: [wdx, wdz], uSRate: SPRAY_FADE, uCrest: crestSpd, uFoamN: FOAM_N,
        uDrift: uDrift,   /* foam drift along the wind, m/s */
        uSprayOn: P.sprayAmt > 0 ? 1 : 0 } });
    foamCur = 1 - foamCur;
    gpuMips(foamTex[foamCur]);   /* the spray field has no mip levels */
    foamLive = true;
  } else if (foamLive){
    for (const t of foamFB) gpuClear(t, [0, 0, 0, 0]);
    foamLive = false;
  }

  /* 6. sea spray haze plumes: only at a non-zero spray amount; otherwise the field is cleared once */
  if (P.sprayAmt > 0){
    const vd = 0.95 * P.U / L1;                                    /* the spray flies a little slower than the wind, but faster than the crest */
    gpuPass({ prog: progPlume, target: plumeFB[1 - plumeCur], tex: { uPrev: plumeTex[plumeCur], uSprayTex: sprayTex[foamCur] },
      uni: { uDt: dt,
        /* 0.6 — the former default of the «droplets ↔ haze» slider (it no longer exists): haze of the same
           density */
        uInj: P.sprayAmt * 0.6, uTexel: L1 / PLUME_N, uPlumeManual: plumeManualU, uPlumeEnc: plumeEncU,
        uDrift: [Math.cos(P.wind) * vd, Math.sin(P.wind) * vd] } });
    plumeCur = 1 - plumeCur;
    plumeLive = true;
  } else if (plumeLive){
    for (const t of plumeFB) gpuClear(t, [0, 0, 0, 0]);
    plumeLive = false;
  }
}
