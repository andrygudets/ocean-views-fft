/* Цикл кадра: симуляция, камера, небо, дно, вода, брызги. */
let last = performance.now(), t0 = last, frames = 0, fpsT = last;
const fpsEl = document.getElementById('fps');

/* Режим сетки: сначала рисуется только глубина (дальние линии не просвечивают сквозь ближние гребни), затем линии.
   Вызывается после установки uniform'ов программы. */
function drawGridWire(){
  gl.bindVertexArray(gridVAO);
  gl.colorMask(false, false, false, false);
  gl.enable(gl.POLYGON_OFFSET_FILL);
  gl.polygonOffset(1, 1);
  gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
  gl.colorMask(true, true, true, true);
  gl.disable(gl.POLYGON_OFFSET_FILL);
  gl.bindVertexArray(gridWireVAO);
  gl.drawElements(gl.LINES, gridWireCount, gl.UNSIGNED_SHORT, 0);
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
  updateSpray(dt, P);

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

  /* 2. дно */
  if (bottom){
    gl.useProgram(progFloor);
    scene(progFloor);
    gl.uniformMatrix4fv(progFloor.u('uVP'), false, VP);
    gl.uniform1f(progFloor.u('uRadius'), GRID_R);
    gl.uniform3fv(progFloor.u('uCam'), eye);
    bindTex(progFloor, 'uNrm1', cascades[0].nrm, 0);   /* наклоны волн: по ним считается свет на дне */
    bindTex(progFloor, 'uNrm2', cascades[1].nrm, 1);
    gl.uniform1f(progFloor.u('uL1'), L1);
    gl.uniform1f(progFloor.u('uL2'), L2);
    gl.uniform1f(progFloor.u('uWire'), wire ? 1 : 0);
    if (wire) drawGridWire();
    else {
      gl.bindVertexArray(gridVAO);
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
    }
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
  gl.uniform1f(progWater.u('uRadius'), GRID_R);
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
  if (wire) drawGridWire();
  else {
    gl.bindVertexArray(gridVAO);
    gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
  }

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
                         ' м · пена ≈ ' + (foamVis * 100).toFixed(1) + ' % площади';
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
