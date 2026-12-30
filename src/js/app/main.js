/* The frame loop (app layer): parameters from the panel, camera and boat, the simulation step, the scene.
   Only this layer and the panel (controls.js) know about the page: document, canvas, requestAnimationFrame. */
let last = performance.now(), t0 = last, frames = 0, fpsT = last;
const fpsEl = document.getElementById('fps');
let probeOff = [0, 100, 0];   /* the camera of the previous frame relative to the point it circles: above it the probe looks for the
                                surface height (it starts high above the water) */
const PROBE_LEAD = 0.05;      /* answers of the probes come 1–3 frames later: they are asked for the place the camera reaches by then, s */

/* The journey: the point the camera circles, or the rest point of the boat, m, and the velocity of the eye, m/s; in the world, double precision. goal — where the keys Home and End take the eye: { y — m, on the boat over the water,
   t — for how long already, s }, null — nowhere */
const trip = { x: 0, z: 0, vx: 0, vy: 0, vz: 0, goal: null };
/* One frame of it; dt — real time, s. The boat gains and loses speed slowly */
function travel(dt){
  const w = trip, boat = ui.boat.checked, [tx, ty, tz] = moveWish(), f = 1 - Math.exp(-(boat ? 1 : 4) * dt), asked = tx !== 0 || ty !== 0 || tz !== 0;
  w.vx += (tx - w.vx) * f; w.vz += (tz - w.vz) * f; w.vy += (ty - w.vy) * (1 - Math.exp(-4 * dt));
  if (!asked && Math.hypot(w.vx, w.vy, w.vz) < 0.01) w.vx = w.vy = w.vz = 0;
  if (w.goal && (ty !== 0 || (w.goal.t += dt) > 5)) w.goal = null;   /* also when something lies in the way */
  const rise = (y, [low, high]) => {
    const to = y + w.vy * dt + (w.goal ? (w.goal.y - y) * (1 - Math.exp(-2 * dt)) : 0);
    if (w.goal && Math.abs(w.goal.y - to) < 0.01) w.goal = null;
    if (to < low || to > high) w.vy = 0;
    return Math.min(high, Math.max(low, to));
  };
  if (boat){ w.x += w.vx * dt; w.z += w.vz * dt; boatCam.eyeH = rise(boatCam.eyeH, EYE_H); }
  else if (w.goal || w.vx !== 0 || w.vy !== 0 || w.vz !== 0){
    const [x, y, z] = camEye(), to = rise(y, [CAM_LOW, camTop()]);
    if (asked || w.goal) camTo([x + w.vx * dt, to, z + w.vz * dt]);
    else { w.x += w.vx * dt; w.z += w.vz * dt; cam.y += to - y; }   /* it only slows down: the point goes along */
  }
  ocean.place(w.x, w.z, w.vx, w.vz);
}

/* The camera as a body among the rocks, off the boat: at — where it was in the last frame, in the world, null — not known; lift — how much higher than asked it has come over an obstacle, m: beyond it the camera comes down softly; ground — the lowest height the floor
   has left it in the last frame, m: who lies there holds on, and the waves do not carry the camera; LIE — over how many metres above it they take hold of it again */
const BODY_R = 0.4, LIE = 1, body = { at: null, lift: 0, ground: -Infinity };

/* Boat: the target is the surface sample under it (ocean.takeSample), the position is smoothing springs (hull inertia). */
const boat = { ready: false, x: 0, y: 0, z: 0, sx: 0, sz: 0, tx: 0, ty: 0, tz: 0, tsx: 0, tsz: 0,
               vx: 0, vy: 0, vz: 0, vsx: 0, vsz: 0,   /* target velocities from the last two samples, 1/s */
               ux: 0, uy: 0, uz: 0, usx: 0, usz: 0,   /* velocities of the smoothing springs, 1/s */
               tRead: 0 };                            /* request time of the last fresh sample, s */

/* The water at the same place: its shift by the long and by the short waves, x, y, z of each, m, smoothed by springs too, stiffer ones: to — of the last sample, v — velocity by the last two, u — of the springs */
const orbit = { at: Array(6).fill(0), to: Array(6).fill(0), v: Array(6).fill(0), u: Array(6).fill(0) };

/* What the waves do to a camera at depth d, m: the depth is counted from the water, the waves carry the camera less than the water around it. The long waves reach
   deeper than the short ones (orbitsAt, js/ocean/medium.js). sway — shift of the water, cam — of the camera, m */
function waterCarry(P, d){
  const f = 0.6 + 0.4 * Math.exp(-0.25 / Math.max(ocean.hs, 0.1) * d);   /* near the surface with it: the camera does not come out in a trough */
  const sway = [0, 0, 0];
  ocean.medium.orbits(P).forEach((o, n) => { const [a, b] = o.share(d); [a, b, a].forEach((e, i) => { sway[i] += e * orbit.at[3 * n + i]; }); });
  return { sway, cam: sway.map(v => v * f) };
}

