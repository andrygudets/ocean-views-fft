/* Цикл кадра: симуляция, камера, небо, дно, вода, брызги. */
let last = performance.now(), t0 = last, frames = 0, fpsT = last;
const fpsEl = document.getElementById('fps');

let frameNo = 0;
let probeEye = [0, 100, 0];   /* камера прошлого кадра: над ней зонд ищет высоту поверхности (начало — высоко над водой) */
let radPhi = Math.PI;

/* Цель тумана брызг: половина размера холста, RGBA8 с предумноженной альфой; пересоздаётся при смене размера.
   Память: (W/2)*(H/2)*4 байта. */
let fogTex = null, fogW = 0, fogH = 0, fogCompBG = null;
function fogTarget(W, H){
  const w = Math.max(1, W >> 1), h = Math.max(1, H >> 1);
  if (fogTex && w === fogW && h === fogH) return;
  if (fogTex) fogTex.tex.destroy();
  fogTex = makeTex('rgba8unorm', [w, h]);
  /* края кадра не заворачиваются */
  fogCompBG = makeBG(layoutFogComp, [[0, resSamp(samplerClamp)], [1, resTex(fogTex.full)]]);
  fogW = w; fogH = h;
}

/* Буфер глубины под размер холста. */
let depthTex = null, depthView = null, depthW = 0, depthH = 0;
function depthTarget(W, H){
  if (depthTex && W === depthW && H === depthH) return;
  if (depthTex) depthTex.destroy();
  depthTex = device.createTexture({ size: [W, H], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });
  depthView = depthTex.createView();
  depthW = W; depthH = H;
}

/* Общие поля Globals (см. globals.wgsl) для всех проходов сцены. */
function fillCommon(d, o){
  d.fill(0);
  d[0] = o.time; d[1] = o.P.wind; d[2] = o.storm; d[3] = o.bottom ? 1 : 0;
  d[4] = o.fog; d[5] = o.mistAmt; d[6] = o.floorDrop; d[7] = o.under ? 1 : 0;
  d[8] = o.camDepth; d[9] = o.hs; d[10] = o.jBreak; d[11] = o.P.brk;
  d[12] = o.sun[0]; d[13] = o.sun[1]; d[14] = o.sun[2]; d[15] = 0;
  d[16] = o.eye[0]; d[17] = o.eye[1]; d[18] = o.eye[2]; d[19] = 0;
  d.set(o.VP, 20);
  d[48] = L1; d[49] = L2; d[50] = N; d[51] = FOAM_N;
  d[68] = RAD_COLS; d[69] = RAD_ROWS;
}
function fillRad(d, fp){
  d[60] = fp.yaw0; d[61] = fp.phi; d[62] = fp.psiLo; d[63] = fp.psiHi;
  d[64] = fp.hm; d[65] = fp.ax; d[66] = fp.az; d[67] = 0;
}
function fillView(d, F, Rt, Ut, th, asp){
  d[36] = F[0]; d[37] = F[1]; d[38] = F[2]; d[39] = 0;
  d[40] = Rt[0] * th * asp; d[41] = Rt[1] * th * asp; d[42] = Rt[2] * th * asp; d[43] = 0;
  d[44] = Ut[0] * th; d[45] = Ut[1] * th; d[46] = Ut[2] * th; d[47] = 0;
}

/* Радиальная сетка: обычный треугольный проход или в режиме сетки — сначала глубина
   (маска цвета 0, смещение глубины), затем цветные линии (дальние линии не просвечивают сквозь ближние гребни). */
function drawMesh(pass, wire, pNorm, pWire, pDepth, g0, g1){
  if (!wire){
    pass.setPipeline(pNorm);
    setGroups(pass, [g0, g1]);
    pass.setVertexBuffer(0, radBuf);
    pass.setIndexBuffer(radTriBuf, 'uint32');
    pass.drawIndexed(radTriCount);
    return;
  }
  pass.setPipeline(pDepth);
  setGroups(pass, [g0, g1]);
  pass.setVertexBuffer(0, radBuf);
  pass.setIndexBuffer(radTriBuf, 'uint32');
  pass.drawIndexed(radTriCount);
  pass.setPipeline(pWire);
  setGroups(pass, [g0, g1]);
  pass.setIndexBuffer(radWireBuf, 'uint32');
  pass.drawIndexed(radWireCount);
}

