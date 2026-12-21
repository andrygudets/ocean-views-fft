/* Слой ocean для остального кода: всё, что сцена и приложение берут у симуляции, — только через этот объект.
   Внутреннее состояние симуляции (targets.js, simulate.js, spectrum.js, boat.js) снаружи не читается.
   Вход — параметры кадра и время; выход — текстуры поля волн, пены и брызг и числа для шейдеров. */
const ocean = {
  /* Шаг кадра: симуляция и зонд поверхности. probeCam — камера, над которой зонд ищет высоту воды
     (камера прошлого кадра: эта ещё не известна). */
  update(time, dt, P, probeCam){
    simulate(time, dt, P);
    probeSurface(probeCam, time, P.wind, P.brk);
  },
  /* Свежий замер под лодкой, если пришёл после прошлого вызова: точка (x, y, z), наклоны (sx, sz) и время
     запроса замера, с; иначе null. */
  takeSample(){
    if (!probeFresh) return null;
    probeFresh = false;
    return { x: probeOut[0], y: probeOut[1], z: probeOut[2], sx: probeOut[4], sz: probeOut[5], time: probeTime };
  },
  get camSurfY(){ return camSurfY; },   /* высота поверхности над камерой зонда, м */

  /* Текстуры: смещение и наклоны двух каскадов (с mip-уровнями), составляющие сглаженного якобиана,
     накопленная пена (R16F, mip), шлейфы водяной пыли. */
  get disp1(){ return cascades[0].disp; },
  get disp2(){ return cascades[1].disp; },
  get nrm1(){ return cascades[0].nrm; },
  get nrm2(){ return cascades[1].nrm; },
  get jac(){ return jacTex; },
  get foam(){ return foamTex[foamCur]; },
  get plume(){ return plumeTex[plumeCur]; },

  /* Числа поля волн и пены */
  get hs(){ return hs; },                     /* значимая высота волн, м */
  get jT(){ return jFoam; },                  /* порог якобиана рождения пены и обрушения */
  get foamAmt(){ return foamAmt; },           /* усиление показанной плотности пены */
  get drift(){ return [driftPosX, driftPosZ]; },     /* накопленный снос течением D, м */
  get windTime(){ return [windTimeX, windTimeZ]; },  /* накопленное время ветра W, с */
  get slopeVar(){ return slopeVarFFT; },     /* дисперсия наклонов волн FFT */
  lostVar: lostVarTab,                        /* дисперсия наклонов волн мельче пикселя, по размеру пикселя */

  /* Постоянные: размеры плиток каскадов, сетки FFT и пены; путь фильтрации шлейфов */
  L1, L2, N, foamN: FOAM_N,
  plumeManual: plumeManualU, plumeEnc: plumeEncU,
};