/* On pause a frame is drawn only when something in it changed: the camera, a setting, the window. After a change a few frames more, until the readbacks
   (water height above the camera, floor under it) have arrived, and as long as the cover is up (loading.js). The world is simulated again only after a change of a setting */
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
/* Another sea: the camera and the boat are back where the page begins, and the water has no traces of the sea before */
function startAnew(){
  flight.stop();
  Object.assign(trip, { x: 0, z: 0, vx: 0, vy: 0, vz: 0, goal: null });
  body.at = null; body.lift = 0; body.ground = -Infinity; boat.ready = false; dbgBig = '';
  ocean.restart();
}
function stillStep(P, W, H){
  if (trip.vx !== 0 || trip.vy !== 0 || trip.vz !== 0 || trip.goal) still.moved = true;
  const set = JSON.stringify(P);
  const view = set + JSON.stringify([W, H, cam, boatCam, ui.boat.checked, ui.hints.checked, trip, body.lift.toFixed(2), ocean.eyes.toFixed(2), ocean.eyesHue.map(v => v.toFixed(2)),
    still.moved ? [boat.x, boat.y, boat.z, boat.sx, boat.sz, ...orbit.at].map(v => v.toFixed(2)) : 0]);   /* until the boat has settled on the wave it came to */
  if (still.world !== '' && set !== still.world) still.worldN = 3;   /* the floor drop takes Hs of the previous step */
  if (view !== still.view) still.viewN = SETTLE;
  still.world = set; still.view = view;
  still.worldN--;
  return still.viewN-- > 0;
}

