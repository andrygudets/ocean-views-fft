/* Цикл кадра: симуляция, камера, небо, дно, вода, брызги. */
let last = performance.now(), t0 = last, frames = 0, fpsT = last;
const fpsEl = document.getElementById('fps');

let frameNo = 0;
const CAM_NEAR = 0.1;   /* ближняя плоскость проекции, м: от неё начинается луч взгляда (water.frag) */
/* Запас на запаздывание зонда высоты над камерой, м, по Hs: замер прошлого кадра и прошлой камеры, читается
   на 1–3 кадра позже. Замер (30 кадров/с, обрушение 1, лодка и низкая камера): высота над камерой меняется
   за 3 кадра до 0,07·Hs, на складке козырька при 100 м/с — скачком до 0,14·Hs; запас — вдвое. */
const WL_MARGIN = h => 0.3 + 0.25 * h;
let probeEye = [0, 100, 0];
const clarCache = { s: -1, t: '', k: 1 };   /* множитель примесей под ползунок «Прозрачность»: считается при его смене */   /* камера прошлого кадра: над ней зонд ищет высоту поверхности (начало — высоко над водой) */
let radPhi = Math.PI;

/* Цель тумана брызг: половина размера холста, RGBA8 с предумноженной альфой; пересоздаётся при смене размера.
   Память: (W/2)*(H/2)*4 байта. */
let fogTex = null, fogFB = null, fogW = 0, fogH = 0;
function fogTarget(W, H){
  const w = Math.max(1, W >> 1), h = Math.max(1, H >> 1);
  if (fogTex && w === fogW && h === fogH) return;
  if (fogTex){ gl.deleteFramebuffer(fogFB); gl.deleteTexture(fogTex); }
  fogTex = makeTex(gl.RGBA8, gl.UNSIGNED_BYTE, gl.LINEAR, false, [w, h]);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);   /* края кадра не заворачиваются */
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  fogFB = makeFB([fogTex]);
  fogW = w; fogH = h;
}   /* полуширина сетки по азимуту в последнем кадре, рад: для строки состояния */

/* uniform'ы радиальной сетки для программы p: диапазоны углов из radFootprint (fp), вершина веера, размер сетки */
function radUniforms(p, fp){
  gl.uniform1f(p.u('uYaw0'), fp.yaw0);
  gl.uniform1f(p.u('uPhi'), fp.phi);
  gl.uniform1f(p.u('uPsiLo'), fp.psiLo);
  gl.uniform1f(p.u('uPsiHi'), fp.psiHi);
  gl.uniform1f(p.u('uHm'), fp.hm);
  gl.uniform2f(p.u('uEyeXZ'), fp.ax, fp.az);   /* вершина веера — чуть позади камеры */
  gl.uniform2f(p.u('uGrid'), RAD_COLS, RAD_ROWS);
}

/* Радиальная сетка программой p (uniform'ы программы уже заданы).
   Режим сетки: сначала только глубина (дальние линии не просвечивают сквозь ближние гребни), затем линии. */
function drawRad(wire){
  gl.bindVertexArray(radVAOTri);
  if (!wire){ gl.drawElements(gl.TRIANGLES, radTriCount, gl.UNSIGNED_INT, 0); return; }
  gl.colorMask(false, false, false, false);
  gl.enable(gl.POLYGON_OFFSET_FILL);
  gl.polygonOffset(1, 1);
  gl.drawElements(gl.TRIANGLES, radTriCount, gl.UNSIGNED_INT, 0);
  gl.colorMask(true, true, true, true);
  gl.disable(gl.POLYGON_OFFSET_FILL);
  gl.bindVertexArray(radVAOWire);
  gl.drawElements(gl.LINES, radWireCount, gl.UNSIGNED_INT, 0);
}

