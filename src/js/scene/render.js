/* Проходы сцены за кадр: линия воды на объективе, дно, вода, небо, туман брызг. Вход — вид (камера), окружение
   (sceneEnv), параметры кадра и симуляция (ocean); рисование — только через бэкенд GPU. */

const CAM_NEAR = 0.1;   /* ближняя плоскость проекции, м: от неё начинается луч взгляда (water.frag) */
/* Запас на запаздывание зонда высоты над камерой, м, по Hs: замер прошлого кадра и прошлой камеры, читается
   на 1–3 кадра позже. Замер (30 кадров/с, обрушение 1, лодка и низкая камера): высота над камерой меняется
   за 3 кадра до 0,07·Hs, на складке козырька при 100 м/с — скачком до 0,14·Hs; запас — вдвое. */
const WL_MARGIN = h => 0.3 + 0.25 * h;

/* Линия воды на объективе: высота точек ближней плоскости над водой на сетке WL_N x WL_N (scene/waterline.frag),
   формат пены (R16F, 8 КиБ), без фильтрации: читается texelFetch с весами во float (common/waterline.glsl). */
const WL_N = 64;
const wlTex = gpuTex(pickFmt(['r16f', 'rgba16f', 'rgba32f'], true, true), { filter: 'nearest', size: WL_N });
const wlFB = gpuTarget([wlTex], WL_N, WL_N);

/* Цель тумана брызг: половина размера холста, RGBA8 с предумноженной альфой; пересоздаётся при смене размера.
   Память: (W/2)*(H/2)*4 байта. */
let fogFB = null;
function fogTarget(W, H){
  const w = Math.max(1, W >> 1), h = Math.max(1, H >> 1);
  if (fogFB && w === fogFB.w && h === fogFB.h) return;
  if (fogFB) gpuFree(fogFB);
  fogFB = gpuTarget([gpuTex('rgba8', { size: [w, h], clamp: true })], w, h);   /* края кадра не заворачиваются */
}

let sceneFrameNo = 0;   /* номер кадра: дрожание шага в тумане брызг; 1 — первый кадр, в нём прогрев */

/* Текстура облаков (scene/clouds.frag): R8 256², fbm на плоскости облаков вокруг сдвига ветром; раз в кадр при облачности */
const CLOUD_N = 256;
const progClouds = program('clouds', FS_VS, CLOUDS_FS);
const cloudTex = gpuTex('r8', { size: CLOUD_N, clamp: true });
const cloudFB = gpuTarget([cloudTex], CLOUD_N, CLOUD_N);

/* Постоянные уровней ряби (water.frag, rippleG) в double: решётка шума уровня i в точке p — x = A·p + f + I,
   A = s·Rot·Mq (поворот решётки уровня, растяжение 1,6 вдоль ветра, s — 1/длина), сдвиг −A·(D + c·W) + смещение
   уровня: D — снос течением, W — время ветра, c — капиллярно-гравитационная фазовая скорость уровня. Целая часть
   сдвига уходит в решётку целым числом, дробная — float: узор не стареет за долгий сеанс. */
const ripA = new Float32Array(32), ripF = new Float32Array(16), ripI = new Int32Array(16);
function rippleLevels(wind, D, W){
  const wx = Math.cos(wind), wz = Math.sin(wind);
  const Mq = [1.6 * wx, 1.6 * wz, -wz, wx];             /* по строкам: вдоль ветра короче — гребешки поперёк ветра */
  let R = [0.8, -0.6, 0.6, 0.8];                        /* поворот решётки первого уровня */
  const Rs = [0.6216, -0.7833, 0.7833, 0.6216];         /* шаг поворота от уровня к уровню, 51,6° */
  let s = 2.5;                                          /* 1/длина, м⁻¹; первая длина 40 см */
  for (let i = 0; i < 8; i++){
    const kw = 2 * Math.PI * s, c = Math.sqrt(9.81 / kw + 7.4e-5 * kw);
    const a00 = s * (R[0] * Mq[0] + R[1] * Mq[2]), a01 = s * (R[0] * Mq[1] + R[1] * Mq[3]);
    const a10 = s * (R[2] * Mq[0] + R[3] * Mq[2]), a11 = s * (R[2] * Mq[1] + R[3] * Mq[3]);
    ripA[4 * i] = a00; ripA[4 * i + 1] = a10; ripA[4 * i + 2] = a01; ripA[4 * i + 3] = a11;   /* mat2 по столбцам */
    const ex = D[0] + c * W[0], ez = D[1] + c * W[1];
    const bx = -(a00 * ex + a01 * ez) + 11.3 * i, bz = -(a10 * ex + a11 * ez) + 5.7 * i;
    const ix = Math.floor(bx), iz = Math.floor(bz);
    ripI[2 * i] = ix; ripI[2 * i + 1] = iz; ripF[2 * i] = bx - ix; ripF[2 * i + 1] = bz - iz;
    R = [Rs[0] * R[0] + Rs[1] * R[2], Rs[0] * R[1] + Rs[1] * R[3], Rs[2] * R[0] + Rs[3] * R[2], Rs[2] * R[1] + Rs[3] * R[3]];
    s *= 1.6;
  }
}
const GLINT_CELL_JS = 0.005, GLINT_HZ_JS = 6;   /* как GLINT_CELL и GLINT_HZ в water.frag */

