/* The clock of the frames and the way of the camera, the same for every page: main.js and main-webgpu.js go by them */
let last = performance.now(), t0 = last, frames = 0, fpsT = last;
const fpsEl = document.getElementById('fps');
/* Another scene is being made: the world stands, the counter of frames begins anew */
function worldWaits(now){
  if (!loading.wait()) return false;
  t0 += Math.max(0, now - last); last = now; frames = 0;
  if (fpsT !== 0) fpsT = now;
  return true;
}
function countFrame(now){
  frames++;
  if (!paused && now - fpsT > 500){
    fpsEl.textContent = Math.round(frames * 1000 / (now - fpsT)) + ' FPS';
    frames = 0; fpsT = now;
  }
}

const BODY_R = 0.4;   /* the camera does not go through what is solid: radius of the ball around it, m */
/* The journey: the point the camera circles, or the rest point of the boat, m, and the velocity of the eye, m/s; in the world, double precision. goal — where the keys Home and End take the eye: { y — m, on the boat over the water,
   t — for how long already, s }, null — nowhere */
const trip = { x: 0, z: 0, vx: 0, vy: 0, vz: 0, goal: null };
/* One frame of it; dt — real time, s; lowest(y) — how low the eye may go from the height y, m. The boat gains and loses speed slowly */
function travel(dt, lowest = () => CAM_LOW){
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
    const [x, y, z] = camEye(), to = rise(y, [lowest(y), camTop()]);
    if (asked || w.goal) camTo([x + w.vx * dt, to, z + w.vz * dt]);
    else { w.x += w.vx * dt; w.z += w.vz * dt; cam.y += to - y; }   /* it only slows down: the point goes along */
  }
  ocean.place(w.x, w.z, w.vx, w.vz);
}
