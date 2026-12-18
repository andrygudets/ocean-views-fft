/* Проходы симуляции за кадр: спектр, FFT, сборка, пороги пены и обрушения, накопление пены. */
let hs = 0, sigma = 0, jFoam = -10, foamAmt = 0;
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

/* Ползунок «Пена» -> усиление показанной плотности, линейно по видимой пене. r = значение / 0,015:
   0 — пены нет, 1 — по умолчанию, 2 — вдвое больше видимой пены. Видимая доля V измерена на кадрах:
   вид сверху с ~200 м, 200 кадров, среднее покрытие пеной (foam в water.frag) при ветре 12, 20, 30 и 45 м/с.
   Отношение V(k) / V(1) от ветра почти не зависит (разброс ~10 %), FOAM_R — его среднее при усилении FOAM_K;
   таблица обращается кусочно-линейно. */
const FOAM_R = [0, 0.01, 0.145, 0.305, 0.521, 0.747, 1, 1.504, 1.966, 2.41];
const FOAM_K = [0, 0.25, 0.5, 0.625, 0.75, 0.875, 1, 1.25, 1.5, 1.75];
function foamGain(r){
  if (r <= 0) return 0;
  for (let i = 1; i < FOAM_R.length; i++)
    if (r <= FOAM_R[i]) return FOAM_K[i - 1] + (FOAM_K[i] - FOAM_K[i - 1]) * (r - FOAM_R[i - 1]) / (FOAM_R[i] - FOAM_R[i - 1]);
  return FOAM_K[FOAM_K.length - 1];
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
  /* разброс сглаженного якобиана: по нему считаются пороги пены и обрушения */
  sigma = P.chop * Math.hypot(cascades[0].k2low, cascades[1].k2low);
  hs = 4 * Math.sqrt(cascades[0].var + cascades[1].var);
  /* Где гребень обрушается и рождается пена — по ветру, а не по ползунку «Пена»: этот порог берут пена,
     брызги (foam.frag), козырёк и белая вода (water.vert, water.frag). Доля площади под порогом — та,
     что прежде давал ползунок в положении по умолчанию (0,015): норма Монахана W = 3,84e-6 * U^3,41,
     видимая доля 0,15 * min(2W, 0,45), площадь по измеренной на кадрах зависимости V = 1,35 * c^1,36
     (замеры при ветре 12-60 м/с; здесь она обращена).
     Ползунок «Пена» — усиление показанной плотности foamAmt, линейное по видимой пене (foamGain). */
  const WM = 3.84e-6 * Math.pow(P.U, 3.41);
  const coverOf = v => Math.min(0.5, Math.pow(Math.min(v, 0.45) / 1.35, 0.735));
  const coverD = coverOf(0.15 * Math.min(2 * WM, 0.45));
  jFoam = coverD > 1e-4 ? 1 - invNorm(1 - coverD) * sigma : -10;
  foamAmt = foamGain(P.foam / 0.015);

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
  const jB = coverD > 1e-4 ? 1 - invNorm(1 - 0.35 * coverD) * sigma : -10;   /* порог пены обрушения */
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
  /* усиленная пена обрушения — самая острая треть пенной площади (по ветру, как и сама пена) */
  gl.uniform1f(progFoam.u('uJB'), jB);
  gl.uniform1f(progFoam.u('uBreak'), P.brk);
  gl.uniform2f(progFoam.u('uWd'), wdx, wdz);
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
