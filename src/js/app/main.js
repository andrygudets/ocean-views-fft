/* Цикл кадра: симуляция, камера, небо, дно, вода, брызги. */
let last = performance.now(), t0 = last, frames = 0, fpsT = last;
const fpsEl = document.getElementById('fps');

let probeEye = [0, 100, 0];   /* камера прошлого кадра: над ней зонд ищет высоту поверхности (начало — высоко над водой) */
let radPhi = Math.PI;   /* полуширина сетки по азимуту в последнем кадре, рад: для строки состояния */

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
  frameNo++;

  const bottom = ui.bottom.checked ? 1 : 0;
  const wire = ui.wire.checked;   /* режим сетки */
  const P = {
    U: parseFloat(ui.amp.value),
    F: parseFloat(ui.fetch.value) * 1000,
    chop: parseFloat(ui.chop.value),
    wind: ui.wind.value * Math.PI / 180,
    foam: parseFloat(ui.foam.value),
    brk: parseFloat(ui.brk.value),
    depth: bottom ? 35 : 2000,
  };
  const storm = parseFloat(ui.cloud.value);   /* облачность — отдельно от ветра */
  /* дно на -35 м; при волнах выше ~20 м опускается, чтобы впадины не доставали до песка (hs — с прошлого кадра) */
  const floorDrop = Math.max(0, 1.3 * hs - 26);
  const fog = parseFloat(ui.fog.value);
  const mistAmt = parseFloat(ui.mist.value) * smooth(12, 30, P.U);   /* водяная пыль — только при сильном ветре */

  simulate(time, dt, P);
  probeSurface(probeEye, time);   /* камера этого кадра ещё не известна: зонд берёт прошлую */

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

  /* брызги: частицы рождаются в секторе воды, который видит камера */
  {
    let ux = Fw[0], uz = Fw[2];
    if (Math.hypot(ux, uz) < 0.05){ ux = Up[0]; uz = Up[2]; }   /* взгляд прямо вниз: ось сектора — верх кадра */
    const ul = Math.hypot(ux, uz) || 1;
    ux /= ul; uz /= ul;
    const h = Math.max(eye[1], 0), back = Math.min(h, 40);
    /* dTop — расстояние по горизонтали от глаза до самой дальней видимой воды вдоль оси взгляда
       (верхний край кадра под горизонтом; бесконечность, если горизонт в кадре). Радиус сектора
       обрезается по нему, чтобы частицы не рождались за краем кадра: при взгляде круто вниз вода
       кончается в нескольких десятках метров. Радиус считается от вершины, она на back позади глаза;
       запас 15 % и 5 м. */
    const down = Math.asin(Math.max(-1, Math.min(1, -Fw[1])));   /* насколько ось взгляда ниже горизонта, рад */
    const a = down - fov / 2;                                    /* угол верхнего края кадра под горизонтом */
    const dTop = a > 0.02 ? h / Math.tan(a) : Infinity;
    const rH = Math.min(180, Math.max(80, 4 * h + 80));
    /* видимый сектор */
    const ox = eye[0] - ux * back, oz = eye[2] - uz * back;   /* вершина позади камеры: вода под ней тоже покрыта */
    const dir = Math.atan2(uz, ux);
    const span = Math.min(2 * Math.atan(Math.tan(fov / 2) * asp) + 0.35, 2.6);
    const r = Math.min(rH, (dTop + back) * 1.15 + 5);
    /* Сектор продлён против ветра: частицы сносит ветром за время жизни (0,8–2,4 с), и брызги,
       которые должны влететь в кадр, рождаются на гребнях с наветренной стороны, вне видимого сектора.
       drift — снос за жизнь частицы, м: вершина уходит против ветра на половину, радиус растёт на другую
       половину; угол немного шире, чтобы сдвиг вершины вбок не срезал край видимого сектора у вершины. */
    const drift = Math.min(1.2 * P.U, 40);
    const wx = Math.cos(P.wind), wz = Math.sin(P.wind);
    updateSpray(dt, P, {
      ox: ox - wx * drift / 2, oz: oz - wz * drift / 2,
      dir,
      span: Math.min(span + 0.25, 3.0),
      r: r + drift / 2,
    });
  }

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

  function scene(p){
    gl.uniform1f(p.u('uTime'), time);
    gl.uniform1f(p.u('uWindAng'), P.wind);
    gl.uniform1f(p.u('uStorm'), storm);
    gl.uniform1f(p.u('uFog'), fog);
    gl.uniform1f(p.u('uMist'), mistAmt);
    gl.uniform1f(p.u('uBottom'), bottom);
    gl.uniform1f(p.u('uFloorDrop'), floorDrop);
    gl.uniform3fv(p.u('uSun'), sun);
    gl.uniform1f(p.u('uUnder'), under ? 1 : 0);
    gl.uniform1f(p.u('uCamDepth'), camDepth);
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, W, H);
  gl.depthMask(true);
  if (wire) gl.clearColor(0.02, 0.03, 0.05, 1); else gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  /* 1. небо */
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  if (!wire){
    gl.useProgram(progSky);
    scene(progSky);
    gl.uniform3fv(progSky.u('uF'), F);
    gl.uniform3fv(progSky.u('uR'), Rt.map(v => v * th * asp));
    gl.uniform3fv(progSky.u('uU'), Ut.map(v => v * th));
    gl.uniform3fv(progSky.u('uCam'), eye);
    fullscreen();
  }

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);

  /* 2. дно: над водой — сетка только в режиме сетки (в обычном режиме цвет дна считает шейдер воды);
     под водой дно видно прямо, рисуется и в обычном режиме, со своей подгонкой сетки: камера на высоте
     над плоскостью дна (-35 - floorDrop, гряды до 5 м), не отражённая */
  if (bottom && (wire || under)){
    gl.useProgram(progFloor);
    scene(progFloor);
    gl.uniformMatrix4fv(progFloor.u('uVP'), false, VP);
    gl.uniform3fv(progFloor.u('uCam'), eye);
    bindTex(progFloor, 'uNrm1', cascades[0].nrm, 0);   /* наклоны волн: по ним считается свет на дне */
    bindTex(progFloor, 'uNrm2', cascades[1].nrm, 1);
    gl.uniform1f(progFloor.u('uL1'), L1);
    gl.uniform1f(progFloor.u('uL2'), L2);
    gl.uniform1f(progFloor.u('uWire'), wire ? 1 : 0);
    const floorFp = under ? radFootprint([eye[0], eye[1] + 35 + floorDrop - 5, eye[2]], Fw, Rt, Ut, fov, asp, 2) : radFp;
    radUniforms(progFloor, floorFp);
    drawRad(wire);
  }

  /* 3. вода */
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.useProgram(progWater);
  scene(progWater);
  bindTex(progWater, 'uDisp1', cascades[0].disp, 0);
  bindTex(progWater, 'uNrm1',  cascades[0].nrm,  1);
  bindTex(progWater, 'uFoamTex', foamTex[foamCur], 2);
  bindTex(progWater, 'uDisp2', cascades[1].disp, 3);
  bindTex(progWater, 'uNrm2',  cascades[1].nrm,  4);
  gl.uniformMatrix4fv(progWater.u('uVP'), false, VP);
  gl.uniform1f(progWater.u('uL1'), L1);
  gl.uniform1f(progWater.u('uL2'), L2);
  gl.uniform1f(progWater.u('uJFoam'), jFoam);
  gl.uniform1f(progWater.u('uFoamK'), P.foam > 0 ? 1 : 0);   /* площадь задаёт порог, яркость не режем */
  gl.uniform1f(progWater.u('uHs'), hs);
  gl.uniform1f(progWater.u('uJBreak'), jBreak);
  gl.uniform1f(progWater.u('uBreak'), P.brk);
  gl.uniform1f(progWater.u('uTex'), parseFloat(ui.ftex.value));
  gl.uniform1f(progWater.u('uRipple'), parseFloat(ui.rip.value) * smooth(1, 10, P.U));   /* в штиль ряби нет, с 10 м/с — в полную силу */
  gl.uniform3fv(progWater.u('uCam'), eye);
  gl.uniform1f(progWater.u('uWire'), wire ? 1 : 0);
  radUniforms(progWater, radFp);
  drawRad(wire);

  /* 4. брызги (под водой не рисуются; обновление идёт всегда) */
  if (P.foam > 0.001 && !under){
    gl.useProgram(progPart);
    gl.uniformMatrix4fv(progPart.u('uVP'), false, VP);
    gl.uniform3fv(progPart.u('uCam'), eye);
    gl.uniform1f(progPart.u('uPx'), H / (2 * th));
    gl.uniform1f(progPart.u('uBright'), (0.5 + 0.9 * Math.min(1, Math.max(0, sun[1] + 0.2))) * (1 - 0.55 * storm));
    gl.uniform1f(progPart.u('uMaxPt'), POINT_MAX);
    gl.uniform1f(progPart.u('uAspect'), asp);
    gl.uniform1f(progPart.u('uVH'), H);
    gl.depthMask(false);
    gl.bindVertexArray(pvao[pcur]);
    if (mistAmt > 0.001){
      /* облака водяной пыли: те же частицы, в 7 раз крупнее, почти прозрачные, мягкий край */
      gl.uniform1f(progPart.u('uSizeK'), 7.0);
      gl.uniform1f(progPart.u('uAlphaK'), 0.10 * mistAmt);
      gl.uniform1f(progPart.u('uSoft'), 2.0);
      gl.uniform1f(progPart.u('uDetail'), 0.0);
      gl.drawArrays(gl.POINTS, 0, NP);
    }
    gl.uniform1f(progPart.u('uSizeK'), 1.0);
    gl.uniform1f(progPart.u('uAlphaK'), 1.0);
    gl.uniform1f(progPart.u('uSoft'), 1.0);
    gl.uniform1f(progPart.u('uDetail'), 1.0);   /* вблизи частица распадается на капли */
    gl.drawArrays(gl.POINTS, 0, NP);
    gl.depthMask(true);
  }
  gl.bindVertexArray(null);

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
requestAnimationFrame(frame);