function frame(now){
  if (loading.wait()){   /* another scene is being made: the world stands, the counter of frames begins anew */
    t0 += Math.max(0, now - last); last = now; frames = 0;
    if (fpsT !== 0) fpsT = now;
    requestAnimationFrame(frame); return;
  }
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const W = Math.floor(canvas.clientWidth * dpr), H = Math.floor(canvas.clientHeight * dpr);
  if (canvas.width !== W || canvas.height !== H){ canvas.width = W; canvas.height = H; }

  /* On pause the world gets a zero step and its time stands still; the camera moves on in real time */
  const real = Math.max(0, now - last), dtCam = Math.min(0.05, real / 1000), dt = paused ? 0 : dtCam;
  if (paused) t0 += real;
  last = now;
  if (ui.auto.checked) clockStep(dt);
  const time = (now - t0) / 1000;

  if (!flight.step(dtCam)) travel(dtCam);

  const P = ocean.params(readSettings(), { wire: ui.wire.checked, debug: ui.debug.checked, debugBig: dbgBig });
  if (paused){
    if (fpsT !== 0){ fpsEl.textContent = L('paused', 'пауза'); fpsT = 0; }
    if (!stillStep(P, W, H) && !loading.up){ requestAnimationFrame(frame); return; }
  } else if (still.view !== ''){
    still.view = still.world = ''; still.viewN = still.worldN = 0; still.moved = false; frames = 0; fpsT = now;
  }
  /* The place in local coordinates; (lx, lz) — how far it goes until the answers of the probes come */
  const px = trip.x - ocean.origin.ox, pz = trip.z - ocean.origin.oz, lx = trip.vx * PROBE_LEAD, lz = trip.vz * PROBE_LEAD;
  /* this frame's camera is not known yet: the probe takes the previous one, moved on */
  ocean.update(time, dt, P, [px, pz], [px + probeOff[0] + lx, probeOff[1], pz + probeOff[2] + lz], paused && still.worldN < 0, dtCam);

  /* boat: accept a fresh surface sample and smooth it (hull inertia) */
  /* The sample does not arrive every frame: between samples the target keeps moving at the last velocity,
     no further than 0.15 s ahead, — with no steps on the frames that carry a fresh sample. The sample time is
     the time of its request, not of the frame it was read in: the read delay is 1–3 frames and varies. */
  const smp = ocean.takeSample();
  if (smp){
    const water = [...smp.long, ...smp.short];
    const gap = smp.time - boat.tRead;
    if (boat.ready && gap > 0 && gap <= 0.5){
      boat.vx = (smp.x - boat.tx) / gap; boat.vy = (smp.y - boat.ty) / gap; boat.vz = (smp.z - boat.tz) / gap;
      boat.vsx = (smp.sx - boat.tsx) / gap; boat.vsz = (smp.sz - boat.tsz) / gap;
      orbit.v = water.map((v, i) => (v - orbit.to[i]) / gap);
    } else {
      boat.vx = boat.vy = boat.vz = boat.vsx = boat.vsz = 0;
      orbit.v.fill(0);
    }
    boat.tRead = smp.time;
    boat.tx = smp.x; boat.ty = smp.y; boat.tz = smp.z;
    boat.tsx = smp.sx; boat.tsz = smp.sz;
    orbit.to = water;
    if (!boat.ready){
      boat.x = boat.tx; boat.y = boat.ty; boat.z = boat.tz; boat.sx = boat.tsx; boat.sz = boat.tsz;
      boat.ux = boat.uy = boat.uz = boat.usx = boat.usz = 0;
      orbit.at = [...water]; orbit.u.fill(0);
      boat.ready = true;
    }
  }
  const ahead = Math.min(time - boat.tRead, 0.15);   /* how far to continue the target after the sample, s */
  /* A critically damped spring per channel: a jump of the target becomes a smooth acceleration, like the
     inertia of the hull; first-order smoothing let the kinks through. w is the natural frequency, 1/s. */
  const dtB = paused && still.moved ? dtCam : dt;   /* on pause the boat still settles on the wave it has come to */
  const pull = (at, u, k, l, c, w) => {
    const a = w * w * (c - at[k]) - 2 * w * u[l];
    u[l] += a * dtB;
    at[k] += u[l] * dtB;
  };
  const spring = (k, u, c, w) => pull(boat, boat, k, u, c, w);
  for (let i = 0; i < 6; i++) pull(orbit.at, orbit.u, i, i, orbit.to[i] + orbit.v[i] * ahead, 7);
  spring('x',  'ux',  boat.tx  + boat.vx  * ahead, 2.5);
  spring('y',  'uy',  boat.ty  + boat.vy  * ahead, 4.0);   /* vertical heave */
  spring('z',  'uz',  boat.tz  + boat.vz  * ahead, 2.5);
  spring('sx', 'usx', boat.tsx + boat.vsx * ahead, 2.5);
  spring('sz', 'usz', boat.tsz + boat.vsz * ahead, 2.5);

  const fov = 60 / cam.zoom * Math.PI / 180, near = 0.1, far = 4000;   /* m */
  let eye, Fw, Up, sway = [0, 0, 0], drawn = 0;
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
    const [x, y, z] = camEye();
    eye = [x - ocean.origin.ox, Math.max(y, CAM_LOW), z - ocean.origin.oz];
    Fw = camGaze();
    const w = smooth(-0.4, 1.6, -eye[1]);   /* the pull of the waves comes in at the surface */
    if (w > 0){
      const c = waterCarry(P, Math.max(-eye[1], 0)), free = w * smooth(0, LIE, eye[1] - body.ground);
      sway = c.sway.map(v => v * w); drawn = w;
      eye = eye.map((v, i) => v + c.cam[i] * free);
    }
    Up = [0, 1, 0];
  }
  /* No camera ever goes under the floor; the one that is moved stays where the floor has stopped it */
  const ground = body.ground = ocean.floorLimit(P, eye[0] + lx, eye[2] + lz);
  if (eye[1] < ground){ if (!ui.boat.checked) cam.y += ground - eye[1]; eye[1] = ground; }
  /* Nor does it go through what is solid: it slides along, and the point it circles goes with it, up and down too while it is on its way there; else it comes down again behind the obstacle */
  if (ui.boat.checked) body.at = null;
  else {
    const { ox, oz } = ocean.origin, low = eye[1], to = [eye[0] + ox, low + body.lift * Math.exp(-2 * dtCam), eye[2] + oz], at = sceneObjects.walk(body.at || to, to, BODY_R);
    trip.x += at[0] - to[0]; trip.z += at[2] - to[2];
    body.at = at; body.lift = Math.abs(at[1] - low) < 0.01 ? 0 : at[1] - low;
    if (trip.vy !== 0 || trip.goal){ cam.y += body.lift; body.lift = 0; }
    eye = [at[0] - ox, at[1], at[2] - oz];
  }
  probeOff = [eye[0] - trip.x + ocean.origin.ox, eye[1], eye[2] - trip.z + ocean.origin.oz];

  const camera = lookAt(eye, eye.map((v, i) => v + Fw[i]), Up);
  debugNames(ocean.draw(ocean.view(perspective(fov, W / H, near, far), camera, W, H, sway, { at: [trip.x, trip.z], long: orbit.at.slice(0, 3), short: orbit.at.slice(3), pull: drawn }), P, time).names);

  marks.update(ui.hints.checked ? ocean.places(seaNow) : [], { eye: [eye[0] + ocean.origin.ox, eye[1], eye[2] + ocean.origin.oz], Fw, Up, tan: Math.tan(0.5 * fov) });

  frames++;
  if (!paused && now - fpsT > 500){
    fpsEl.textContent = Math.round(frames * 1000 / (now - fpsT)) + ' FPS';
    frames = 0; fpsT = now;
  }
  loading.frame(sceneObjects.ready());
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
