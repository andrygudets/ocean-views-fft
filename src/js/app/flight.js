/* The flight of the camera to a place, by a click on its mark (js/app/marks.js): up, a turn to the place, the way, down to the height at which a sea opens. From under the water it comes out first, and at the place it dives as
   deep as it was; from the boat it flies by itself, and the boat stands at the place. Any movement by the user ends it where the camera is.
   flight.to([x, z]); flight.step(dt) — once a frame: moves trip and cam and returns true, false — there is no flight; flight.stop() */
const flight = {
  TURN: 0.3, UP: 0.35, DOWN: 0.6, WAY: [0.1, 0.94],   /* shares of the time: until when it turns and rises, from when it comes down, between which it goes on */
  on: null,
  to([x, z]){
    if (this.on) this.stop();
    const boat = ui.boat.checked;
    trip.goal = null;
    if (boat){   /* from where its eye is */
      const e = [trip.x + probeOff[0], probeOff[1], trip.z + probeOff[2]];
      ui.boat.checked = false; Object.assign(cam, { yaw: boatCam.yaw + Math.PI, pitch: -boatCam.pitch });
      camTo(e);
    }
    /* The eye goes from where it is straight to where it will stand before the place. So it turns on the spot, and nothing leads it back first */
    const at = camEye(), way = Math.hypot(x - at[0], z - at[2]), yaw = way > 30 ? Math.atan2(at[0] - x, at[2] - z) : cam.yaw, depth = Math.max(-at[1], 0);
    const { pitch, dist } = CAM_START, off = boat || depth > 0 ? 0 : dist * Math.cos(pitch);   /* the boat and a diver come to the place itself, the others stand before it */
    this.on = { from: { ...cam }, at, x, z, goal: [x + off * Math.sin(yaw), boat ? boatCam.eyeH : depth > 0 ? 1 : dist * Math.sin(pitch), z + off * Math.cos(yaw)], pitch: boat ? -boatCam.pitch : pitch, boat, depth, wet: at[1] < 1,
      turn: Math.atan2(Math.sin(yaw - cam.yaw), Math.cos(yaw - cam.yaw)), high: Math.max(Math.min(Math.max(way / 15, 0.4 * dist), 120), at[1]), t: 0, T: 2.5 + Math.sqrt(way) / 5.5 };
  },
  step(dt){
    const f = this.on;
    if (!f || !(dt > 0)) return !!f;
    const e = camEye(), go = p => { camTo(p); trip.vx = (p[0] - e[0]) / dt; trip.vz = (p[2] - e[2]) / dt; ocean.place(trip.x, trip.z, trip.vx, trip.vz); return true; };
    if (f.wet){   /* out of the water first */
      const y = e[1] + (1.6 - e[1]) * (1 - Math.exp(-3 * dt));
      f.wet = y < 1; f.at = [e[0], y, e[2]];
      return go(f.at);
    }
    f.t = Math.min(f.t + dt, f.T);
    const u = f.t / f.T, mix = (a, b, k) => a + (b - a) * k, on = smooth(...this.WAY, u), up = smooth(0, this.UP, u), down = smooth(this.DOWN, 1, u);
    cam.yaw = f.from.yaw + f.turn * smooth(0, this.TURN, u);
    cam.pitch = mix(mix(f.from.pitch, 0.4, up), f.pitch, down);
    go([mix(f.at[0], f.goal[0], on), Math.exp(mix(mix(Math.log(f.at[1]), Math.log(f.high), up), Math.log(f.goal[1]), down)), mix(f.at[2], f.goal[2], on)]);   /* the height — by equal ratios */
    if (u >= 1){
      this.stop();
      if (f.depth > 0) trip.goal = { y: -Math.max(f.depth, 3), t: 0 };
      if (f.boat){ ui.boat.checked = true; boatCam.yaw = cam.yaw - Math.PI; boat.ready = false; trip.x = f.x; trip.z = f.z; }
    }
    return true;
  },
  stop(){ if (this.on) trip.vx = trip.vy = trip.vz = 0; this.on = null; },   /* without a flight nothing changes: a held key comes here again and again, as it repeats */
};
canvas.addEventListener('pointerdown', () => flight.stop());
stickEl.addEventListener('pointerdown', () => flight.stop());
ui.boat.addEventListener('input', () => flight.stop());
window.addEventListener('keydown', e => { if (isMoveKey(e)) flight.stop(); });
