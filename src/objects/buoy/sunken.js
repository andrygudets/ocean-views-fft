/* A buoy that has sunk: it lies on its side in the sand of the floor, the lens looks up from it. Numbers in, numbers out, the same face as BuoyPhysics (buoyphysics.js) has, and its sizes: home — [x, z], where it lies, set by
   its owner before the first step; step({ P, time, dt }) — one frame, stop() — next time it starts anew, free() — it is not needed any more. After step: pos — [x, y, z] of the waterline of the hull, world, m, null until the
   floor has answered: it is not known yet where the hull lies; up — unit axis of the hull.
   It has no anchor and no rope, neither the waves nor the current move it. The floor is asked about once, and once more when it becomes another floor */
class SunkenBuoy {
  static LEAN = 65 * Math.PI / 180;                                   /* its axis from the normal of the floor */
  static SINK = 0.25;                                                 /* how deep the side of the can lies in the sand at the waterline, m; its bottom, heavier, is deeper */
  static SPAN = 2.3;                                                  /* the slope of the floor is taken over so many metres to each side, half the length of the hull with its mast: a single ridge of the sand does not tilt it */
  /* medium — of the core; turn — where the top points, rad: 0 — to the east (+x), π/2 — to the south (+z) */
  constructor(medium, turn){
    const s = Math.sin(SunkenBuoy.LEAN);
    this.floor = medium.floor(5); this.home = [0, 0];
    this.axis = [s * Math.cos(turn), Math.cos(SunkenBuoy.LEAN), s * Math.sin(turn)];   /* on a level floor */
    this.stop();
  }

  stop(){
    this.floor.clear();
    this.asked = null;                               /* the question about the floor: { kind — of the floor, depth — of the sea, m, waits — no answer yet } */
    this.rise = null;                                /* height of pos above −P.depth, m; null — not known yet. The floor is drawn at the depth the waves are counted for: so the hull stays in the sand when it changes */
    this.pos = null; this.up = [0, 1, 0];
  }
  free(){ this.floor.free(); }

  step({ P }){
    const q = this.asked, a = this.floor.read(), [x, z] = this.home;
    /* an answer on its way counts the floor from the mean level at the depth of before */
    if (!q || q.kind !== P.floor.kind || (q.waits && q.depth !== P.depth)) this.#ask(P);
    else if (q.waits && a){ q.waits = false; this.#lie(a.y, P); }
    this.pos = this.rise === null ? null : [x, this.rise - P.depth, z];
  }

  /* The floor under it and around it; until the answer it stays where it lay */
  #ask(P){
    const { SPAN } = SunkenBuoy, [x, z] = this.home;
    this.floor.clear();
    this.floor.at([[x, z], [x - SPAN, z], [x + SPAN, z], [x, z - SPAN], [x, z + SPAN]]);
    this.asked = { kind: P.floor.kind, depth: P.depth, waits: true };
  }
  /* y — heights of the floor at these points, m */
  #lie(y, P){
    const { LEAN, SINK, SPAN } = SunkenBuoy, n = norm([(y[1] - y[2]) / (2 * SPAN), 1, (y[3] - y[4]) / (2 * SPAN)]);   /* n — normal of the floor */
    this.up = tiltToNormal(this.axis, n);
    this.rise = y[0] + P.depth + (BuoyPhysics.R * Math.sin(LEAN) - SINK) / n[1];
  }
}
