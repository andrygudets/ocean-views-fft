/* Проходы симуляции за кадр: спектр, FFT, сборка, пороги пены и обрушения, накопление пены. */
let hs = 0, sigma = 0, jFoam = -10, jSpray = -10, cover = 0, jBreak = -10, foamVis = 0;
const FOAM_DECAY = 0.45;   /* таяние пены, 1/с */
const SPRAY_FADE = 2.5;   /* таяние поля брызг, 1/с */

function simulate(time, dt, P){
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  gl.viewport(0, 0, N, N);

  if (specDirty){
    for (const c of cascades){
      gl.bindFramebuffer(gl.FRAMEBUFFER, c.fbH0);
      gl.useProgram(progInit);
      gl.uniform1f(progInit.u('uL'), c.L);
      gl.uniform1f(progInit.u('uDepth'), P.depth);
      gl.uniform1f(progInit.u('uU'), P.U);
      gl.uniform1f(progInit.u('uFetch'), P.F);
      gl.uniform1f(progInit.u('uWindAng'), P.wind);
      gl.uniform1f(progInit.u('uKmin'), c.kmin);
      gl.uniform1f(progInit.u('uKmax'), c.kmax);
      gl.uniform1ui(progInit.u('uSeed'), c.seed);
      fullscreen();
    }
    spectrumStats(P.U, P.F, P.wind, P.depth);
    specDirty = false;
  }

  /* пороги: доля пены по Монахану, порог якобиана по гауссовой σ */
  for (const c of cascades) c.sigma = P.chop * c.k2sum;
  /* разброс сглаженного якобиана: по нему считаются пороги пены, обрушения и брызг */
  sigma = P.chop * Math.hypot(cascades[0].k2low, cascades[1].k2low);
  hs = 4 * Math.sqrt(cascades[0].var + cascades[1].var);
  /* Ползунок -> доля видимой пены, линейно: от 0 до максимума для этого ветра.
     Максимум = удвоенная норма Монахана W = 3,84e-6 * U^3,41 (середина ползунка = норма), не больше 45 %.
     Видимая пена V и доля площади c, где якобиан ниже порога, связаны измеренной на кадрах
     зависимостью V = 1,35 * c^1,36 (замеры при ветре 12-60 м/с); здесь она обращена. */
  const WM = 3.84e-6 * Math.pow(P.U, 3.41);
  const coverOf = v => Math.min(0.5, Math.pow(Math.min(v, 0.45) / 1.35, 0.735));
  foamVis = Math.min(2 * WM, 0.45) * P.foam / 0.1;
  cover = P.foam > 0 ? coverOf(foamVis) : 0;
  /* порог обрушения не зависит от ползунка пены: обрушается половина нормы */
  jBreak = 1 - invNorm(1 - 0.5 * coverOf(Math.min(WM, 0.45))) * sigma;
  if (cover > 1e-4){
    const zF = invNorm(1 - cover), zS = invNorm(1 - cover * 0.25);
    jFoam = 1 - zF * sigma;
    jSpray = 1 - zS * sigma;
  } else {
    jFoam = jSpray = -10;
  }

  for (const c of cascades){
    /* 1. спектр в момент time */
    gl.bindFramebuffer(gl.FRAMEBUFFER, c.fbAB[0]);
    gl.useProgram(progTime);
    gl.uniform1f(progTime.u('uL'), c.L);
    gl.uniform1f(progTime.u('uDepth'), P.depth);
    gl.uniform1f(progTime.u('uTime'), time);
    bindTex(progTime, 'uH0', c.h0, 0);
    fullscreen();

    /* 2. обратное FFT: 8 проходов по X, 8 по Z */
    let src = 0;
    gl.useProgram(progFFT);
    for (const horiz of [1, 0]){
      for (let s = 2; s <= N; s *= 2){
        gl.bindFramebuffer(gl.FRAMEBUFFER, c.fbAB[1 - src]);
        gl.uniform1i(progFFT.u('uHoriz'), horiz);
        gl.uniform1i(progFFT.u('uSub'), s);
        bindTex(progFFT, 'uIn0', c.A[src], 0);
        bindTex(progFFT, 'uIn1', c.B[src], 1);
        fullscreen();
        src = 1 - src;
      }
    }

    /* 3. сборка смещения, наклонов и якобиана */
    gl.bindFramebuffer(gl.FRAMEBUFFER, c.fbOut);
    gl.useProgram(progComb);
    bindTex(progComb, 'uA', c.A[src], 0);
    bindTex(progComb, 'uB', c.B[src], 1);
    gl.uniform1f(progComb.u('uChop'), P.chop);
    fullscreen();
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  for (const c of cascades){
    for (const t of [c.disp, c.nrm]){
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
  }

  /* 4. пена и поле брызг: рождаются на гребнях, тают позади них (после mip, проход читает сглаженный уровень) */
  gl.viewport(0, 0, FOAM_N, FOAM_N);
  gl.bindFramebuffer(gl.FRAMEBUFFER, foamFB[1 - foamCur]);
  gl.useProgram(progFoam);
  bindTex(progFoam, 'uDisp1', cascades[0].disp, 0);
  bindTex(progFoam, 'uNrm1',  cascades[0].nrm,  1);
  bindTex(progFoam, 'uDisp2', cascades[1].disp, 2);
  bindTex(progFoam, 'uNrm2',  cascades[1].nrm,  3);
  bindTex(progFoam, 'uPrev',  foamTex[foamCur], 4);
  bindTex(progFoam, 'uPrevS', sprayTex[foamCur], 5);
  gl.uniform1f(progFoam.u('uL1'), L1);
  gl.uniform1f(progFoam.u('uL2'), L2);
  gl.uniform1f(progFoam.u('uDt'), dt);
  gl.uniform1f(progFoam.u('uJT'), jFoam);
  gl.uniform1f(progFoam.u('uJW'), Math.max(0.8 * sigma, 1e-3));
  gl.uniform1f(progFoam.u('uDecay'), FOAM_DECAY);
  /* усиленная пена обрушения — самая острая треть пенной площади: её доля следует за ползунком пены */
  gl.uniform1f(progFoam.u('uJB'), cover > 1e-4 ? 1 - invNorm(1 - 0.35 * cover) * sigma : -10);
  gl.uniform1f(progFoam.u('uBreak'), P.brk);
  gl.uniform2f(progFoam.u('uWd'), Math.cos(P.wind), Math.sin(P.wind));
  gl.uniform1f(progFoam.u('uJS'), jSpray);
  gl.uniform1f(progFoam.u('uSRate'), SPRAY_FADE);
  gl.uniform1f(progFoam.u('uCrest'), 0.8 * G / peakOmega(P.U, P.F));   /* скорость обрушающегося гребня, м/с */
  fullscreen();
  foamCur = 1 - foamCur;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  for (const t of [foamTex[foamCur], sprayTex[foamCur]]){
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
}
