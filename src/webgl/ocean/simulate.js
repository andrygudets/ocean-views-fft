/* Simulation passes per frame: spectrum, FFT, assembly, foam accumulation. The numbers for them come from common/ocean/simulate.js. */
/* Nothing is left of the sea so far: neither the foam with the bubbles, the spray and its plumes, nor the paths */
function simRestart(){
  seaAnew();
  for (const t of [...foamFB, ...plumeFB]) gpuClear(t, [0, 0, 0, 0]);
  foamTex.forEach(gpuMips);
  foamLive = plumeLive = false;
  spraySeekForget();
}

/* The FFT runs in radix-4 passes: N must be a power of four (and match const int N in fft.frag,
   fft_last.frag and spectrum.glsl) */
{
  let n = N;
  while (n > 1 && n % 4 === 0) n /= 4;
  if (n !== 1) fail(L('FFT grid size N = ' + N + ' is not a power of 4: the radix-4 inverse FFT will not work.',
                  'Размер сетки FFT N = ' + N + ' не степень четвёрки: обратное FFT с радиксом 4 работать не будет.'));
}

/* Simulation step: time, dt — step, s, P — parameters (seaStep) */
function simulate(time, dt, P){
  const step = seaStep(dt, P), { spectrum, swell: sw, wd, drift, bubK } = step;
  if (spectrum){
    /* initial spectrum: each cascade into its own third of the atlas (the window is shifted by N) */
    for (let k = 0; k < cascades.length; k++){
      const c = cascades[k];
      gpuPass({ prog: progInit, target: simFBH0, viewport: [k * N, 0, N, N],
        uni: { uTile: c.tile, uComp: c.comp, uDepth: P.depth, uU: P.U, uFetch: P.F, uWindAng: P.wind,
               uKmin: c.kmin, uKmax: c.kmax, uSwell: [k === 0 ? sw.a : 0, sw.w, sw.dx, sw.dz], uSeed: GPU.ui(c.seed) } });
    }
  }

  /* Inverse FFT of the three cascades at once, over a 3N x N atlas, radix 4: 4 passes in X and 4 in Z
     (steps 4, 16, 64, 256) — 8 passes per frame instead of 20. The time shift is folded into the first X
     pass, the assembly of displacement, slopes and Jacobian — into the last Z one, which runs per cascade. */
  /* 1. X, step 4, with the spectrum shifted in time: h0 -> simA[0], simB[0] */
  gpuPass({ prog: progFFTFirst, target: simFBAB[0], tex: { uH0: simH0 }, mesh: simRows,
    uni: { uTile1: TILES[0], uTile2: TILES[1], uTile3: TILES[2], uDepth: P.depth, uTimeQ: GPU.ui(ticksOf(time)),
           uDriftQ1: GPU.uv2(driftTicks(TILES[0])), uDriftQ2: GPU.uv2(driftTicks(TILES[1])), uDriftQ3: GPU.uv2(driftTicks(TILES[2])) } });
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

  /* 5. foam and spray field: born on crests, decay behind them (the Jacobian comes from jacTex). Foam 0 and
     spray 0 — no pass; the targets are cleared once, and when switched on the foam accumulates from zero. */
  if (step.foams){
    gpuPass({ prog: progFoam, target: foamFB[1 - foamCur],
      tex: { uJac: jacTex, uPrev: foamTex[foamCur], uPrevS: sprayTex[foamCur] },
      uni: { uL1: L1, uDt: dt, uJT: jFoam, uJW: step.jW, uJacMip: jacNrmU,
        uDecay: P.foamDecay,   /* «Foam decay» slider, 1/s (0.7 by default: a time constant of ~1.4 s) */
        uBubK: bubK,
        uReserve: step.reserve,   /* breaking foam reserve, in «layers» */
        /* enhanced breaking foam — the sharpest third of the foam area (from the wind, as the foam itself) */
        uJB: step.jB, uBreak: P.brk, uWd: wd, uSRate: SPRAY_FADE, uCrest: step.crest, uFoamN: FOAM_N,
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
  if (P.sprayAmt > 0 && step.foams){
    gpuPass({ prog: progPlume, target: plumeFB[1 - plumeCur], tex: { uPrev: plumeTex[plumeCur], uSprayTex: sprayTex[foamCur] },
      uni: { uDt: dt,
        /* 0.6 — the former default of the «droplets ↔ haze» slider (it no longer exists): haze of the same
           density */
        uInj: P.sprayAmt * 0.6, uTexel: L1 / PLUME_N, uPlumeManual: plumeManualU, uPlumeEnc: plumeEncU,
        uDrift: step.plumeWind } });
    plumeCur = 1 - plumeCur;
    plumeLive = true;
    spraySeek(plumeTex[plumeCur]);   /* webgl/ocean/sprayseek.js */
  } else if (plumeLive){
    for (const t of plumeFB) gpuClear(t, [0, 0, 0, 0]);
    plumeLive = false;
    spraySeekForget();
  }
}