function frame(now){
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const W = Math.max(1, Math.floor(canvas.clientWidth * dpr)), H = Math.max(1, Math.floor(canvas.clientHeight * dpr));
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
    sprayOn: ui.spray.checked,                    /* выключатель брызг: ни шлейфов, ни тумана */
    sprayAmt: parseFloat(ui.sprayAmt.value),      /* количество брызг; 0 — брызг нет */
    brk: parseFloat(ui.brk.value),
    depth: bottom ? 35 : 2000,
  };
  const storm = parseFloat(ui.cloud.value);   /* облачность — отдельно от ветра */
  /* дно на -35 м; при волнах выше ~20 м опускается, чтобы впадины не доставали до песка (hs — с прошлого кадра) */
  const floorDrop = Math.max(0, 1.3 * hs - 26);
  const fog = parseFloat(ui.fog.value);
  const mistAmt = parseFloat(ui.mist.value) * smooth(12, 30, P.U);   /* водяная пыль — только при сильном ветре */

  const enc = device.createCommandEncoder();
  simulate(enc, time, dt, P);
  probeSurface(enc, probeEye, time);   /* камера этого кадра ещё не известна: зонд берёт прошлую */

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
  const VP = mul(perspective(fov, asp, 0.1, 4000),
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
  const radFp = under ? radFootprint(mir(eye), mir(Fw), mir(Rt), mir(Ut), fov, asp, amp)
                      : radFootprint(eye, Fw, Rt, Ut, fov, asp, amp);
  radPhi = radFp.phi;

  /* Общие параметры сцены для заполнения буферов Globals. */
  const so = { time, P, storm, fog, mistAmt, bottom, floorDrop, under, camDepth,
               hs, jBreak, sun, eye, VP };

  depthTarget(W, H);
  const view = gpuCtx.getCurrentTexture().createView();
  const clearCol = wire ? { r: 0.02, g: 0.03, b: 0.05, a: 1 } : { r: 0, g: 0, b: 0, a: 1 };
  const pass = beginPass(enc, [view], { loadOp: 'clear', clearValue: clearCol,
                                        depthView, depthClear: 1.0 });

  /* 1. дно: над водой — сетка только в режиме сетки (в обычном режиме цвет дна считает шейдер воды);
     под водой дно видно прямо, рисуется и в обычном режиме, со своей подгонкой сетки: камера на высоте
     над плоскостью дна (-35 - floorDrop, гряды до 5 м), не отражённая */
  if (bottom && (wire || under)){
    fillCommon(floorData, so);
    floorData[55] = wire ? 1 : 0;
    const floorFp = under ? radFootprint([eye[0], eye[1] + 35 + floorDrop - 5, eye[2]], Fw, Rt, Ut, fov, asp, 2) : radFp;
    fillRad(floorData, floorFp);
    device.queue.writeBuffer(floorBuf, 0, floorData);
    drawMesh(pass, wire, progFloor, progFloorWire, progFloorDepth, floorG0, floorG1);
  }

  /* 2. вода */
  fillCommon(waterData, so);
  waterData[52] = P.foam > 0 ? 1 : 0;   /* площадь задаёт порог, яркость не режем */
  waterData[53] = parseFloat(ui.ftex.value);
  waterData[54] = parseFloat(ui.rip.value) * smooth(1, 10, P.U);   /* в штиль ряби нет, с 10 м/с — в полную силу */
  waterData[55] = wire ? 1 : 0;
  fillRad(waterData, radFp);
  device.queue.writeBuffer(waterBuf, 0, waterData);
  drawMesh(pass, wire, progWater, progWaterWire, progWaterDepth, waterG0, waterG1[foamCur]);

  /* 3. небо — после воды и дна: рисуется только там, где ничего не нарисовано (глубина после очистки 1).
     vsFar ставит каждый фрагмент неба на дальнюю плоскость (z = w), LEQUAL пропускает его только
     поверх очищенной глубины; запись глубины выключена. Небо больше не закрашивается водой зря. */
  if (!wire){
    fillCommon(skyData, so);
    fillView(skyData, F, Rt, Ut, th, asp);
    device.queue.writeBuffer(skyBuf, 0, skyData);
    fullscreen(pass, progSky, [skyG0, skyG1]);
  }
  pass.end();

  /* 4. туман брызг: объёмные шлейфы, луч в половинном разрешении, затем наложение на кадр.
     По выключателю и ползунку «Брызги»; под водой не рисуется. */
  if (P.sprayOn && P.sprayAmt > 0 && !under){
    fogTarget(W, H);
    fillCommon(fogData, so);
    fillView(fogData, F, Rt, Ut, th, asp);
    fogData[56] = frameNo % 4096;   /* дрожание шага по кадру */
    fogData[57] = P.U;              /* скорость ветра: снос прядей шума */
    device.queue.writeBuffer(fogBuf, 0, fogData);
    const fpass = beginPass(enc, [fogTex.level[0]], { loadOp: 'load' });
    fullscreen(fpass, progFog, [fogG0, fogG1[plumeCur]]);
    fpass.end();
    const cpass = beginPass(enc, [view], { loadOp: 'load' });   /* предумноженная альфа */
    fullscreen(cpass, progFogComp, [fogCompBG]);
    cpass.end();
  }

  device.queue.submit([enc.finish()]);
  if (probeIssued) finishProbeReadback();

  frames++;
  if (now - fpsT > 500){
    fpsEl.textContent = Math.round(frames * 1000 / (now - fpsT)) + ' FPS';
    frames = 0; fpsT = now;
    const wp = peakOmega(P.U, P.F);
    infoEl.textContent = 'Hs ≈ ' + hs.toFixed(1) + ' м · длина пика ≈ ' + Math.round(2 * Math.PI * G / (wp * wp)) +
                         ' м · пена ≈ ' + (foamVis * 100).toFixed(1) + ' % площади' +
                         ' · сетка: ' + Math.round(RAD_COLS * RAD_ROWS * 2 / 1000) + ' тыс. треугольников, сектор ±' +
                         Math.round(radPhi * 180 / Math.PI) + '°';
  }
  requestAnimationFrame(frame);
}

async function start(){
  await initGPU();
  initTargets();
  initRadial();
  initBoat();
  await initPrograms();
  initBindings();
  last = performance.now(); t0 = last; fpsT = last;
  requestAnimationFrame(frame);
}
start().catch(e => { if (!errBox.textContent) showError(String(e && e.stack || e)); });
