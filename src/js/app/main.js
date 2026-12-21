/* Цикл кадра (слой app): параметры из панели, камера и лодка, шаг симуляции, сцена. Только этот слой
   и панель (controls.js) знают о странице: document, холст, requestAnimationFrame. */
let last = performance.now(), t0 = last, frames = 0, fpsT = last;
const fpsEl = document.getElementById('fps');
let probeEye = [0, 100, 0];   /* камера прошлого кадра: над ней зонд ищет высоту поверхности (начало — высоко над водой) */

/* Лодка: цель — замер поверхности под ней (ocean.takeSample), положение — пружины сглаживания (инерция корпуса). */
const boat = { ready: false, x: 0, y: 0, z: 0, sx: 0, sz: 0, tx: 0, ty: 0, tz: 0, tsx: 0, tsz: 0,
               vx: 0, vy: 0, vz: 0, vsx: 0, vsz: 0,   /* скорости целей по последним двум замерам, 1/с */
               ux: 0, uy: 0, uz: 0, usx: 0, usz: 0,   /* скорости пружин сглаживания, 1/с */
               tRead: 0 };                            /* время запроса последнего свежего замера, с */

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

  const P = readParams();
  const env = sceneEnv(P, time);   /* до шага симуляции: опускание дна — по Hs прошлого кадра */
  ocean.update(time, dt, P, probeEye);   /* камера этого кадра ещё не известна: зонд берёт прошлую */

  /* лодка: принимаем свежий замер поверхности и сглаживаем (инерция корпуса) */
  /* Замер приходит не каждый кадр: между замерами цель продолжает движение с последней скоростью,
     не дальше чем на 0,15 с вперёд, — без ступенек на кадрах со свежим замером. Время замера — время
     его запроса, а не кадра, в котором он прочитан: задержка чтения 1–3 кадра и плавает. */
  const smp = ocean.takeSample();
  if (smp){
    const gap = smp.time - boat.tRead;
    if (boat.ready && gap > 0 && gap <= 0.5){
      boat.vx = (smp.x - boat.tx) / gap; boat.vy = (smp.y - boat.ty) / gap; boat.vz = (smp.z - boat.tz) / gap;
      boat.vsx = (smp.sx - boat.tsx) / gap; boat.vsz = (smp.sz - boat.tsz) / gap;
    } else {
      boat.vx = boat.vy = boat.vz = boat.vsx = boat.vsz = 0;
    }
    boat.tRead = smp.time;
    boat.tx = smp.x; boat.ty = smp.y; boat.tz = smp.z;
    boat.tsx = smp.sx; boat.tsz = smp.sz;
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

  const fov = 60 * Math.PI / 180;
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
  probeEye = eye;

  renderScene(sceneView(eye, Fw, Up, fov, W, H), env, P, time);

  frames++;
  if (now - fpsT > 500){
    fpsEl.textContent = Math.round(frames * 1000 / (now - fpsT)) + ' FPS';
    frames = 0; fpsT = now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
