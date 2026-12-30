/* The physics of a buoy on an anchor: numbers in, numbers out. It knows nothing of three.js, of the page and of the eye; all it needs to know about the sea it takes from the medium of the
   core (medium in webgl/api.js): gravity, wind, density of the air, the water at the hull and along the rope (medium.point), the floor (medium.floor), and from P the density and the depth of the water.
   Forces on the hull: weight and buoyancy by its draught, along the normal of the wave; drag against the moving water; wind on what stands above the water;
   the pull of the rope. So a crest lifts it and carries it on until the rope is taut, in a trough it is carried by the forces, not at the speed of the water: its mass and
   the drag decide. The rope is a chain of points with weight and drag in the water; taut, it stretches like a spring, by 5 % at most; it lies on the floor.
   When the depth of the sea changes, the rope and the anchor follow it, and the hull feels that only through the rope.
   home — [x, z], where it stands, about; set by its owner before the first step.
   step({ P, time, dt }) — one frame; stop() — it was taken out of the water: next time it starts anew; free() — it is not needed any more. After step, world, m:
   pos — [x, y, z] of the waterline of the hull; up — unit axis of the hull; x — points of the rope, from the hull to the ring of the anchor;
   anchor — { at: [x, y, z] on the floor, turn — around the vertical, rad } */
class BuoyPhysics {
  constructor(medium){
    this.medium = medium; this.point = medium.point(); this.floor = medium.floor(BuoyPhysics.N + 1);
    this.home = [0, 0];
    this.depth = 0;                                  /* depth of the sea in the frame before, m; 0 — the rope is not laid */
  }

  /* Sizes, m, and masses, kg */
  static R = 0.8; static DRAFT = 1.15; static HULL = 1.8;             /* radius; how deep the hull stands in calm water of 1025 kg/m³; its whole height */
  static AREA = Math.PI * BuoyPhysics.R ** 2;                         /* of its section, m² */
  static EYE = -1.9;                                                  /* where the rope is tied, below the waterline */
  static MASS = 2370;                                                 /* its own: it does not depend on the sea */
  static SAIL = 1.8;                                                  /* what the wind takes hold of: drag coefficient times area, m² */
  static N = 36;                                                      /* pieces of the rope */
  static ROPE = { r: 0.035, len: 3.12, away: 2.0, rho: 1380 };        /* radius; length and distance to the anchor in depths of the sea: 35 m at the usual 11.2 m; density, kg/m³ */
  static EA = 1e6; static GIVE = 1.048;                               /* the rope stretches: force, N, over its strain; never more than by 5 %, the error of the steps included */
  static RING = [1.25, 0.5];                                          /* ring of the anchor: along the rope and above the floor, from its middle */
  static HAUL = 2; static GLIDE = 3;                                  /* when the depth changes, m/s: how fast the whole rope gets shorter, how fast the anchor goes to its new place; by eye */

  stop(){ this.depth = 0; this.point.start(); this.floor.clear(); }
  free(){ this.point.free(); this.floor.free(); }

  step({ P, time, dt }){
    if (this.depth === 0) this.#lay(P);
    else if (P.depth !== this.depth) this.#follow(P);
    if (time - this.floorAsked > 0.3){ const q = this.x.map(p => [p[0], p[2]]); this.floor.at(q); this.questions.add(q); this.floorAsked = time; }
    this.#listen(P);
    if (dt > 0){
      const n = Math.ceil(dt / 0.008), h = dt / n;
      for (let i = 0; i < n; i++) this.#step(P, time, h);
    }
    this.#stand(P);
    this.point.at(this.pos[0], this.pos[2]);
  }