function frame(now){
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const W = Math.floor(canvas.clientWidth * dpr), H = Math.floor(canvas.clientHeight * dpr);
  if (canvas.width !== W || canvas.height !== H){ canvas.width = W; canvas.height = H; }

  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
  if (ui.auto.checked){
    let a = parseFloat(ui.az.value) + dt * 6;
    if (a > 180) a -= 360;
    ui.az.value = a; refreshLabels();
  }
  const time = (now - t0) / 1000;
  frameNo++;   /* номер кадра: дрожание шага в тумане брызг */

  const bottom = ui.bottom.checked ? 1 : 0;
  const wire = ui.wire.checked;   /* режим сетки */
  const P = {
    U: parseFloat(ui.amp.value),
    F: parseFloat(ui.fetch.value) * 1000,
    chop: parseFloat(ui.chop.value),
    wind: ui.wind.value * Math.PI / 180,
    foam: parseFloat(ui.foam.value),
    /* таяние пены, 1/с; ползунок от 0,2, а не от 0: при 0 пена не таяла бы никогда и копилась бы без конца */
    foamDecay: parseFloat(ui.foamDecay.value),
    foamBreakup: parseFloat(ui.foamBreakup.value),   /* распад пены: 0 — сплошная до таяния, 0,5 — как прежде, 1 — сразу клочья */
    sprayAmt: parseFloat(ui.sprayAmt.value),      /* количество брызг; 0 — ни шлейфов, ни тумана */
    brk: parseFloat(ui.brk.value),
    depth: bottom ? SEAS[ui.sea.value].floorDepth : 2000,
  };
  /* Вода выбранного моря: чистая вода (поглощение Pope, Fry 1997, рассеяние b_w) и примеси типа Jerlov, умноженные
     на k — так, чтобы видимость диска (Lee 2015) равнялась ползунку «Прозрачность» (seas.js, clarityK). Мутность
     дают примеси, а не сама вода, и цвет толщи меняется по их составу: у типов II–III это рассеивающие частицы —
     мутнее значит светлее и зеленее; у типов I–IA — в основном поглощающая растворённая органика — мутнее значит
     темнее. Прежде ползунок масштабировал и саму воду, отношение рассеяния к поглощению не менялось, и в открытом
     море прозрачность картинку почти не меняла. */
  const sea = SEAS[ui.sea.value];
  const clarS = parseFloat(ui.clar.value);
  if (clarS !== clarCache.s || sea.type !== clarCache.t){ clarCache.s = clarS; clarCache.t = sea.type; clarCache.k = clarityK(sea.type, clarS); }
  const wIOP = waterIOP(sea.type, clarCache.k);
  const waterA = wIOP.a;
  const waterBp = wIOP.bp;
  const waterBw = WATER_BW;
  /* пена на поверхности отражает часть света, в толщу его входит меньше: доля пены по Монахану,
     W = 3,84·10⁻⁶·U^3,41, альбедо пены ~0,5 */
  const surfLoss = 0.5 * Math.min(3.84e-6 * Math.pow(P.U, 3.41), 1);
  const storm = parseFloat(ui.cloud.value);   /* облачность — отдельно от ветра */
  /* дно на глубине моря; при высоких волнах опускается, чтобы впадины не доставали до песка (hs — с прошлого
     кадра): запас 9 м, как прежде при дне на 35 м и волнах от ~20 м */
  const floorDepth = sea.floorDepth;
  const floorDrop = Math.max(0, 1.3 * hs - (floorDepth - 9));
  const fog = parseFloat(ui.fog.value);
  const mistAmt = parseFloat(ui.mist.value) * smooth(12, 30, P.U);   /* водяная пыль — только при сильном ветре */

  simulate(time, dt, P);
  probeSurface(probeEye, time, P.wind, P.brk);   /* камера этого кадра ещё не известна: зонд берёт прошлую */

  /* лодка: принимаем свежий замер поверхности и сглаживаем (инерция корпуса) */
  /* Замер приходит не каждый кадр: между замерами цель продолжает движение с последней скоростью,
     не дальше чем на 0,15 с вперёд, — без ступенек на кадрах со свежим замером. Время замера — время
     его запроса (probeTime), а не кадра, в котором он прочитан: задержка чтения 1–3 кадра и плавает. */
  if (probeFresh){
    probeFresh = false;
    const nx = probeOut[0], ny = probeOut[1], nz = probeOut[2], nsx = probeOut[4], nsz = probeOut[5];
    const gap = probeTime - boat.tRead;
    if (boat.ready && gap > 0 && gap <= 0.5){
      boat.vx = (nx - boat.tx) / gap; boat.vy = (ny - boat.ty) / gap; boat.vz = (nz - boat.tz) / gap;
      boat.vsx = (nsx - boat.tsx) / gap; boat.vsz = (nsz - boat.tsz) / gap;
    } else {
      boat.vx = boat.vy = boat.vz = boat.vsx = boat.vsz = 0;
    }
    boat.tRead = probeTime;
    boat.tx = nx; boat.ty = ny; boat.tz = nz;
    boat.tsx = nsx; boat.tsz = nsz;
    if (!boat.ready){
      boat.x = boat.tx; boat.y = boat.ty; boat.z = boat.tz; boat.sx = boat.tsx; boat.sz = boat.tsz;
      boat.ux = boat.uy = boat.uz = boat.usx = boat.usz = 0;
      boat.ready = true;
    }
  }
  const ahead = Math.min(time - boat.tRead, 0.15);   /* насколько продолжить цель после замера, с */
  /* Пружина с критическим затуханием на каждый канал: скачок цели превращается в плавное ускорение,
     как у инерции корпуса; сглаживание первого порядка пропускало изломы. w — собственная частота, 1/с. */
  const spring = (k, u, c, w) => {
    const a = w * w * (c - boat[k]) - 2 * w * boat[u];
    boat[u] += a * dt;
    boat[k] += boat[u] * dt;
  };
  spring('x',  'ux',  boat.tx  + boat.vx  * ahead, 2.5);
  spring('y',  'uy',  boat.ty  + boat.vy  * ahead, 4.0);   /* вертикальная качка */
  spring('z',  'uz',  boat.tz  + boat.vz  * ahead, 2.5);
  spring('sx', 'usx', boat.tsx + boat.vsx * ahead, 2.5);
  spring('sz', 'usz', boat.tsz + boat.vsz * ahead, 2.5);

  const fov = 60 * Math.PI / 180, asp = W / H;
  let eye, Fw, Up;
  if (ui.boat.checked){
    /* глаза на высоте eyeH над водой по нормали; горизонт заваливается вместе с креном */
    const n = norm([-boat.sx, 1, -boat.sz]);
    eye = [boat.x + n[0] * boatCam.eyeH, boat.y + n[1] * boatCam.eyeH, boat.z + n[2] * boatCam.eyeH];
    const look = [Math.cos(boatCam.pitch) * Math.sin(boatCam.yaw),
                  Math.sin(boatCam.pitch),
                  Math.cos(boatCam.pitch) * Math.cos(boatCam.yaw)];
    Fw = norm(tiltToNormal(look, n));
    Up = n;
  } else {
    /* орбита вокруг начала координат, не ниже 0,5 м над средним уровнем */
    const hMin = 0.5;
    cam.pitch = Math.min(1.5, Math.max(Math.asin(Math.min(0.95, hMin / cam.dist)), cam.pitch));
    eye = [cam.dist * Math.cos(cam.pitch) * Math.sin(cam.yaw),
           cam.dist * Math.sin(cam.pitch),
           cam.dist * Math.cos(cam.pitch) * Math.cos(cam.yaw)];
    Fw = norm(sub([0, 0, 0], eye));
    Up = [0, 1, 0];
  }
  const VP = mul(perspective(fov, asp, CAM_NEAR, 4000),
                 lookAt(eye, [eye[0] + Fw[0], eye[1] + Fw[1], eye[2] + Fw[2]], Up));
  probeEye = eye;

  /* камера под водой: волна накрыла её или она ниже поверхности (высота поверхности — из зонда) */
  const under = eye[1] < camSurfY;
  const camDepth = Math.max(0, camSurfY - eye[1]);

  const el = ui.el.value * Math.PI / 180, az = ui.az.value * Math.PI / 180;
  const sun = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];

  const F = Fw;
  const Rt = norm(cross(F, Up));
  const Ut = cross(Rt, F);
  const th = Math.tan(fov / 2);

  /* радиальная сетка воды и дна: диапазоны углов под пирамиду видимости; amp — запас на смещение волнами.
     Под водой — для камеры, отражённой в плоскости y = 0: камера под плоскостью, глядящая вверх,
     покрывает ту же площадь плоскости, что и её отражение, глядящее вниз. */
  const amp = 1.2 * hs + 1.5;
  const mir = v => [v[0], -v[1], v[2]];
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
  radPhi = radFp.phi;

  function scene(p){
    gl.uniform1f(p.u('uTime'), time);
    gl.uniform1f(p.u('uWindAng'), P.wind);
    gl.uniform1f(p.u('uStorm'), storm);
    gl.uniform1f(p.u('uFog'), fog);
    gl.uniform1f(p.u('uMist'), mistAmt);
    gl.uniform1f(p.u('uBottom'), bottom);
    gl.uniform1f(p.u('uFloorDrop'), floorDrop);
    gl.uniform1f(p.u('uFloorDepth'), floorDepth);
    gl.uniform1f(p.u('uFloorType'), sea.floor);
    gl.uniform3fv(p.u('uWaterA'), waterA);
    gl.uniform3fv(p.u('uWaterBp'), waterBp);
    gl.uniform3fv(p.u('uWaterBw'), waterBw);
    gl.uniform1f(p.u('uSurfLoss'), surfLoss);
    gl.uniform1f(p.u('uScatK'), parseFloat(ui.scat.value));   /* ползунок «Свет в толще» */
    gl.uniform3fv(p.u('uSun'), sun);
    gl.uniform1f(p.u('uUnder'), under ? 1 : 0);
    gl.uniform1f(p.u('uCamDepth'), camDepth);
    gl.uniform1f(p.u('uL1'), L1);   /* размеры каскадов (LIGHTING): задаются всем проходам */
    gl.uniform1f(p.u('uL2'), L2);
    camFrame(p);
    gl.uniform1f(p.u('uNearSurf'), nearSurf ? 1 : 0);
    bindTex(p, 'uWaterline', wlTex, 7);   /* линия воды на объективе (common/waterline.glsl) */
  }
  /* кадр камеры: направление взгляда и полуразмеры кадра на расстоянии 1 */
  function camFrame(p){
    gl.uniform3fv(p.u('uCamF'), Fw);
    gl.uniform3fv(p.u('uCamR'), Rt.map(v => v * th * asp));
    gl.uniform3fv(p.u('uCamU'), Ut.map(v => v * th));
  }

  /* 0. линия воды на объективе: раз за кадр, если ближняя плоскость может задеть воду */
  if (nearSurf){
    gl.bindFramebuffer(gl.FRAMEBUFFER, wlFB);
    gl.viewport(0, 0, WL_N, WL_N);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(progWaterline);
    camFrame(progWaterline);
    gl.uniform3fv(progWaterline.u('uCam'), eye);
    gl.uniform1f(progWaterline.u('uNear'), CAM_NEAR);
    gl.uniform2f(progWaterline.u('uWd'), Math.cos(P.wind), Math.sin(P.wind));
    gl.uniform1f(progWaterline.u('uGridN'), WL_N);
    bindTex(progWaterline, 'uDisp1', cascades[0].disp, 0);
    bindTex(progWaterline, 'uDisp2', cascades[1].disp, 1);
    bindTex(progWaterline, 'uJac', jacTex, 2);
    gl.uniform1f(progWaterline.u('uL1'), L1);
    gl.uniform1f(progWaterline.u('uL2'), L2);
    gl.uniform1f(progWaterline.u('uHs'), hs);
    gl.uniform1f(progWaterline.u('uJT'), jFoam);
    gl.uniform1f(progWaterline.u('uBreak'), P.brk);
    fullscreen();
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, W, H);
  gl.depthMask(true);
  if (wire) gl.clearColor(0.02, 0.03, 0.05, 1); else gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  gl.disable(gl.BLEND);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);

  /* 1. дно: над водой — сетка только в режиме сетки (в обычном режиме цвет дна считает шейдер воды);
     под водой дно видно прямо, рисуется и в обычном режиме, со своей подгонкой сетки: камера на высоте
     над плоскостью дна (−floorDepth − floorDrop, гряды до 5 м), не отражённая */
  if (bottom && (wire || under || nearSurf)){
    gl.useProgram(progFloor);
    scene(progFloor);
    gl.uniformMatrix4fv(progFloor.u('uVP'), false, VP);
    gl.uniform3fv(progFloor.u('uCam'), eye);
    bindTex(progFloor, 'uNrm1', cascades[0].nrm, 0);   /* наклоны волн: по ним считается свет на дне */
    bindTex(progFloor, 'uNrm2', cascades[1].nrm, 1);
    gl.uniform1f(progFloor.u('uL1'), L1);
    gl.uniform1f(progFloor.u('uL2'), L2);
    gl.uniform1f(progFloor.u('uWire'), wire ? 1 : 0);
    const floorFp = (under || nearSurf) ? radFootprint([eye[0], eye[1] + floorDepth + floorDrop - 5, eye[2]], Fw, Rt, Ut, fov, asp, 2) : radFp;
    radUniforms(progFloor, floorFp);
    drawRad(wire);
  }

  /* 2. вода */
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.useProgram(progWater);
  scene(progWater);
  bindTex(progWater, 'uDisp1', cascades[0].disp, 0);
  bindTex(progWater, 'uNrm1',  cascades[0].nrm,  1);
  bindTex(progWater, 'uFoamTex', foamTex[foamCur], 2);
  bindTex(progWater, 'uDisp2', cascades[1].disp, 3);
  bindTex(progWater, 'uNrm2',  cascades[1].nrm,  4);
  bindTex(progWater, 'uJac',   jacTex, 5);   /* сглаженный якобиан: обрушение (кадр) и козырёк (вершины) */
  gl.uniformMatrix4fv(progWater.u('uVP'), false, VP);
  gl.uniform1f(progWater.u('uL1'), L1);
  gl.uniform1f(progWater.u('uL2'), L2);
  gl.uniform1f(progWater.u('uTexN'), N);
  gl.uniform1f(progWater.u('uFoamN'), FOAM_N);
  gl.uniform1f(progWater.u('uFoamK'), P.foam > 0 ? 1 : 0);   /* 0 — пены нет совсем (и у берега) */
  gl.uniform1f(progWater.u('uHs'), hs);
  gl.uniform1f(progWater.u('uJT'), jFoam);   /* порог обрушения — тот же, что у рождения пены */
  gl.uniform1f(progWater.u('uFoamAmt'), foamAmt);   /* ползунок «Пена»: усиление показанной плотности */
  gl.uniform1f(progWater.u('uBreak'), P.brk);
  gl.uniform1f(progWater.u('uTex'), parseFloat(ui.ftex.value));
  /* Распад пены b (0..1), гладкие отображения; при b = 0,5 — прежние числа точно:
     порог возраста x 2^(2b-1) (0,5 / 1 / 2): при большем b пена «стареет» при большей плотности;
     порог кружевных просветов x 2^(1,2(b-0,5)) (0,66 / 1 / 1,52): при большем b дыры растут быстрее;
     просветы (кружево и лопнувшие пузыри) x smoothstep(0, 0,5, b): при b = 0 их нет совсем, с 0,5 — полностью. */
  const bu = P.foamBreakup;
  gl.uniform1f(progWater.u('uAgeK'), Math.pow(2, 2 * bu - 1));
  gl.uniform1f(progWater.u('uLaceK'), Math.pow(2, 1.2 * (bu - 0.5)));
  gl.uniform1f(progWater.u('uHoleOn'), smooth(0, 0.5, bu));
  gl.uniform2f(progWater.u('uDriftPos'), driftPosX, driftPosZ);   /* накопленный дрейф D, м: узор пены и рябь */
  gl.uniform2f(progWater.u('uWindTime'), windTimeX, windTimeZ);   /* накопленное время ветра W, с: фаза ряби */
  /* качание пены на ряби — в прежнем масштабе (0,6 — прежнее значение ползунка по умолчанию); в штиль ряби нет */
  gl.uniform1f(progWater.u('uRipple'), 0.6 * parseFloat(ui.rip.value) * smooth(1, 10, P.U));
  /* Рябь и шероховатость блика: остаток дисперсии наклонов по Коксу и Манку (чистая вода, ветер U) сверх волн FFT
     несёт рябь, 8 уровней поровну (water.frag, rippleG); погашенное по размеру пикселя уходит в шероховатость.
     Ползунок «Рябь» — множитель наклона: 0,6 (по умолчанию) — ровно остаток Кокса и Манка. */
  /* Ползунок «Рябь» — доля остатка: 1 — море по Коксу и Манку, 0 — наклонов ряби нет нигде (ни в нормали, ни
     в шероховатости), вода отражает небо как зеркало. Выше 1 не бывает: больше наклонов, чем в природе, расширяло
     лепесток блика и гасило дорожку. Ветер — не выше 14 м/с: данные Кокса и Манка (1954) кончаются на 14 м/с,
     продолжение формулы дальше давало при 100 м/с дисперсию 0,5 — грани до ±45°. */
  const ripG = parseFloat(ui.rip.value);
  const ripR = Math.max(0.003 + 0.00512 * Math.min(P.U, 14) - slopeVarFFT, 0);
  gl.uniform1f(progWater.u('uRipR'), ripR * ripG * ripG);
  gl.uniform1f(progWater.u('uGlint'), parseFloat(ui.glint.value));   /* ползунок «Искры на воде»: доля искр, 0 — нет совсем */
  gl.uniform1f(progWater.u('uRipAmp'), ripG * Math.sqrt(ripR / (8 * 0.93)));
  gl.uniform1fv(progWater.u('uLostVar'), lostVarTab);
  gl.uniform3fv(progWater.u('uCam'), eye);
  gl.uniform1f(progWater.u('uWire'), wire ? 1 : 0);
  radUniforms(progWater, radFp);
  drawRad(wire);

  /* 3. небо — после воды и дна: рисуется только там, где ничего не нарисовано (глубина после очистки 1).
     Окно глубины [1, 1] ставит каждый фрагмент неба на дальнюю плоскость, LEQUAL пропускает его только
     поверх очищенной глубины; запись глубины выключена. Небо больше не закрашивается водой зря. */
  if (!wire){
    gl.disable(gl.BLEND);
    gl.depthMask(false);
    gl.depthRange(1, 1);
    gl.useProgram(progSky);
    scene(progSky);
    gl.uniform3fv(progSky.u('uF'), F);
    gl.uniform3fv(progSky.u('uR'), Rt.map(v => v * th * asp));
    gl.uniform3fv(progSky.u('uU'), Ut.map(v => v * th));
    gl.uniform3fv(progSky.u('uCam'), eye);
    fullscreen();
    gl.depthRange(0, 1);
    gl.depthMask(true);
    gl.enable(gl.BLEND);   /* брызги смешиваются, как и прежде после воды (blendFunc не менялся) */
  }

  /* 4. туман брызг: объёмные шлейфы, луч в половинном разрешении, затем наложение на кадр.
     По ползунку «Брызги»; под водой не рисуется. */
  if (P.sprayAmt > 0 && (!under || nearSurf)){
    fogTarget(W, H);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fogFB);
    gl.viewport(0, 0, fogW, fogH);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(false);
    gl.useProgram(progFog);
    scene(progFog);
    gl.uniform3fv(progFog.u('uF'), F);
    gl.uniform3fv(progFog.u('uR'), Rt.map(v => v * th * asp));
    gl.uniform3fv(progFog.u('uU'), Ut.map(v => v * th));
    gl.uniform3fv(progFog.u('uCam'), eye);
    bindTex(progFog, 'uDisp1', cascades[0].disp, 0);
    bindTex(progFog, 'uDisp2', cascades[1].disp, 1);
    bindTex(progFog, 'uPlume', plumeTex[plumeCur], 2);
    gl.uniform1f(progFog.u('uPlumeManual'), plumeManualU);
    gl.uniform1f(progFog.u('uPlumeEnc'), plumeEncU);
    gl.uniform1f(progFog.u('uL1'), L1);
    gl.uniform1f(progFog.u('uL2'), L2);
    gl.uniform1f(progFog.u('uHs'), hs);
    gl.uniform1f(progFog.u('uJit'), frameNo % 4096);
    gl.uniform1f(progFog.u('uWindSpd'), P.U);
    fullscreen();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);              /* предумноженная альфа */
    gl.useProgram(progFogComp);
    bindTex(progFogComp, 'uFog', fogTex, 0);
    fullscreen();
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);        /* как прежде */
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
  }

  gl.bindVertexArray(null);

  frames++;
  if (now - fpsT > 500){
    fpsEl.textContent = Math.round(frames * 1000 / (now - fpsT)) + ' FPS';
    frames = 0; fpsT = now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
