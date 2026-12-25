/* The frame loop (app layer): parameters from the panel, camera and boat, the simulation step, the scene.
   Only this layer and the panel (controls.js) know about the page: document, canvas, requestAnimationFrame. */
let last = performance.now(), t0 = last, frames = 0, fpsT = last;
const fpsEl = document.getElementById('fps');
let probeOff = [0, 100, 0];   /* the camera of the previous frame relative to the point it circles: above it the probe looks for the
                                surface height (it starts high above the water) */
const PROBE_LEAD = 0.05;      /* answers of the probes come 1–3 frames later: they are asked for the place the camera reaches by then, s */

/* The journey: the point the camera circles, or the rest point of the boat, m, and its velocity, m/s; in the world, double precision */
const trip = { x: 0, z: 0, vx: 0, vz: 0 };
/* One frame of it: the velocity goes to (tx, tz), m/s, at the rate k, 1/s; dt — real time, s */
function travel(tx, tz, k, dt){
  const w = trip, f = 1 - Math.exp(-k * dt);
  w.vx += (tx - w.vx) * f; w.vz += (tz - w.vz) * f;
  if (tx === 0 && tz === 0 && Math.hypot(w.vx, w.vz) < 0.01) w.vx = w.vz = 0;
  w.x += w.vx * dt; w.z += w.vz * dt;
  ocean.place(w.x, w.z, w.vx, w.vz);
}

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

/* On pause a frame is drawn only when something in it changed: the camera, a setting, the window. After a change a few frames more, until the readbacks
   (water height above the camera, floor under it) have arrived. The world is simulated again only after a change of a setting */
const SETTLE = 10;
const still = { view: '', world: '', viewN: 0, worldN: 0, moved: false };   /* moved — the camera has travelled since the pause */
/* Names over the pictures of the debug view */
const dbgBox = document.getElementById('dbg');
let dbgWas = '', dbgAt = 0, dbgNames = [], dbgBig = '', dbgDown = null;
/* A click on a picture enlarges it, a second one returns it; a drag still turns the camera */
canvas.addEventListener('pointerdown', e => { dbgDown = e.button === 0 ? [e.clientX, e.clientY] : null; });
canvas.addEventListener('pointerup', e => {
  if (!dbgDown || Math.hypot(e.clientX - dbgDown[0], e.clientY - dbgDown[1]) > 4) return;
  const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  const q = dbgNames.find(q => q.id && x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h);
  if (q){ dbgBig = q.id === dbgBig ? '' : q.id; dbgAt = -1e9; }
});
function debugNames(names){
  dbgNames = names || [];
  const s = names ? JSON.stringify(names) : '', now = performance.now();
  if (s === dbgWas || (names && dbgWas !== '' && now - dbgAt < 500)) return;   /* twice a second: the times change in every frame */
  dbgWas = s; dbgAt = now;
  dbgBox.replaceChildren(...(names || []).map(q => {
    const e = document.createElement('span');
    e.textContent = q.time ? q.text + '\n' + q.time : q.text; e.style.left = 100 * q.x + '%'; e.style.top = 100 * q.y + '%';
    if (q.w) e.style.maxWidth = 100 * q.w + '%';
    return e;
  }));
}
function stillStep(P, W, H){
  if (trip.vx !== 0 || trip.vz !== 0) still.moved = true;
  const set = JSON.stringify(P);
  const view = set + JSON.stringify([W, H, cam, boatCam, ui.boat.checked, trip,
    still.moved ? [boat.x, boat.y, boat.z, boat.sx, boat.sz].map(v => v.toFixed(2)) : 0]);   /* until the boat has settled on the wave it came to */
  if (still.world !== '' && set !== still.world) still.worldN = 3;   /* the floor drop takes Hs of the previous step */
  if (view !== still.view) still.viewN = SETTLE;
  still.world = set; still.view = view;
  still.worldN--;
  return still.viewN-- > 0;
}