  /* The buoy comes into the water at its home, the rope at rest: it hangs from the eye of the hull straight down to the floor and lies slack from there to the ring of the anchor */
  #lay(P){
    const { N, ROPE, EYE } = BuoyPhysics, [hx, hz] = this.home;
    this.depth = P.depth; this.seg = ROPE.len * P.depth / N;   /* length of a piece of the rope, m */
    this.goal = this.#place(P);                      /* where the anchor has to be */
    this.anchor = { at: [this.goal.x, 0, this.goal.z], turn: this.goal.turn };
    this.relief = new Array(N + 1).fill(1.9);        /* height of the floor above −P.depth at the points of the rope */
    this.floorAsked = -1; this.floorAnswer = null;   /* when the floor was asked about, s; the newest answer */
    this.questions = new WeakSet();                  /* lists of points the floor has been asked about at the depth of now */
    this.pos = [hx, 0, hz]; this.vel = [0, 0, 0];    /* waterline of the hull and its velocity */
    this.tilt = [0, 0]; this.spin = [0, 0];          /* lean: slopes along x and z the hull follows, and their speeds */
    this.point.start(); this.floor.clear();          /* the answers of before are about other places */
    this.off = [0, EYE, 0];                          /* from the waterline to the eye of the rope */
    this.lead = [0, 0];                              /* pull of the rope aside, in shares of the weight */
    /* points of the rope from the eye, 0, to the ring of the anchor, N; foot — the first one on the floor, under the eye */
    const ring = this.#ring(P), foot = Math.ceil((EYE - this.#bed(1, P)) / this.seg);
    this.x = Array.from({ length: N + 1 }, (_, i) => {
      if (i < foot) return [hx, EYE - i * this.seg, hz];
      const t = (i - foot) / (N - foot);
      return i < N ? [hx + (ring[0] - hx) * t, this.#bed(i, P), hz + (ring[2] - hz) * t] : ring;
    });
    this.v = this.x.map(() => [0, 0, 0]);
  }
  /* The place of the anchor for the depth and the wind of now: against the wind, so that the buoy, carried by it, stands about its home */
  #place(P){
    const c = Math.cos(P.wind), s = Math.sin(P.wind), l = BuoyPhysics.ROPE.away * P.depth, [hx, hz] = this.home;
    return { depth: P.depth, x: hx - l * c, z: hz - l * s, turn: Math.atan2(-s, c) };
  }
  /* The ring of the anchor; the lowest place of point i of the rope: it lies on the floor */
  #ring(P){ const [l, y] = BuoyPhysics.RING, { at, turn } = this.anchor; return [at[0] + l * Math.cos(turn), this.relief[BuoyPhysics.N] - P.depth + y, at[2] - l * Math.sin(turn)]; }
  #bed(i, P){ return this.relief[i] - P.depth + BuoyPhysics.ROPE.r; }

  /* Another depth of the sea, by the sliders of the wind and the swell: the floor has moved up or down at once. Every point of the rope keeps its share of the height between the eye
     of the hull, which stays, and the drawn floor under the point: what lies on the floor stays on it. Both heights are taken as 0.5 m at least, so that the scale is finite and positive also
     with the eye at the floor or under it. A longer rope is paid out at once, a shorter one is hauled in step by step (#moor). A depth much different from that of the place of the anchor
     gives it a new place */
  #follow(P){
    const { N, ROPE } = BuoyPhysics, { x } = this, e = x[0][1];
    for (let i = 1; i < N; i++){
      const bed = this.#bed(i, P), before = bed + P.depth - this.depth;
      x[i][1] = Math.max(e + (x[i][1] - e) * Math.max(e - bed, 0.5) / Math.max(e - before, 0.5), bed);
    }
    this.depth = P.depth; this.seg = Math.max(this.seg, ROPE.len * P.depth / N);
    this.questions = new WeakSet();                  /* an answer on its way counts the floor from the mean level at the depth of before */
    if (Math.abs(P.depth / this.goal.depth - 1) > 0.08){
      const g = this.goal = this.#place(P), from = this.anchor.turn, d = g.turn - from;
      g.turn = from + d - 2 * Math.PI * Math.round(d / (2 * Math.PI));   /* by the shorter way */
    }
  }
  /* h seconds of the way of the rope to its length and of the anchor to its place, along the floor in a straight line; it turns in proportion to the way */
  #moor(P, h){
    const { N, ROPE, HAUL, GLIDE } = BuoyPhysics, { anchor: a, goal: g } = this;
    this.seg = Math.max(this.seg - HAUL * h / N, ROPE.len * P.depth / N);
    const dx = g.x - a.at[0], dz = g.z - a.at[2], l = Math.hypot(dx, dz), k = l > GLIDE * h ? GLIDE * h / l : 1;
    a.at[0] += dx * k; a.at[2] += dz * k; a.turn += (g.turn - a.turn) * k;
  }

  /* Answers about the water and the floor */
  #listen(P){
    if (this.point.take()){ this.pos[1] = this.point.y0; this.x[0][1] = this.point.y0 + this.off[1]; }
    const f = this.floor.read();
    if (f && f !== this.floorAnswer){ this.floorAnswer = f; if (this.questions.has(f.points)) this.relief = f.y.map(y => y + P.depth); }
  }

  #step(P, time, h){
    const { N, DRAFT, HULL, AREA, MASS, SAIL, ROPE } = BuoyPhysics, { medium, point: w, x, v, pos: p } = this, G = medium.gravity, floats = w.ready, was = x.map(q => [...q]);
    this.#moor(P, h);
    let sx = 0, sz = 0, deep = 1, top = 0;
    if (floats){
      w.step(p[0], p[2], time, h);
      ({ top, sx, sz } = w);
      const under = Math.min(Math.max(top - p[1] + DRAFT, 0), HULL), lift = P.rho * AREA * under / MASS;   /* immersed depth, m; buoyancy, in shares of the weight */
      deep = under / DRAFT;                          /* 1 — as in calm water, 0 — in the air */
      const k = 1 / (1 + sx * sx + sz * sz), V = this.vel;
      /* buoyancy along the normal of the wave, weight */
      V[0] -= G * sx * k * lift * h; V[2] -= G * sz * k * lift * h; V[1] += G * (lift - 1) * h;
      /* wind: ½·ρ·Cd·A·U², by the part that stands above the water */
      const over = Math.max(top - p[1], 0), dry = Math.min(Math.max(1 - (top - p[1]) / 2.5, 0), 1);
      const [ax, az] = medium.wind(P), wind = 0.5 * medium.airRho * SAIL * Math.hypot(ax, az) / MASS * dry * h; V[0] += wind * ax; V[2] += wind * az;
      /* drag: aside ½·ρ·Cd·A / (mass with that of the water it drives) = 0.23 1/m and a little friction; up and down by eye: pushed down, it swings once or twice.
         Pulled under, it meets slower water aside; up and down it follows the surface over it */
      const [wx, , wz] = w.velocity(P, over), rx = V[0] - wx, rz = V[2] - wz, ry = V[1] - w.rate - sx * w.flow[0] - sz * w.flow[1];
      const kh = Math.exp(-deep * (0.1 + 0.23 * Math.hypot(rx, rz)) * h), kv = Math.exp(-deep * (2.5 + 0.8 * Math.abs(ry)) * h);
      V[0] += rx * (kh - 1); V[2] += rz * (kh - 1); V[1] += ry * (kv - 1);
      /* the taut rope: a spring toward the anchor, with a fifth of the critical damping */
      const d = sub(x[N], x[0]), l = Math.hypot(d[0], d[1], d[2]), full = this.seg * N;
      if (l > full){
        const k = BuoyPhysics.EA / (full * MASS), out = -(V[0] * d[0] + V[1] * d[1] + V[2] * d[2]) / l, f = Math.max(k * (l - full) + 0.4 * Math.sqrt(k) * out, 0) * h / l;
        for (let c = 0; c < 3; c++) V[c] += f * d[c];
      }
      for (let c = 0; c < 3; c++) x[0][c] += V[c] * h;
    }
    /* Rope: weight in the water, with the water it drives, as much as it displaces; drag ½·ρ·Cd·d / (mass per metre) = 4.7 1/m. The water at a point moves less the deeper it is */
    const fall = G * (ROPE.rho - P.rho) / (ROPE.rho + P.rho);
    for (let i = 1; i < N; i++){
      const q = x[i], U = v[i], [wx, wy, wz] = w.velocity(P, Math.max(top - q[1], 0));
      U[1] -= fall * h;
      const rx = U[0] - wx, ry = U[1] - wy, rz = U[2] - wz;
      const k = 1 / (1 + 4.7 * Math.hypot(rx, ry, rz) * h) - 1;
      U[0] += rx * k; U[1] += ry * k; U[2] += rz * k;
      for (let j = 0; j < 3; j++) q[j] += U[j] * h;
    }
    x[N] = this.#ring(P);
    /* Length: a piece may be slack, not longer than L: its length seg, stretched as the whole rope is. The hull is ~330 times heavier than a piece. Then no point is farther from the anchor than the rope between
       them allows */
    const free = [...x[0]], m0 = 1 / 330, L = this.seg * Math.min(Math.max(Math.hypot(...sub(x[0], x[N])) / (this.seg * N), 1), BuoyPhysics.GIVE);
    const pull = (i, k) => {
      const A = x[i], B = x[k], d = sub(B, A), l = Math.hypot(d[0], d[1], d[2]);
      if (l <= L) return;
      const wi = i === 0 ? m0 : 1, wk = k === N ? 0 : 1, s = (l - L) / l / (wi + wk);
      for (let c = 0; c < 3; c++){ A[c] += d[c] * s * wi; B[c] -= d[c] * s * wk; }
    };
    for (let it = 0; it < 5; it++){
      for (let i = 0; i < N; i++) pull(i, i + 1);
      for (let i = N - 1; i >= 0; i--) pull(i, i + 1);
      for (let i = 0; i < N; i++){
        const d = sub(x[i], x[N]), l = Math.hypot(d[0], d[1], d[2]), r = (N - i) * L;
        if (l > r) for (let c = 0; c < 3; c++) x[i][c] = x[N][c] + d[c] * r / l;
        if (i > 0) x[i][1] = Math.max(x[i][1], this.#bed(i, P));
      }
    }
    for (let i = 1; i < N; i++){
      const lies = x[i][1] <= this.#bed(i, P) + 1e-3 ? Math.exp(-4 * h) : 1;   /* sand holds it */
      for (let c = 0; c < 3; c++) v[i][c] = (x[i][c] - was[i][c]) / h * (c === 1 ? 1 : lies);
    }
    if (!floats) return;
    for (let c = 0; c < 3; c++){
      this.vel[c] = (x[0][c] - was[0][c]) / h;
      p[c] = x[0][c] - this.off[c];
    }
    /* Lean: with the slope of the wave, and against the pull of the rope, which holds it below; the water turns it, the air does not */
    const wet = Math.min(deep, 1), soft = 1 - Math.exp(-6 * h);
    [0, 2].forEach((c, i) => {
      const force = (x[0][c] - free[c]) / (h * h) / G;
      this.lead[i] += (Math.min(Math.max(force, -0.8), 0.8) - this.lead[i]) * soft;
      this.spin[i] += wet * (12 * ((i ? sz : sx) + 0.6 * this.lead[i] - this.tilt[i]) - 6 * this.spin[i]) * h;
      this.tilt[i] += this.spin[i] * h;
    });
  }

  /* How the hull and the anchor stand now; the rope goes with the eye of the hull and with the ring of the anchor */
  #stand(P){
    this.up = norm([-0.8 * this.tilt[0], 1, -0.8 * this.tilt[1]]);
    this.off = this.up.map(v => v * BuoyPhysics.EYE);
    for (let c = 0; c < 3; c++) this.x[0][c] = this.pos[c] + this.off[c];
    this.anchor.at[1] = this.relief[BuoyPhysics.N] - P.depth; this.x[BuoyPhysics.N] = this.#ring(P);
  }
}
