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
  if (n !== 1) fail(L('FFT grid size N = ' + N + ' is not a power of 4: the radix-4 inverse FFT will not work.',
                  'Размер сетки FFT N = ' + N + ' не степень четвёрки: обратное FFT с радиксом 4 работать не будет.'));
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

/* Параметры спектра, с которыми он посчитан: при их смене спектр пересчитывается (ветер, разгон,
   направление, глубина — дно и море меняют глубину). */
let specKey = '';

/* Шаг симуляции. P — параметры (ветер U, м/с; разгон F, м; направление wind, рад; крутизна chop; глубина depth;
   пена foam, foamDecay, foamBreakup; брызги sprayAmt; обрушение brk), time — время, с, dt — шаг, с. */
function simulate(time, dt, P){
  /* Интегралы дрейфа: тот же шаг dt и тот же ветер, что у адвекции пены (ниже) и у отрисовки воды.
     При смене скорости или направления ветра накопленная история не перескакивает. */
  const uDrift = 0.03 * P.U;
  const wdx = Math.cos(P.wind), wdz = Math.sin(P.wind);
  driftPosX += uDrift * wdx * dt;
  driftPosZ += uDrift * wdz * dt;
  windTimeX += wdx * dt;
  windTimeZ += wdz * dt;

  const key = P.U + '|' + P.F + '|' + P.wind + '|' + P.depth;
  if (key !== specKey){
    /* начальный спектр: каждый каскад в свою половину атласа (окно сдвинуто на N) */
    for (let k = 0; k < cascades.length; k++){
      const c = cascades[k];
      gpuPass({ prog: progInit, target: simFBH0, viewport: [k * N, 0, N, N],
        uni: { uL: c.L, uDepth: P.depth, uU: P.U, uFetch: P.F, uWindAng: P.wind,
               uKmin: c.kmin, uKmax: c.kmax, uSeed: GPU.ui(c.seed) } });
    }
    spectrumStats(P.U, P.F, P.wind, P.depth);
    specKey = key;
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
  /* 1. X, ступень 4, со сдвигом спектра по времени: h0 -> simA[0], simB[0] */
  /* Время и снос — целыми (fft_first.frag): тики 1/4096 с по модулю 2^24; снос D — тот же, что у пены и ряби
     (течение несёт волны так же, как пену), по модулю плитки каскада, в долях плитки × 2^24. Считается в double. */
  const Q = 16777216;
  const dq = L => [driftPosX, driftPosZ].map(x => Math.floor((((x % L) + L) % L) / L * Q) % Q);
  gpuPass({ prog: progFFTFirst, target: simFBAB[0], tex: { uH0: simH0 },
    uni: { uLs: [cascades[0].L, cascades[1].L], uDepth: P.depth, uTimeQ: GPU.ui(Math.floor(time * 4096) % Q),
           uDriftQ1: GPU.uv2(dq(cascades[0].L)), uDriftQ2: GPU.uv2(dq(cascades[1].L)) } });
  /* 2. средние проходы: X ступени 16, 64, 256; Z ступени 4, 16, 64 */
  let src = 0;
  const fftPass = (horiz, s) => {
    gpuPass({ prog: progFFT, target: simFBAB[1 - src], tex: { uIn0: simA[src], uIn1: simB[src] },
      uni: { uHoriz: GPU.i(horiz), uSub: GPU.i(s) } });
    src = 1 - src;
  };
  for (let s = 16; s <= N; s *= 4) fftPass(1, s);
  for (let s = 4; s < N; s *= 4) fftPass(0, s);
  /* 3. Z, ступень N, и сборка: окно N x N, читает обе половины атласа, пишет disp и nrm обоих каскадов */
  gpuPass({ prog: progFFTLast, target: simFBOut, tex: { uIn0: simA[src], uIn1: simB[src] }, uni: { uChop: P.chop } });
  for (const c of cascades){
    for (const t of [c.disp, c.nrm]) gpuMips(t);
  }

  /* 4. составляющие сглаженного якобиана на плитке крупного каскада (после mip: мелкий каскад — с LODJ) */
  gpuPass({ prog: progJac, target: jacFB,
    tex: { uDisp1: cascades[0].disp, uNrm1: cascades[0].nrm, uDisp2: cascades[1].disp, uNrm2: cascades[1].nrm },
    uni: { uL1: L1, uL2: L2, uJacNrm: jacNrmU, uJacDisp: jacDispU } });
  gpuMips(jacTex);

  const jW = Math.max(0.8 * sigma, 1e-3);   /* ширина порога по якобиану для пены */
  const jB = coverD > 1e-4 ? 1 - invNorm(1 - 0.35 * coverD) * sigma : -10;   /* порог пены обрушения */
  const crestSpd = 0.8 * G / peakOmega(P.U, P.F);   /* скорость обрушающегося гребня, м/с */

  /* 5. пена и поле брызг: рождаются на гребнях, тают позади них (якобиан — из jacTex). Пена 0 и брызги 0 —
     прохода нет; цели очищаются один раз, и при включении пена копится с нуля. */
  if (P.foam > 0 || P.sprayAmt > 0){
    gpuPass({ prog: progFoam, target: foamFB[1 - foamCur],
      tex: { uJac: jacTex, uPrev: foamTex[foamCur], uPrevS: sprayTex[foamCur] },
      uni: { uL1: L1, uDt: dt, uJT: jFoam, uJW: jW,
        uDecay: P.foamDecay,   /* ползунок «Таяние пены», 1/с (0,7 по умолчанию: постоянная ~1,4 с) */
        /* запас пены обрушения, «слоёв»: 2^(2 - 2b) от ползунка «Распад пены» — 4 / 2 / 1 при b = 0 / 0,5 / 1 */
        uReserve: Math.pow(2, 2 - 2 * P.foamBreakup),
        /* усиленная пена обрушения — самая острая треть пенной площади (по ветру, как и сама пена) */
        uJB: jB, uBreak: P.brk, uWd: [wdx, wdz], uSRate: SPRAY_FADE, uCrest: crestSpd, uFoamN: FOAM_N,
        uDrift: uDrift,   /* дрейф пены по ветру, м/с */
        uSprayOn: P.sprayAmt > 0 ? 1 : 0 } });
    foamCur = 1 - foamCur;
    gpuMips(foamTex[foamCur]);   /* у поля брызг mip-уровней нет */
    foamLive = true;
  } else if (foamLive){
    for (const t of foamFB) gpuClear(t, [0, 0, 0, 0]);
    foamLive = false;
  }

  /* 6. шлейфы водяной пыли: только при ненулевом количестве брызг; иначе поле очищается один раз */
  if (P.sprayAmt > 0){
    const vd = 0.95 * P.U / L1;                                    /* брызги летят чуть медленнее ветра, но быстрее гребня */
    gpuPass({ prog: progPlume, target: plumeFB[1 - plumeCur], tex: { uPrev: plumeTex[plumeCur], uSprayTex: sprayTex[foamCur] },
      uni: { uDt: dt,
        /* 0,6 — прежнее значение по умолчанию ползунка «Капли ↔ туман» (его больше нет): туман той же густоты */
        uInj: P.sprayAmt * 0.6, uTexel: L1 / PLUME_N, uPlumeManual: plumeManualU, uPlumeEnc: plumeEncU,
        uDrift: [Math.cos(P.wind) * vd, Math.sin(P.wind) * vd] } });
    plumeCur = 1 - plumeCur;
    plumeLive = true;
  } else if (plumeLive){
    for (const t of plumeFB) gpuClear(t, [0, 0, 0, 0]);
    plumeLive = false;
  }
}
