/* Цикл кадра: симуляция, камера, небо, дно, вода, брызги. */
let last = performance.now(), t0 = last, frames = 0, fpsT = last;
const fpsEl = document.getElementById('fps');

let clipStat = { blocks: 0, tris: 0 };   /* сетка воды в последнем кадре: нарисовано блоков и треугольников */

/* uniform'ы уровня сетки-клипмапа lv (из clipCull) для программы p: клетка, центр, камера, сглаживание к следующему уровню */
function clipLevelUniforms(p, lv, eye){
  gl.uniform1f(p.u('uCell'), lv.cell);
  gl.uniform2f(p.u('uCentre'), lv.cx, lv.cz);
  gl.uniform2f(p.u('uCamXZ'), eye[0], eye[2]);
  gl.uniform1f(p.u('uHalf'), CLIP_N / 2);
  gl.uniform1f(p.u('uMorph'), lv.morph);
}

/* Все уровни сетки программой p (uniform'ы программы уже заданы), только видимые блоки.
   Режим сетки: сначала глубина всех уровней (дальние линии не просвечивают сквозь ближние гребни
   и на стыках уровней), затем линии всех уровней. */
function drawClip(p, cull, eye, wire){
  const pass = (lines) => {
    for (const lv of cull.lv){
      clipLevelUniforms(p, lv, eye);
      const runs = lines ? lv.line : lv.tri;
      if (runs.length === 0) continue;
      gl.bindVertexArray(lines ? lv.mesh.wireVAO : lv.mesh.vao);
      for (let k = 0; k < runs.length; k += 2)
        gl.drawElements(lines ? gl.LINES : gl.TRIANGLES, runs[k + 1], gl.UNSIGNED_INT, runs[k] * 4);
    }
  };
  if (!wire){ pass(false); return; }
  gl.colorMask(false, false, false, false);
  gl.enable(gl.POLYGON_OFFSET_FILL);
  gl.polygonOffset(1, 1);
  pass(false);
  gl.colorMask(true, true, true, true);
  gl.disable(gl.POLYGON_OFFSET_FILL);
  pass(true);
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
  probeSurface();

  /* лодка: принимаем свежий замер поверхности и сглаживаем (инерция корпуса) */
  if (probeFresh){
    probeFresh = false;
    boat.tx = probeOut[0]; boat.ty = probeOut[1]; boat.tz = probeOut[2];
    boat.tsx = probeOut[4]; boat.tsz = probeOut[5];
    if (!boat.ready){
      boat.x = boat.tx; boat.y = boat.ty; boat.z = boat.tz; boat.sx = boat.tsx; boat.sz = boat.tsz;
      boat.ready = true;
    }
  }
  const kPos = 1 - Math.exp(-dt / 0.15), kTilt = 1 - Math.exp(-dt / 0.35);
  boat.x += (boat.tx - boat.x) * kPos;
  boat.y += (boat.ty - boat.y) * kPos;
  boat.z += (boat.tz - boat.z) * kPos;
  boat.sx += (boat.tsx - boat.sx) * kTilt;
  boat.sz += (boat.tsz - boat.sz) * kTilt;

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

  function scene(p){
    gl.uniform1f(p.u('uTime'), time);
    gl.uniform1f(p.u('uWindAng'), P.wind);
    gl.uniform1f(p.u('uStorm'), storm);
    gl.uniform1f(p.u('uFog'), fog);
    gl.uniform1f(p.u('uMist'), mistAmt);
    gl.uniform1f(p.u('uBottom'), bottom);
    gl.uniform1f(p.u('uFloorDrop'), floorDrop);
    gl.uniform3fv(p.u('uSun'), sun);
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

  /* отсечение по полю зрения: блоки сетки, видимые в этом кадре; коробка блока с запасом на смещение волнами */
  const planes = clipPlanes(VP);
  const ya = 1.2 * hs + 1.5;
  const waterCull = clipCull(planes, eye, 0.6 * hs + 1, -ya, ya);
  clipStat = waterCull;

  /* 2. дно: сетка только в режиме сетки; в обычном режиме цвет дна считает шейдер воды */
  if (bottom && wire){
    const fy = -35 - floorDrop;
    const floorCull = clipCull(planes, eye, 1, fy - 2, fy + 6);
    gl.useProgram(progFloor);
    scene(progFloor);
    gl.uniformMatrix4fv(progFloor.u('uVP'), false, VP);
    gl.uniform3fv(progFloor.u('uCam'), eye);
    bindTex(progFloor, 'uNrm1', cascades[0].nrm, 0);   /* наклоны волн: по ним считается свет на дне */
    bindTex(progFloor, 'uNrm2', cascades[1].nrm, 1);
    gl.uniform1f(progFloor.u('uL1'), L1);
    gl.uniform1f(progFloor.u('uL2'), L2);
    gl.uniform1f(progFloor.u('uWire'), 1);
    drawClip(progFloor, floorCull, eye, true);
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
  gl.uniform3fv(progWater.u('uCam'), eye);
  gl.uniform1f(progWater.u('uWire'), wire ? 1 : 0);
  drawClip(progWater, waterCull, eye, wire);

  /* 4. брызги */
  if (P.foam > 0.001){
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
                         ' · сетка: ' + clipStat.blocks + ' из ' + clipBlocksAll + ' блоков, ' +
                         Math.round(clipStat.tris / 1000) + ' тыс. треугольников';
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
