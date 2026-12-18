/* Проходы симуляции за кадр: спектр, FFT, сборка, пороги пены и обрушения, накопление пены. */
let hs = 0, sigma = 0, jFoam = -10, jSpray = -10, cover = 0, jBreak = -10, foamVis = 0;
const SPRAY_FADE = 2.5;   /* таяние поля брызг, 1/с */
/* Накопленные интегралы поверхностного течения: D = ∫ 0,03·U·ветер dt (м), W = ∫ ветер dt (с).
   Скорость и угол ветра могут меняться, но история переноса остаётся непрерывной: узор пены и рябь
   идут от D и W, а не от текущего U·t. */
let driftPosX = 0, driftPosZ = 0, windTimeX = 0, windTimeZ = 0;

/* FFT идёт проходами радикса 4: N должно быть степенью четвёрки (и совпадать с const int N в fft.frag,
   fft_last.frag и spectrum.glsl) */
{
  let n = N;
  while (n > 1 && n % 4 === 0) n /= 4;
  if (n !== 1) fail('Размер сетки FFT N = ' + N + ' не степень четвёрки: обратное FFT с радиксом 4 работать не будет.');
}

function simulate(time, dt, P){
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);

  /* Интегралы дрейфа: тот же шаг dt и тот же ветер, что у адвекции пены (ниже) и у отрисовки воды.
     При смене скорости или направления ветра накопленная история не перескакивает. */
  const uDrift = 0.03 * P.U;
  const wdx = Math.cos(P.wind), wdz = Math.sin(P.wind);
  driftPosX += uDrift * wdx * dt;
  driftPosZ += uDrift * wdz * dt;
  windTimeX += wdx * dt;
  windTimeZ += wdz * dt;

  if (specDirty){
    /* начальный спектр: каждый каскад в свою половину атласа (окно сдвинуто на N) */
    gl.bindFramebuffer(gl.FRAMEBUFFER, simFBH0);
    gl.useProgram(progInit);
    for (let k = 0; k < cascades.length; k++){
      const c = cascades[k];
      gl.viewport(k * N, 0, N, N);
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
  const coverW = coverOf(Math.min(WM, 0.45));
  jBreak = 1 - invNorm(1 - 0.5 * coverW) * sigma;
  /* порог брызг тоже от нормы пены для этого ветра, а не от ползунка пены: брызги есть и без пены;
     их количество задаёт свой ползунок «Брызги» (впрыск в шлейфы, plume.frag) */
  jSpray = coverW > 1e-4 ? 1 - invNorm(1 - coverW * 0.25) * sigma : -10;
  jFoam = cover > 1e-4 ? 1 - invNorm(1 - cover) * sigma : -10;

  /* Обратное FFT обоих каскадов сразу, по атласу 2N x N, радикс 4: 4 прохода по X и 4 по Z
     (ступени 4, 16, 64, 256) — 8 проходов на кадр вместо 20. Сдвиг по времени влит в первый проход по X,
     сборка смещения, наклонов и якобиана — в последний по Z. */
  gl.viewport(0, 0, 2 * N, N);
  /* 1. X, ступень 4, со сдвигом спектра по времени: h0 -> simA[0], simB[0] */
  gl.bindFramebuffer(gl.FRAMEBUFFER, simFBAB[0]);
  gl.useProgram(progFFTFirst);
  gl.uniform2f(progFFTFirst.u('uLs'), cascades[0].L, cascades[1].L);
  gl.uniform1f(progFFTFirst.u('uDepth'), P.depth);
  gl.uniform1f(progFFTFirst.u('uTime'), time);
  gl.uniform1f(progFFTFirst.u('uWindAng'), P.wind);
  gl.uniform1f(progFFTFirst.u('uDrift'), uDrift);   /* течение несёт волны так же, как пену (foam.frag) */
  bindTex(progFFTFirst, 'uH0', simH0, 0);
  fullscreen();
  /* 2. средние проходы: X ступени 16, 64, 256; Z ступени 4, 16, 64 */
  let src = 0;
  gl.useProgram(progFFT);
  const fftPass = (horiz, s) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, simFBAB[1 - src]);
    gl.uniform1i(progFFT.u('uHoriz'), horiz);
    gl.uniform1i(progFFT.u('uSub'), s);
    bindTex(progFFT, 'uIn0', simA[src], 0);
    bindTex(progFFT, 'uIn1', simB[src], 1);
    fullscreen();
    src = 1 - src;
  };
  for (let s = 16; s <= N; s *= 4) fftPass(1, s);
  for (let s = 4; s < N; s *= 4) fftPass(0, s);
  /* 3. Z, ступень N, и сборка: окно N x N, читает обе половины атласа, пишет disp и nrm обоих каскадов */
  gl.viewport(0, 0, N, N);
  gl.bindFramebuffer(gl.FRAMEBUFFER, simFBOut);
  gl.useProgram(progFFTLast);
  bindTex(progFFTLast, 'uIn0', simA[src], 0);
  bindTex(progFFTLast, 'uIn1', simB[src], 1);
  gl.uniform1f(progFFTLast.u('uChop'), P.chop);
  fullscreen();
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  for (const c of cascades){
    for (const t of [c.disp, c.nrm]) genMips(t);
  }

  /* 4. составляющие сглаженного якобиана на плитке крупного каскада (после mip: мелкий каскад — с LODJ) */
  gl.viewport(0, 0, N, N);
  gl.bindFramebuffer(gl.FRAMEBUFFER, jacFB);
  gl.useProgram(progJac);
  bindTex(progJac, 'uDisp1', cascades[0].disp, 0);
  bindTex(progJac, 'uNrm1',  cascades[0].nrm,  1);
  bindTex(progJac, 'uDisp2', cascades[1].disp, 2);
  bindTex(progJac, 'uNrm2',  cascades[1].nrm,  3);
  gl.uniform1f(progJac.u('uL1'), L1);
  gl.uniform1f(progJac.u('uL2'), L2);
  gl.uniform1f(progJac.u('uJacNrm'), jacNrmU);
  gl.uniform1f(progJac.u('uJacDisp'), jacDispU);
  fullscreen();
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  genMips(jacTex);

  const jW = Math.max(0.8 * sigma, 1e-3);   /* ширина порога по якобиану для пены */
  const jB = cover > 1e-4 ? 1 - invNorm(1 - 0.35 * cover) * sigma : -10;   /* порог обрушения */
  const crestSpd = 0.8 * G / peakOmega(P.U, P.F);   /* скорость обрушающегося гребня, м/с */

  /* 5. пена и поле брызг: рождаются на гребнях, тают позади них (якобиан — из jacTex) */
  gl.viewport(0, 0, FOAM_N, FOAM_N);
  gl.bindFramebuffer(gl.FRAMEBUFFER, foamFB[1 - foamCur]);
  gl.useProgram(progFoam);
  bindTex(progFoam, 'uJac',   jacTex, 0);
  bindTex(progFoam, 'uPrev',  foamTex[foamCur], 4);
  bindTex(progFoam, 'uPrevS', sprayTex[foamCur], 5);
  gl.uniform1f(progFoam.u('uL1'), L1);
  gl.uniform1f(progFoam.u('uDt'), dt);
  gl.uniform1f(progFoam.u('uJT'), jFoam);
  gl.uniform1f(progFoam.u('uJW'), jW);
  gl.uniform1f(progFoam.u('uDecay'), P.foamDecay);   /* ползунок «Таяние пены», 1/с (0,7 по умолчанию: постоянная ~1,4 с) */
  /* запас пены обрушения, «слоёв»: 2^(2 - 2b) от ползунка «Распад пены» — 4 / 2 / 1 при b = 0 / 0,5 / 1 */
  gl.uniform1f(progFoam.u('uReserve'), Math.pow(2, 2 - 2 * P.foamBreakup));
  /* усиленная пена обрушения — самая острая треть пенной площади: её доля следует за ползунком пены */
  gl.uniform1f(progFoam.u('uJB'), jB);
  gl.uniform1f(progFoam.u('uBreak'), P.brk);
  gl.uniform2f(progFoam.u('uWd'), wdx, wdz);
  gl.uniform1f(progFoam.u('uJS'), jSpray);
  gl.uniform1f(progFoam.u('uSRate'), SPRAY_FADE);
  gl.uniform1f(progFoam.u('uCrest'), crestSpd);
  gl.uniform1f(progFoam.u('uFoamN'), FOAM_N);
  gl.uniform1f(progFoam.u('uDrift'), uDrift);   /* дрейф пены по ветру, м/с */
  fullscreen();
  foamCur = 1 - foamCur;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  genMips(foamTex[foamCur]);   /* у поля брызг mip-уровней нет */

  /* 6. шлейфы водяной пыли: только при ненулевом количестве брызг; иначе поле очищается один раз */
  if (P.sprayAmt > 0){
    gl.viewport(0, 0, PLUME_N, PLUME_N);
    gl.bindFramebuffer(gl.FRAMEBUFFER, plumeFB[1 - plumeCur]);
    gl.useProgram(progPlume);
    bindTex(progPlume, 'uPrev', plumeTex[plumeCur], 0);
    bindTex(progPlume, 'uSprayTex', sprayTex[foamCur], 1);
    gl.uniform1f(progPlume.u('uDt'), dt);
    /* 0,6 — прежнее значение по умолчанию ползунка «Капли ↔ туман» (его больше нет): туман той же густоты */
    gl.uniform1f(progPlume.u('uInj'), P.sprayAmt * 0.6);
    gl.uniform1f(progPlume.u('uTexel'), L1 / PLUME_N);
    gl.uniform1f(progPlume.u('uPlumeManual'), plumeManualU);
    gl.uniform1f(progPlume.u('uPlumeEnc'), plumeEncU);
    const vd = 0.95 * P.U / L1;                                    /* брызги летят чуть медленнее ветра, но быстрее гребня */
    gl.uniform2f(progPlume.u('uDrift'), Math.cos(P.wind) * vd, Math.sin(P.wind) * vd);
    fullscreen();
    plumeCur = 1 - plumeCur;
    plumeLive = true;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  } else if (plumeLive){
    gl.clearColor(0, 0, 0, 0);
    for (const fb of plumeFB){ gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.clear(gl.COLOR_BUFFER_BIT); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    plumeLive = false;
  }
}
