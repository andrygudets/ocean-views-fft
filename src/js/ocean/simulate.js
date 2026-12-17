/* Проходы симуляции за кадр: спектр, FFT, сборка, пороги пены и обрушения, накопление пены. */
let hs = 0, sigma = 0, jFoam = -10, jSpray = -10, cover = 0, jBreak = -10, foamVis = 0;
const FOAM_DECAY = 0.45;   /* таяние пены, 1/с */
const SPRAY_FADE = 2.5;   /* таяние поля брызг, 1/с */

/* FFT идёт проходами радикса 4: N должно быть степенью четвёрки (и совпадать с const N в spectrum.wgsl,
   откуда его берут fft_first.wgsl, fft.wgsl и fft_last.wgsl) */
{
  let n = N;
  while (n > 1 && n % 4 === 0) n /= 4;
  if (n !== 1) fail('Размер сетки FFT N = ' + N + ' не степень четвёрки: обратное FFT с радиксом 4 работать не будет.');
}

function simulate(enc, time, dt, P){
  if (specDirty){
    /* начальный спектр: каждый каскад в свою половину атласа (окно сдвинуто на N) */
    for (let k = 0; k < cascades.length; k++){
      const c = cascades[k];
      const ab = new ArrayBuffer(48);
      const f = new Float32Array(ab), u = new Uint32Array(ab);
      f[0] = c.L; f[1] = P.depth; f[2] = P.U; f[3] = P.F;
      f[4] = P.wind; f[5] = c.kmin; f[6] = c.kmax; f[7] = 0;
      u[8] = c.seed;
      device.queue.writeBuffer(initBuf[k], 0, new Uint8Array(ab));
    }
    spectrumStats(P.U, P.F, P.wind, P.depth);
    specDirty = false;
    const pass = beginPass(enc, [simH0.level[0]]);
    pass.setPipeline(progInit);
    for (let k = 0; k < cascades.length; k++){
      pass.setBindGroup(0, initBG[k]);
      pass.setViewport(k * N, 0, N, N, 0, 1);
      pass.setScissorRect(k * N, 0, N, N);
      pass.draw(4);
    }
    pass.end();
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
     их количество задаёт свой ползунок «Брызги» (впрыск в шлейфы, plume.wgsl) */
  jSpray = coverW > 1e-4 ? 1 - invNorm(1 - coverW * 0.25) * sigma : -10;
  jFoam = cover > 1e-4 ? 1 - invNorm(1 - cover) * sigma : -10;

  /* Обратное FFT обоих каскадов сразу, по атласу 2N x N, радикс 4: 4 прохода по X и 4 по Z
     (ступени 4, 16, 64, 256) — 8 проходов на кадр вместо 20. Сдвиг по времени влит в первый проход по X,
     сборка смещения, наклонов и якобиана — в последний по Z. */
  device.queue.writeBuffer(fftFirstBuf, 0, new Float32Array([cascades[0].L, cascades[1].L, P.depth, time]));
  {
    const pass = beginPass(enc, [simA[0].level[0], simB[0].level[0]]);
    pass.setPipeline(progFFTFirst);
    pass.setBindGroup(0, fftFirstBG);
    pass.draw(4);
    pass.end();
  }
  for (const p of fftPasses){
    const pass = beginPass(enc, [simA[p.dst].level[0], simB[p.dst].level[0]]);
    pass.setPipeline(progFFT);
    pass.setBindGroup(0, p.bg);
    pass.draw(4);
    pass.end();
  }
  /* Z, ступень N, и сборка: окно N x N, читает обе половины атласа, пишет disp и nrm обоих каскадов */
  device.queue.writeBuffer(fftLastBuf, 0, new Float32Array([P.chop, 0, 0, 0]));
  {
    const pass = beginPass(enc, [cascades[0].disp.level[0], cascades[0].nrm.level[0],
                                  cascades[1].disp.level[0], cascades[1].nrm.level[0]]);
    pass.setPipeline(progFFTLast);
    pass.setBindGroup(0, fftLastBG);
    pass.draw(4);
    pass.end();
  }
  genCascadeMips(enc);

  /* составляющие сглаженного якобиана на плитке крупного каскада (после mip: мелкий каскад — с LODJ) */
  device.queue.writeBuffer(jacBuf, 0, new Float32Array([L1, L2, 0, 0]));
  {
    const pass = beginPass(enc, [jacTex.level[0]]);
    pass.setPipeline(progJac);
    pass.setBindGroup(0, jacBG);
    pass.draw(4);
    pass.end();
  }

  /* пена и поле брызг: рождаются на гребнях, тают позади них (якобиан — из jacTex) */
  const wdX = Math.cos(P.wind), wdY = Math.sin(P.wind);
  const uJB = cover > 1e-4 ? 1 - invNorm(1 - 0.35 * cover) * sigma : -10;
  const foamP = new Float32Array([
    L1, dt, jFoam, Math.max(0.8 * sigma, 1e-3),
    FOAM_DECAY, uJB, P.brk, jSpray,
    SPRAY_FADE, wdX, wdY, 0.8 * G / peakOmega(P.U, P.F),
    FOAM_N, 0, 0, 0
  ]);
  device.queue.writeBuffer(foamBuf, 0, foamP);
  const fcur = foamCur, fdst = 1 - fcur;
  {
    const pass = beginPass(enc, [foamTex[fdst].level[0], sprayTex[fdst].level[0]]);
    pass.setPipeline(progFoam);
    pass.setBindGroup(0, foamBG[fcur]);
    pass.draw(4);
    pass.end();
  }
  foamCur = fdst;
  /* у поля брызг mip-уровней нет; у пены они идут вместе с якобианом */
  genMiscMips(enc, foamCur);

  /* шлейфы водяной пыли: только при включённых брызгах и ненулевом количестве; иначе поле очищается один раз */
  if (P.sprayOn && P.sprayAmt > 0){
    /* 0,6 — прежнее значение по умолчанию ползунка «Капли ↔ туман» (его больше нет): туман той же густоты */
    const vd = 0.6 * P.U / L1;                                     /* снос ~0,6 скорости ветра */
    device.queue.writeBuffer(plumeBuf, 0, new Float32Array([
      dt, P.sprayAmt * 0.6, L1 / PLUME_N, wdX * vd,
      wdY * vd, 0, 0, 0
    ]));
    const pcur = plumeCur, pdst = 1 - pcur;
    const pass = beginPass(enc, [plumeTex[pdst].level[0]]);
    pass.setPipeline(progPlume);
    pass.setBindGroup(0, plumeBG[pcur][foamCur]);
    pass.draw(4);
    pass.end();
    plumeCur = pdst;
    plumeLive = true;
  } else if (plumeLive){
    for (const t of plumeTex){
      const pass = beginPass(enc, [t.level[0]], { loadOp: 'clear', clearValue: { r: 0, g: 0, b: 0, a: 0 } });
      pass.end();
    }
    plumeLive = false;
  }
}
