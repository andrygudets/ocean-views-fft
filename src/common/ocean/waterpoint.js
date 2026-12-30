/* The water at one moving body between the answers of the graphics card, which are 1–3 frames old (heights.js): its height and slopes now, its velocity at any depth. Every
   floating body has one of its own. Places — world, m; times — of the frames, s. In a frame of the body: take(); in every step of its physics step(), then top, sx, sz and
   velocity(); at the end at() with the place it has come to. Until the first answer the water is calm, at the mean level, and only the current moves it.
   ready — an answer has come since start(); y0 — the height in the newest answer; rate — how fast the height changes there, m/s;
   top, sx, sz — height and slopes at the body, of the last step(); flow — orbital velocity of the water at the surface, along x and z, m/s; amp — how deep the waves move the water, m */
class WaterPoint {
  constructor(){ this.probe = waterProbe(1); this.start(); }

  /* Where the body is: the next question */
  at(x, z){ this.probe.at([[x, z]]); }
  /* The body begins anew, or is taken out of the water: all is forgotten, an answer on its way too, and nothing is asked until the next at() */
  start(){
    this.probe.clear(); this.a = null;   /* a — the newest answer */
    this.rate = 0; this.flow = [0, 0]; this.amp = 1;
    this.top = this.sx = this.sz = 0;
  }
  get ready(){ return this.a !== null; }
  get y0(){ return this.a ? this.a.y[0] : 0; }

  /* Takes the newest answer in, once a frame; true — it is the first one since start() */
  take(){
    const a = this.probe.read(), b = this.a;
    if (!a || a === b) return false;
    if (b && a.time > b.time && a.time - b.time < 0.3){
      const p = a.points[0], q = b.points[0];        /* the body has moved between the questions: that part of the change is the slope */
      const r = (a.y[0] - b.y[0] - this.#cap(a.sx[0]) * (p[0] - q[0]) - this.#cap(a.sz[0]) * (p[1] - q[1])) / (a.time - b.time);
      this.rate += (Math.min(Math.max(r, -25), 25) - this.rate) * 0.6;
    }
    this.a = a;
    return !b;
  }
  #cap(s){ return Math.min(Math.max(s, -1.5), 1.5); }

  /* The water at (x, z) at this time; the orbital motion goes on by h seconds */
  step(x, z, time, h){
    const a = this.a, u = this.flow;
    if (!a) return;
    this.amp = Math.max(1, 0.25 * Math.hypot(u[0], u[1]) ** 2);   /* u² / g: long waves reach deeper */
    const late = Math.min(Math.max(time - a.time, 0), 0.12), sx = this.sx = this.#cap(a.sx[0]), sz = this.sz = this.#cap(a.sz[0]), k = 1 / (1 + sx * sx + sz * sz);
    this.top = a.y[0] + sx * (x - a.points[0][0]) + sz * (z - a.points[0][1]) + this.rate * late;
    /* water at the surface runs down the slope of the wave: its orbital motion, by the same slope as the body feels; it is forgotten in ~12 s, or errors would pile up */
    u[0] += (-G * sx * k - 0.08 * u[0]) * h; u[1] += (-G * sz * k - 0.08 * u[1]) * h;
  }
  /* Velocity of the water [vx, vy, vz], m/s, at depth m under the surface: the motion of the waves, which fades with the depth, and the current */
  velocity(P, depth){
    const e = Math.exp(-0.5 * depth / this.amp), c = currentAt(P, depth);
    return [this.flow[0] * e + c[0], this.rate * e, this.flow[1] * e + c[1]];
  }

  free(){ this.probe.free(); }
}
