/* The frame loop (app layer): parameters from the panel, camera and boat, the simulation step, the scene.
   Only this layer and the panel (controls.js) know about the page: document, canvas, requestAnimationFrame. */
let last = performance.now(), t0 = last, frames = 0, fpsT = last;
const fpsEl = document.getElementById('fps');
let probeEye = [0, 100, 0];   /* the camera of the previous frame: above it the probe looks for the surface
                                height (it starts high above the water) */

/* Boat: the target is the surface sample under it (ocean.takeSample), the position is smoothing springs (hull inertia). */
const boat = { ready: false, x: 0, y: 0, z: 0, sx: 0, sz: 0, tx: 0, ty: 0, tz: 0, tsx: 0, tsz: 0,
               vx: 0, vy: 0, vz: 0, vsx: 0, vsz: 0,   /* target velocities from the last two samples, 1/s */
               ux: 0, uy: 0, uz: 0, usx: 0, usz: 0,   /* velocities of the smoothing springs, 1/s */
               tRead: 0 };                            /* request time of the last fresh sample, s */

/* What the waves do to a camera at depth d, m: the depth is counted from the water, the waves carry the camera less than the water around it. The orbits of
   the waves fade with depth as exp(−k·d), k — for a wave 25 times longer than it is high. sway — shift of the water, cam — of the camera, m */
function waterCarry(d){
  const e = Math.exp(-0.25 / Math.max(ocean.hs, 0.1) * d), f = e + 0.7 * (1 - e);   /* near the surface with it: the camera does not come out in a trough */
  const sway = [boat.x * e, boat.y * e, boat.z * e];
  return { sway, cam: sway.map(v => v * f) };
}

function frame(now){
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const W = Math.floor(canvas.clientWidth * dpr), H = Math.floor(canvas.clientHeight * dpr);
  if (canvas.width !== W || canvas.height !== H){ canvas.width = W; canvas.height = H; }

  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
  if (ui.auto.checked) clockStep(dt);
  const time = (now - t0) / 1000;

  const P = readParams();
  const env = sceneEnv(P, time);   /* before the simulation step: the floor drop uses the Hs of the previous frame */
  ocean.update(time, dt, P, probeEye);   /* this frame's camera is not known yet: the probe takes the previous one */

  /* boat: accept a fresh surface sample and smooth it (hull inertia) */
  /* The sample does not arrive every frame: between samples the target keeps moving at the last velocity,
     no further than 0.15 s ahead, — with no steps on the frames that carry a fresh sample. The sample time is
     the time of its request, not of the frame it was read in: the read delay is 1–3 frames and varies. */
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
  const ahead = Math.min(time - boat.tRead, 0.15);   /* how far to continue the target after the sample, s */
  /* A critically damped spring per channel: a jump of the target becomes a smooth acceleration, like the
     inertia of the hull; first-order smoothing let the kinks through. w is the natural frequency, 1/s. */
  const spring = (k, u, c, w) => {
    const a = w * w * (c - boat[k]) - 2 * w * boat[u];
    boat[u] += a * dt;
    boat[k] += boat[u] * dt;
  };
  spring('x',  'ux',  boat.tx  + boat.vx  * ahead, 2.5);
  spring('y',  'uy',  boat.ty  + boat.vy  * ahead, 4.0);   /* vertical heave */
  spring('z',  'uz',  boat.tz  + boat.vz  * ahead, 2.5);
  spring('sx', 'usx', boat.tsx + boat.vsx * ahead, 2.5);
  spring('sz', 'usz', boat.tsz + boat.vsz * ahead, 2.5);

  const fov = 60 * Math.PI / 180;
  let eye, Fw, Up, sway = [0, 0, 0];
  if (ui.boat.checked){
    /* the eyes at height eyeH above the water along the normal; the horizon tilts with the roll */
    const n = norm([-boat.sx, 1, -boat.sz]);
    eye = [boat.x + n[0] * boatCam.eyeH, boat.y + n[1] * boatCam.eyeH, boat.z + n[2] * boatCam.eyeH];
    const look = [Math.cos(boatCam.pitch) * Math.sin(boatCam.yaw),
                  Math.sin(boatCam.pitch),
                  Math.cos(boatCam.pitch) * Math.cos(boatCam.yaw)];
    Fw = norm(tiltToNormal(look, n));
    Up = n;
  } else {
    /* orbit around the origin, not lower than 0.5 m above the mean level */
    const hMin = 0.5;
    /* Zoomed in past the nearest distance the centre sinks, down to SINK_MAX; under water the camera turns freely, up as well. w — how far it is from
       the usual orbit to that: the limit of the pitch and the pull of the waves grow over the first 2 m, so there is no jump on the way */
    cam.sink += (cam.sinkTo - cam.sink) * (1 - Math.exp(-6 * dt));
    if (Math.abs(cam.sinkTo - cam.sink) < 1e-3) cam.sink = cam.sinkTo;
    const w = smooth(0, 2, cam.sink), pMin = Math.asin(Math.min(0.95, hMin / cam.dist));
    cam.pitch = Math.min(1.5, Math.max(pMin + (-1.5 - pMin) * w, cam.pitch));
    eye = [cam.dist * Math.cos(cam.pitch) * Math.sin(cam.yaw),
           cam.dist * Math.sin(cam.pitch),
           cam.dist * Math.cos(cam.pitch) * Math.cos(cam.yaw)];
    Fw = norm(sub([0, 0, 0], eye));
    if (cam.sink > 0){
      eye[1] = Math.max(eye[1] - cam.sink, -SINK_MAX);
      const c = waterCarry(Math.max(-eye[1], 0));
      sway = c.sway.map(v => v * w);
      eye = eye.map((v, i) => v + c.cam[i] * w);
    }
    Up = [0, 1, 0];
  }
  /* no camera ever goes under the floor */
  if (P.bottom) eye[1] = Math.max(eye[1], -P.depth + floorUnder(eye[0], eye[2], SEAS[P.sea].floor) + FLOOR_CLEAR);
  probeEye = eye;

  const view = sceneView(eye, Fw, Up, fov, W, H);
  view.sway = sway;
  renderScene(view, env, P, time);

  frames++;
  if (now - fpsT > 500){
    fpsEl.textContent = Math.round(frames * 1000 / (now - fpsT)) + ' FPS';
    frames = 0; fpsT = now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