function frame(now){
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const W = Math.floor(canvas.clientWidth * dpr), H = Math.floor(canvas.clientHeight * dpr);
  if (canvas.width !== W || canvas.height !== H){ canvas.width = W; canvas.height = H; }

  /* On pause the world gets a zero step and its time stands still; the camera moves on in real time */
  const real = Math.max(0, now - last), dtCam = Math.min(0.05, real / 1000), dt = paused ? 0 : dtCam;
  if (paused) t0 += real;
  last = now;
  if (ui.auto.checked) clockStep(dt);
  const time = (now - t0) / 1000;

  travel(...moveWish(), ui.boat.checked ? 1 : 4, dtCam);   /* the boat gains and loses speed slowly */

  const P = ocean.params(readSettings(), { wire: ui.wire.checked, debug: ui.debug.checked, debugBig: dbgBig });
  if (paused){
    if (fpsT !== 0){ fpsEl.textContent = L('paused', 'пауза'); fpsT = 0; }
    if (!stillStep(P, W, H)){ requestAnimationFrame(frame); return; }
  } else if (still.view !== ''){
    still.view = still.world = ''; still.viewN = still.worldN = 0; still.moved = false; frames = 0; fpsT = now;
  }
  /* The place in local coordinates; (lx, lz) — how far it goes until the answers of the probes come */
  const px = trip.x - ocean.origin.ox, pz = trip.z - ocean.origin.oz, lx = trip.vx * PROBE_LEAD, lz = trip.vz * PROBE_LEAD;
  /* this frame's camera is not known yet: the probe takes the previous one, moved on */
  ocean.update(time, dt, P, [px, pz], [px + probeOff[0] + lx, probeOff[1], pz + probeOff[2] + lz], paused && still.worldN < 0);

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
  const dtB = paused && still.moved ? dtCam : dt;   /* on pause the boat still settles on the wave it has come to */
  const spring = (k, u, c, w) => {
    const a = w * w * (c - boat[k]) - 2 * w * boat[u];
    boat[u] += a * dtB;
    boat[k] += boat[u] * dtB;
  };
  spring('x',  'ux',  boat.tx  + boat.vx  * ahead, 2.5);
  spring('y',  'uy',  boat.ty  + boat.vy  * ahead, 4.0);   /* vertical heave */
  spring('z',  'uz',  boat.tz  + boat.vz  * ahead, 2.5);
  spring('sx', 'usx', boat.tsx + boat.vsx * ahead, 2.5);
  spring('sz', 'usz', boat.tsz + boat.vsz * ahead, 2.5);

  const fov = 60 * Math.PI / 180, near = 0.1, far = 4000;   /* m */
  let eye, Fw, Up, sway = [0, 0, 0];
  if (ui.boat.checked){
    /* the eyes at height eyeH above the water along the normal; the horizon tilts with the roll */
    const n = norm([-boat.sx, 1, -boat.sz]);
    eye = [px + boat.x + n[0] * boatCam.eyeH, boat.y + n[1] * boatCam.eyeH, pz + boat.z + n[2] * boatCam.eyeH];
    const look = [Math.cos(boatCam.pitch) * Math.sin(boatCam.yaw),
                  Math.sin(boatCam.pitch),
                  Math.cos(boatCam.pitch) * Math.cos(boatCam.yaw)];
    Fw = norm(tiltToNormal(look, n));
    Up = n;
  } else {
    /* orbit around the point (px, pz), not lower than 0.5 m above the mean level */
    const hMin = 0.5;
    /* Zoomed in past the nearest distance the centre sinks, down to SINK_MAX; under water the camera turns freely, up as well. w — how far it is from
       the usual orbit to that: the limit of the pitch and the pull of the waves grow over the first 2 m, so there is no jump on the way */
    cam.sink += (cam.sinkTo - cam.sink) * (1 - Math.exp(-6 * dtCam));
    if (Math.abs(cam.sinkTo - cam.sink) < 1e-3) cam.sink = cam.sinkTo;
    const w = smooth(0, 2, cam.sink), pMin = Math.asin(Math.min(0.95, hMin / cam.dist));
    cam.pitch = Math.min(1.5, Math.max(pMin + (-1.5 - pMin) * w, cam.pitch));
    eye = [px + cam.dist * Math.cos(cam.pitch) * Math.sin(cam.yaw),
           cam.dist * Math.sin(cam.pitch),
           pz + cam.dist * Math.cos(cam.pitch) * Math.cos(cam.yaw)];
    Fw = norm(sub([px, 0, pz], eye));
    if (cam.sink > 0){
      eye[1] = Math.max(eye[1] - cam.sink, -SINK_MAX);
      const c = waterCarry(Math.max(-eye[1], 0));
      sway = c.sway.map(v => v * w);
      eye = eye.map((v, i) => v + c.cam[i] * w);
    }
    Up = [0, 1, 0];
  }
  /* no camera ever goes under the floor */
  eye[1] = Math.max(eye[1], ocean.floorLimit(P, eye[0] + lx, eye[2] + lz));
  probeOff = [eye[0] - px, eye[1], eye[2] - pz];

  const camera = lookAt(eye, eye.map((v, i) => v + Fw[i]), Up);
  debugNames(ocean.draw(ocean.view(perspective(fov, W / H, near, far), camera, W, H, sway), P, time).names);

  frames++;
  if (!paused && now - fpsT > 500){
    fpsEl.textContent = Math.round(frames * 1000 / (now - fpsT)) + ' FPS';
    frames = 0; fpsT = now;
  }
  loading.frame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
