/* The frame loop of the WebGPU page: the clock, the way of the camera, the pause. Where the eye stands on the waves is counted on the card (webgpu/shaders/scene/camera.wgsl); here it is known without them. What the card tells of it comes some frames late (ocean.told): only the names over the picture and the lowest place go by it */
let probeOff = [0, 0, 0];   /* the eye on the boat from the place of the boat, m, without the waves: the flight begins there */
const body = { at: null };   /* where the camera stood in the last frame: it does not go through what is solid */
const boat = { ready: false };   /* false — the boat has just been put here: it begins on the surface as it is */
/* On pause a frame is drawn only when something in it changed: the camera, a setting, the window; the waves are counted again only after a change of a setting. On the boat some frames more, until it has settled on its wave */
const SETTLE = 4, SETTLE_BOAT = 120, still = { view: '', world: '', viewN: 0, worldN: 0 };
function startAnew(){
  flight.stop();
  Object.assign(trip, { x: 0, z: 0, vx: 0, vy: 0, vz: 0, goal: null });
  boat.ready = false;
  ocean.restart();
}
function stillStep(P, W, H){
  const world = JSON.stringify(P), view = world + JSON.stringify([W, H, cam, boatCam, ui.boat.checked, trip]);
  if (still.world !== '' && world !== still.world) still.worldN = 2;
  if (view !== still.view) still.viewN = ui.boat.checked ? SETTLE_BOAT : SETTLE;
  still.world = world; still.view = view;
  still.worldN--;
  return still.viewN-- > 0;
}
function frame(now){
  requestAnimationFrame(frame);
  if (worldWaits(now)) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5), W = Math.max(Math.floor(canvas.clientWidth * dpr), 8), H = Math.max(Math.floor(canvas.clientHeight * dpr), 8);
  if (canvas.width !== W || canvas.height !== H){ canvas.width = W; canvas.height = H; }
  const real = Math.max(0, now - last), dtCam = Math.min(0.05, real / 1000), dt = paused ? 0 : dtCam;
  if (paused) t0 += real;
  last = now;
  if (ui.auto.checked) clockStep(dt);
  const time = (now - t0) / 1000;
  if (!flight.step(dtCam)) travel(dtCam, y => Math.min(Math.max(CAM_LOW, ocean.told.ground + 1), y));   /* the card holds the eye 1 m over the ground; the height asked for does not go far under it */
  if (ui.boat.checked) body.at = null;
  else {
    const to = camEye(), at = body.at = sceneObjects.walk(body.at || to, to, BODY_R);
    if (Math.hypot(...sub(at, to)) > 1e-4) camTo(at);
  }
  const P = ocean.params(readSettings(), { wire: ui.wire.checked, bare: !sceneObjects.grown() });
  if (paused){
    if (fpsT !== 0){ fpsEl.textContent = L('paused', 'пауза'); fpsT = 0; }
    if (!stillStep(P, W, H) && !loading.up && !(P.wire && ocean.waits)) return;
  } else if (still.view !== ''){
    still.view = still.world = ''; still.viewN = still.worldN = 0; frames = 0; fpsT = now;
  }
  const onBoat = ui.boat.checked, p = boatCam.pitch, view = { W, H, fov: 60 / cam.zoom * Math.PI / 180, near: 0.1, far: 4000, eye: camEye(),
    look: onBoat ? [Math.cos(p) * Math.sin(boatCam.yaw), Math.sin(p), Math.cos(p) * Math.cos(boatCam.yaw)] : camGaze(), at: [trip.x, trip.z], boat: onBoat ? { mast: boatCam.eyeH } : null, fresh: !boat.ready || boat.on !== onBoat };
  boat.ready = true; boat.on = onBoat;
  probeOff = [0, boatCam.eyeH, 0];
  ocean.draw(context.getCurrentTexture(), view, P, time, dt, dtCam, paused && still.worldN < 0);
  const { eye, fwd, up } = ocean.told;
  marks.update(ui.hints.checked ? ocean.places(seaNow) : [], { eye, Fw: fwd, Up: norm(up), tan: Math.tan(0.5 * view.fov) });
  countFrame(now);
  loading.frame(sceneObjects.ready());
}
requestAnimationFrame(frame);