/* Вид: eye — глаз; Fw, Rt, Ut — единичные векторы вперёд, вправо, вверх; fov — вертикальный угол, рад;
   W, H — размер кадра; VP — матрица вида и проекции. */
function sceneView(eye, Fw, Up, fov, W, H){
  const asp = W / H;
  const Rt = norm(cross(Fw, Up)), Ut = cross(Rt, Fw);
  const VP = mul(perspective(fov, asp, CAM_NEAR, 4000),
                 lookAt(eye, [eye[0] + Fw[0], eye[1] + Fw[1], eye[2] + Fw[2]], Up));
  return { eye, Fw, Rt, Ut, fov, asp, th: Math.tan(fov / 2), W, H, VP };
}

function renderScene(v, env, P, time){
  sceneFrameNo++;
  const { eye, Fw, Rt, Ut, fov, asp, th, W, H } = v;
  const wire = P.wire;   /* режим сетки */
  const hs = ocean.hs;

  /* камера под водой: волна накрыла её или она ниже поверхности (высота поверхности — из зонда) */
  const camSurfY = ocean.camSurfY;
  const under = eye[1] < camSurfY;
  const camDepth = Math.max(0, camSurfY - eye[1]);

  /* радиальная сетка воды и дна: диапазоны углов под пирамиду видимости; amp — запас на смещение волнами.
     Под водой — для камеры, отражённой в плоскости y = 0: камера под плоскостью, глядящая вверх,
     покрывает ту же площадь плоскости, что и её отражение, глядящее вниз. */
  const amp = 1.2 * hs + 1.5;
  const mir = a => [a[0], -a[1], a[2]];
  /* Ближняя плоскость может задеть воду: сторону воды решает каждый пиксель (common/waterline.glsl),
     а сетка покрывает и взгляд вниз, и взгляд вверх — объединение обычной и зеркальной подгонки.
     Высота воды над камерой — из зонда (с козырьком, как нарисовано), но прошлого кадра и прошлой камеры:
     запас WL_MARGIN на это запаздывание; nearY — на сколько ближняя плоскость отходит от глаза по высоте. */
  const nearY = CAM_NEAR * (Math.abs(Fw[1]) + th * asp * Math.abs(Rt[1]) + th * Math.abs(Ut[1]));
  const nearSurf = Math.abs(eye[1] - camSurfY) < nearY + WL_MARGIN(hs);
  const fpUp = radFootprint(mir(eye), mir(Fw), mir(Rt), mir(Ut), fov, asp, amp);
  const fpDown = radFootprint(eye, Fw, Rt, Ut, fov, asp, amp);
  const radFp = nearSurf ? { ...fpDown, phi: Math.max(fpUp.phi, fpDown.phi),
                             psiLo: Math.min(fpUp.psiLo, fpDown.psiLo), psiHi: Math.max(fpUp.psiHi, fpDown.psiHi) }
                         : (under ? fpUp : fpDown);

  /* кадр камеры: направление взгляда и полуразмеры кадра на расстоянии 1 */
  const camR = Rt.map(a => a * th * asp), camU = Ut.map(a => a * th);
  const camFrame = { uCamF: Fw, uCamR: camR, uCamU: camU };
  /* общие uniform-ы проходов сцены (SCENE, LIGHTING, WATERLINE) */
  const sceneUni = Object.assign({
    uTime: time, uWindAng: P.wind, uStorm: env.storm, uFog: env.fog, uMist: env.mist, uBottom: env.bottom,
    uFloorDrop: env.floorDrop, uFloorDepth: env.floorDepth, uFloorType: env.sea.floor,
    uWaterA: env.waterA, uWaterBp: env.waterBp, uWaterBw: env.waterBw, uSurfLoss: env.surfLoss, uScatK: env.scatK,
    uSun: env.sun, uUnder: under ? 1 : 0, uCamDepth: camDepth,
    uEdSky: env.edSky, uKdT: env.kdT,   /* постоянные кадра (scene/env.js) */
    uL1: ocean.L1, uL2: ocean.L2,   /* размеры каскадов (LIGHTING): задаются всем проходам */
    uNearSurf: nearSurf ? 1 : 0,
  }, camFrame);
  const screen = [0, 0, W, H];
  if (env.storm > 0){   /* сдвиг облаков ветром: время × (0,01 + 0,02·облачность), как было в skyCol */
    const ct = time * (0.01 + 0.02 * env.storm);
    gpuPass({ prog: progClouds, target: cloudFB, uni: { uCloudT: [ct, ct], uCloudN: CLOUD_N } });
  }

  /* плитка дна: рисуется один раз при включении дна (scene/floortex.js); дно выключено — заглушки */
  const [ftA, ftB] = env.bottom ? floorTexUpdate(env.sea.floor) : floorTexDrop();

  /* Прогрев: в первом кадре рисуются и проходы, которых нет в обычном виде, — линия воды целиком (64², дёшево),
     дно отдельным проходом в один пиксель. Драйвер собирает их конвейеры при старте, а не в тот момент, когда
     камера впервые подходит к воде или уходит под неё. */
  const warm = sceneFrameNo === 1;

  /* 0. линия воды на объективе: раз за кадр, если ближняя плоскость может задеть воду */
  if (nearSurf || warm){
    gpuPass({ prog: progWaterline, target: wlFB,
      tex: { uDisp1: ocean.disp1, uDisp2: ocean.disp2, uJac: ocean.jac },
      uni: Object.assign({ uCam: eye, uNear: CAM_NEAR, uWd: [Math.cos(P.wind), Math.sin(P.wind)], uGridN: WL_N,
                           uL1: ocean.L1, uL2: ocean.L2, uHs: hs, uJT: ocean.jT, uBreak: P.brk }, camFrame) });
  }

  gpuClear(null, wire ? [0.02, 0.03, 0.05, 1] : [0, 0, 0, 1], true);

  /* 1. дно: над водой — сетка только в режиме сетки (в обычном режиме цвет дна считает шейдер воды);
     под водой дно видно прямо, рисуется и в обычном режиме, со своей подгонкой сетки: камера на высоте
     над плоскостью дна (−floorDepth − floorDrop, гряды до 5 м), не отражённая */
  const floorOn = env.bottom && (wire || under || nearSurf);
  if (floorOn || warm){
    const floorFp = (under || nearSurf) ? radFootprint([eye[0], eye[1] + env.floorDepth + env.floorDrop - 5, eye[2]], Fw, Rt, Ut, fov, asp, 2) : radFp;
    gpuPass({ prog: progFloor, target: null, viewport: screen, state: { depth: true },
      scissor: floorOn ? null : [0, 0, 1, 1],   /* прогрев — один пиксель */
      tex: { uNrm1: ocean.nrm1, uNrm2: ocean.nrm2, uWaterline: wlTex,   /* наклоны волн: по ним считается свет на дне */
             uFloorA: ftA, uFloorB: ftB, uCloudTex: cloudTex },
      uni: Object.assign({}, sceneUni, { uVP: GPU.m4(v.VP), uCam: eye, uWire: wire ? 1 : 0 }, radUniforms(floorFp)),
      mesh: radMesh, wire });
  }

  /* 2. вода */
  /* Распад пены b (0..1), гладкие отображения; при b = 0,5 — прежние числа точно:
     порог возраста x 2^(2b-1) (0,5 / 1 / 2): при большем b пена «стареет» при большей плотности;
     порог кружевных просветов x 2^(1,2(b-0,5)) (0,66 / 1 / 1,52): при большем b дыры растут быстрее;
     просветы (кружево и лопнувшие пузыри) x smoothstep(0, 0,5, b): при b = 0 их нет совсем, с 0,5 — полностью. */
  const bu = P.foamBreakup;
  /* Ползунок «Рябь» — доля остатка дисперсии наклонов по Коксу и Манку (чистая вода, ветер U) сверх волн FFT:
     1 — море по Коксу и Манку, 0 — наклонов ряби нет нигде (ни в нормали, ни в шероховатости), вода отражает небо
     как зеркало. Остаток несёт рябь, 8 уровней поровну (water.frag, rippleG); погашенное по размеру пикселя уходит
     в шероховатость. Выше 1 не бывает: больше наклонов, чем в природе, расширяло лепесток блика и гасило дорожку.
     Ветер — не выше 14 м/с: данные Кокса и Манка (1954) кончаются на 14 м/с, продолжение формулы дальше давало
     при 100 м/с дисперсию 0,5 — грани до ±45°. */
  const ripG = P.rip;
  rippleLevels(P.wind, ocean.drift, ocean.windTime);
  const glD = ocean.drift.map(x => x / GLINT_CELL_JS), glDi = glD.map(Math.floor), glDf = [glD[0] - glDi[0], glD[1] - glDi[1]];
  const glT = time * GLINT_HZ_JS, glTi = Math.floor(glT), glTf = glT - glTi;
  const ripR = Math.max(0.003 + 0.00512 * Math.min(P.U, 14) - ocean.slopeVar, 0);
  gpuPass({ prog: progWater, target: null, viewport: screen, state: { blend: 'alpha', depth: true },
    tex: { uDisp1: ocean.disp1, uNrm1: ocean.nrm1, uFoamTex: ocean.foam, uDisp2: ocean.disp2, uNrm2: ocean.nrm2,
           uJac: ocean.jac,   /* сглаженный якобиан: обрушение (кадр) и козырёк (вершины) */
           uWaterline: wlTex, uFloorA: ftA, uFloorB: ftB, uCloudTex: cloudTex },
    uni: Object.assign({}, sceneUni, {
      uVP: GPU.m4(v.VP), uTexN: ocean.N, uFoamN: ocean.foamN,
      uFoamK: P.foam > 0 ? 1 : 0,   /* 0 — пены нет совсем (и у берега) */
      uHs: hs,
      uJT: ocean.jT,   /* порог обрушения — тот же, что у рождения пены */
      uFoamAmt: ocean.foamAmt,   /* ползунок «Пена»: усиление показанной плотности */
      uBreak: P.brk, uTex: P.ftex,
      uMassOn: Math.max(env.waterBp[0], env.waterBp[1], env.waterBp[2]) > 0 ? 1 : 0,   /* пятна массы воды — только у вод с частицами */
      uAgeK: Math.pow(2, 2 * bu - 1), uLaceK: Math.pow(2, 1.2 * (bu - 0.5)), uHoleOn: smooth(0, 0.5, bu),
      uDriftPos: ocean.drift,   /* накопленный дрейф D, м: узор пены */
      uRipA: GPU.m2a(ripA), uRipF: GPU.v2a(ripF), uRipI: GPU.iv2a(ripI),
      uGlintDi: GPU.iv2(glDi), uGlintDf: glDf, uGlintTi: GPU.i(glTi), uGlintTf: glTf,
      /* качание пены на ряби — в прежнем масштабе (0,6 — прежнее значение ползунка по умолчанию); в штиль ряби нет */
      uRipple: 0.6 * P.rip * smooth(1, 10, P.U),
      uRipR: ripR * ripG * ripG,
      uGlint: P.glint,   /* ползунок «Искры на воде»: доля искр, 0 — нет совсем */
      uRipAmp: ripG * Math.sqrt(ripR / (8 * 0.93)),
      uLostVar: GPU.fv(ocean.lostVar),
      uCam: eye, uWire: wire ? 1 : 0,
    }, radUniforms(radFp)),
    mesh: radMesh, wire });

  /* 3. небо — после воды и дна: рисуется только там, где ничего не нарисовано (глубина после очистки 1).
     Окно глубины [1, 1] ставит каждый фрагмент неба на дальнюю плоскость, LEQUAL пропускает его только
     поверх очищенной глубины; запись глубины выключена. Небо больше не закрашивается водой зря. */
  if (!wire){
    gpuPass({ prog: progSky, target: null, viewport: screen, state: { depth: true, depthMask: false, depthRange: [1, 1] },
      tex: { uWaterline: wlTex, uCloudTex: cloudTex },
      uni: Object.assign({}, sceneUni, { uF: Fw, uR: camR, uU: camU, uCam: eye }) });
  }

  /* 4. туман брызг: объёмные шлейфы, луч в половинном разрешении, затем наложение на кадр.
     По ползунку «Брызги»; под водой не рисуется. */
  if (P.sprayAmt > 0 && (!under || nearSurf)){
    fogTarget(W, H);
    gpuPass({ prog: progFog, target: fogFB, state: { depthMask: false },
      tex: { uDisp1: ocean.disp1, uDisp2: ocean.disp2, uPlume: ocean.plume, uWaterline: wlTex, uCloudTex: cloudTex },
      uni: Object.assign({}, sceneUni, { uF: Fw, uR: camR, uU: camU, uCam: eye,
        uPlumeManual: ocean.plumeManual, uPlumeEnc: ocean.plumeEnc, uHs: hs,
        uJit: sceneFrameNo % 4096, uWindSpd: P.U }) });
    gpuPass({ prog: progFogComp, target: null, viewport: screen, state: { blend: 'premul', depthMask: false },   /* предумноженная альфа */
      tex: { uFog: fogFB.tex[0] } });
  }

  gpuEndFrame();
}
