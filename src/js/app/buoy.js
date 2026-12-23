/* A buoy on an anchor, an object made of parts (js/three/seaobject.js): the hull — a can and a mast on it, the rope — a chain of pieces, the anchor. Its shapes are in buoyObject at the end, its physics in the class Buoy.
   It knows nothing of the page; from the ocean it takes only the height of the water and of the floor (sea.heightQuery, sea.floorQuery).
   Forces on the hull: weight and buoyancy by its draught, along the normal of the wave; drag against the moving water; wind on what stands above the water;
   the pull of the rope. So a crest lifts it and carries it on until the rope is taut, in a trough it is carried by the forces, not at the speed of the water: its mass and
   the drag decide. The rope is a chain of points with weight and drag in the water; taut, it stretches like a spring, by 5 % at most; it lies on the floor. */
class Buoy {
  constructor(THREE, sea, { hull, rope, anchor }){   /* the objects it moves: hull, anchor — of three.js, rope — BuoyRope */
    Object.assign(this, { hull, rope, anchor });
    this.water = sea.heightQuery(); this.floor = sea.floorQuery();
    this.up = new THREE.Vector3(0, 1, 0); this.n = new THREE.Vector3(); this.eye = new THREE.Vector3();
    this.pos = [0, 0, 0]; this.vel = [0, 0, 0];      /* waterline of the hull, world, m, and its velocity */
    this.tilt = [0, 0]; this.spin = [0, 0];          /* lean: slopes along x and z the hull follows, and their speeds */
    this.flow = [0, 0];                              /* orbital velocity of the water at the hull, m/s */
    this.wave = { a: null, rate: 0 };                /* newest answer about the water; how fast its height changes there, m/s */
    this.depth = 0;                                  /* depth the rope was laid for, m; 0 — not laid */
  }

  /* Sizes, m, and masses, kg */
  static R = 0.8; static DRAFT = 1.15; static HULL = 1.8;             /* radius; how deep the hull stands in calm water; its whole height */
  static EYE = -1.9;                                                  /* where the rope is tied, below the waterline */
  static MASS = 1025 * Math.PI * 0.64 * 1.15;                         /* of the water it displaces: 2.4 t */
  static N = 36;                                                      /* pieces of the rope */
  static ROPE = { r: 0.035, len: 3.12, away: 2.0 };                   /* radius; length and distance to the anchor in depths of the sea: 35 m at the usual 11.2 m */
  static EA = 1e6; static GIVE = 1.048;                               /* the rope stretches: force, N, over its strain; never more than by 5 %, the error of the steps included */
  static RING = [1.25, 0.5];                                          /* ring of the anchor: along the rope and above the floor, from its middle */

  stop(){ this.depth = 0; }
  update(node, { P, time, dt, eye }){
    /* another depth of the sea — the anchor is dropped anew; the depth changes only with the sliders of the wind and the swell */
    if (this.depth === 0 || Math.abs(P.depth / this.depth - 1) > 0.08) this.#lay(P);
    this.water.ask([[this.pos[0], this.pos[2]]], P, time);
    if (time - this.floorAsked > 0.3 && this.floor.ask(this.x.map(p => [p[0], p[2]]), P, time)) this.floorAsked = time;
    this.#listen(P);
    if (dt > 0){
      const n = Math.ceil(dt / 0.008), h = dt / n;
      for (let i = 0; i < n; i++) this.#step(P, time, h);
    }
    this.#show(P);
    this.hull.visible = Math.hypot(...sub(eye, this.pos)) > 2.2;   /* not from inside: the boat of the page starts here too */
  }

  /* The anchor goes against the wind, so that the buoy, carried by it, stands about the start of the world */
  #lay(P){
    const { N, ROPE, EYE } = Buoy, D = P.depth, a = [-ROPE.away * D * Math.cos(P.wind), 0, -ROPE.away * D * Math.sin(P.wind)];
    this.depth = D; this.seg = ROPE.len * D / N;
    this.dir = [Math.cos(P.wind), Math.sin(P.wind)]; this.at = a;
    this.relief = new Array(N + 1).fill(1.9);        /* height of the floor above −P.depth at the points of the rope */
    this.floorAsked = -1; this.floorAnswer = this.floor.read();
    this.pos = [0, 0, 0]; this.vel = [0, 0, 0]; this.tilt = [0, 0]; this.spin = [0, 0]; this.flow = [0, 0];
    this.wave = { a: null, rate: 0, old: this.water.read() };
    this.off = [0, EYE, 0];                          /* from the waterline to the eye of the rope */
    this.lead = [0, 0];                              /* pull of the rope aside, in shares of the weight */
    /* points of the rope from the eye, 0, to the ring of the anchor, N: first straight, then it sinks while the water is calm */
    const ring = this.#ring(P);
    this.x = Array.from({ length: N + 1 }, (_, i) => this.off.map((v, c) => v + (ring[c] - v) * i / N));
    this.v = this.x.map(() => [0, 0, 0]);
    for (let i = 0; i < 700; i++) this.#step(P, 0, 0.01, true);
  }
  #ring(P){ const [l, y] = Buoy.RING; return [this.at[0] + l * this.dir[0], this.relief[Buoy.N] - P.depth + y, this.at[2] + l * this.dir[1]]; }

  /* Answers about the water and the floor */
  #listen(P){
    const w = this.wave, a = this.water.read();
    if (a && a !== w.a && a !== w.old){
      if (w.a && a.time > w.a.time && a.time - w.a.time < 0.3){
        const p = a.points[0], q = w.a.points[0];    /* the buoy has moved between the questions: that part of the change is the slope */
        const r = (a.y[0] - w.a.y[0] - this.#cap(a.sx[0]) * (p[0] - q[0]) - this.#cap(a.sz[0]) * (p[1] - q[1])) / (a.time - w.a.time);
        w.rate += (Math.min(Math.max(r, -25), 25) - w.rate) * 0.6;
      }
      if (!w.a){ this.pos[1] = a.y[0]; this.x[0][1] = a.y[0] + this.off[1]; }
      w.a = a;
    }
    const f = this.floor.read();
    if (f && f !== this.floorAnswer){ this.floorAnswer = f; this.relief = f.y.map(y => y + P.depth); }
  }
  #cap(s){ return Math.min(Math.max(s, -1.5), 1.5); }

  /* calm — the rope sinks after it has been laid, the hull stands */
  #step(P, time, h, calm){
    const { N, DRAFT, HULL, MASS } = Buoy, G = 9.81, x = this.x, v = this.v, p = this.pos, w = this.wave, a = w.a, was = x.map(q => [...q]);
    const cur = 0.03 * P.U, wd = [Math.cos(P.wind), Math.sin(P.wind)];   /* surface current, as in the ocean */
    const amp = Math.max(1, 0.25 * Math.hypot(...this.flow) ** 2);       /* how deep the waves move the water, m: u² / g, long waves reach deeper */
    let sx = 0, sz = 0, deep = 1, top = 0;
    if (a && !calm){
      const late = Math.min(Math.max(time - a.time, 0), 0.12);   /* the answer is 1–3 frames old */
      sx = this.#cap(a.sx[0]); sz = this.#cap(a.sz[0]);
      top = a.y[0] + sx * (p[0] - a.points[0][0]) + sz * (p[2] - a.points[0][1]) + w.rate * late;
      deep = Math.min(Math.max(top - p[1] + DRAFT, 0), HULL) / DRAFT;   /* 1 — as in calm water, 0 — in the air */
      const k = 1 / (1 + sx * sx + sz * sz), V = this.vel, u = this.flow;
      /* water at the surface runs down the slope of the wave: its orbital motion, by the same slope as the hull feels; it is forgotten in ~12 s, or errors would pile up */
      u[0] += (-G * sx * k - 0.08 * u[0]) * h; u[1] += (-G * sz * k - 0.08 * u[1]) * h;
      /* buoyancy along the normal of the wave, weight */
      V[0] -= G * sx * k * deep * h; V[2] -= G * sz * k * deep * h; V[1] += G * (deep - 1) * h;
      /* wind: ½·ρ·Cd·A·U² with 1.8 m², by the part that stands above the water */
      const over = Math.max(top - p[1], 0), dry = Math.min(Math.max(1 - (top - p[1]) / 2.5, 0), 1), wind = 1.1 * P.U * P.U / MASS * dry * h; V[0] += wind * wd[0]; V[2] += wind * wd[1];
      /* drag: aside ½·ρ·Cd·A / (mass with that of the water it drives) = 0.23 1/m and a little friction; up and down by eye: pushed down, it swings once or twice */
      const e = Math.exp(-0.5 * over / amp), c = cur * (0.1 + 0.9 * Math.exp(-over / 2));   /* pulled under, it meets slower water */
      const rx = V[0] - u[0] * e - c * wd[0], rz = V[2] - u[1] * e - c * wd[1], ry = V[1] - w.rate - sx * u[0] - sz * u[1];
      const kh = Math.exp(-deep * (0.1 + 0.23 * Math.hypot(rx, rz)) * h), kv = Math.exp(-deep * (2.5 + 0.8 * Math.abs(ry)) * h);
      V[0] += rx * (kh - 1); V[2] += rz * (kh - 1); V[1] += ry * (kv - 1);
      /* the taut rope: a spring toward the anchor, with a fifth of the critical damping */
      const d = sub(x[N], x[0]), l = Math.hypot(d[0], d[1], d[2]), full = this.seg * N;
      if (l > full){
        const k = Buoy.EA / (full * MASS), out = -(V[0] * d[0] + V[1] * d[1] + V[2] * d[2]) / l, f = Math.max(k * (l - full) + 0.4 * Math.sqrt(k) * out, 0) * h / l;
        for (let c = 0; c < 3; c++) V[c] += f * d[c];
      }
      for (let c = 0; c < 3; c++) x[0][c] += V[c] * h;
    }
    /* Rope: weight in the water (density 1380 against 1025, with the water it drives), drag ½·ρ·Cd·d / (mass per metre) = 4.7 1/m. The water at a point moves less the deeper it is */
    for (let i = 1; i < N; i++){
      const q = x[i], z = Math.max(top - q[1], 0), e = calm ? 0 : Math.exp(-0.5 * z / amp), c = calm ? 0 : cur * (0.1 + 0.9 * Math.exp(-z / 2)), U = v[i];
      U[1] -= 0.148 * G * h;
      const rx = U[0] - this.flow[0] * e - c * wd[0], ry = U[1] - (calm ? 0 : w.rate * e), rz = U[2] - this.flow[1] * e - c * wd[1];
      const k = 1 / (1 + 4.7 * Math.hypot(rx, ry, rz) * h) - 1;
      U[0] += rx * k; U[1] += ry * k; U[2] += rz * k;
      for (let j = 0; j < 3; j++) q[j] += U[j] * h;
    }
    x[N] = this.#ring(P);
    /* Length: a piece may be slack, not longer than L: its length seg, stretched as the whole rope is. The hull is ~330 times heavier than a piece, calm — it stands. Then no point is farther from the anchor than the rope between
       them allows */
    const free = [...x[0]], m0 = calm ? 0 : 1 / 330, L = this.seg * Math.min(Math.max(Math.hypot(...sub(x[0], x[N])) / (this.seg * N), 1), Buoy.GIVE), fy = i => this.relief[i] - P.depth + Buoy.ROPE.r;
    const pull = (i, k) => {
      const A = x[i], B = x[k], d = sub(B, A), l = Math.hypot(d[0], d[1], d[2]);
      if (l <= L) return;
      const wi = i === 0 ? m0 : 1, wk = k === N ? 0 : 1, s = (l - L) / l / (wi + wk);
      for (let c = 0; c < 3; c++){ A[c] += d[c] * s * wi; B[c] -= d[c] * s * wk; }
    };
    for (let it = 0; it < 5; it++){
      for (let i = 0; i < N; i++) pull(i, i + 1);
      for (let i = N - 1; i >= 0; i--) pull(i, i + 1);
      for (let i = calm ? 1 : 0; i < N; i++){
        const d = sub(x[i], x[N]), l = Math.hypot(d[0], d[1], d[2]), r = (N - i) * L;
        if (l > r) for (let c = 0; c < 3; c++) x[i][c] = x[N][c] + d[c] * r / l;
        if (i > 0) x[i][1] = Math.max(x[i][1], fy(i));
      }
    }
    for (let i = 1; i < N; i++){
      const lies = x[i][1] <= fy(i) + 1e-3 ? Math.exp(-4 * h) : 1;   /* sand holds it */
      for (let c = 0; c < 3; c++) v[i][c] = (x[i][c] - was[i][c]) / h * (c === 1 ? 1 : lies);
    }
    if (!a || calm) return;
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

  #show(P){
    const { hull, x } = this, { N, EYE } = Buoy;
    hull.position.set(...this.pos);
    hull.quaternion.setFromUnitVectors(this.up, this.n.set(-0.8 * this.tilt[0], 1, -0.8 * this.tilt[1]).normalize());
    this.eye.set(0, EYE, 0).applyQuaternion(hull.quaternion);
    this.off = this.eye.toArray();
    for (let c = 0; c < 3; c++) x[0][c] = this.pos[c] + this.off[c];
    this.anchor.position.set(this.at[0], this.relief[N] - P.depth, this.at[2]);
    this.anchor.rotation.y = Math.atan2(-this.dir[1], this.dir[0]);
    this.rope.draw(x);
  }
}

/* The rope as a tube through the points of the chain, a smooth line (Catmull — Rom); the ring of vertices is carried along it without a twist. PIECES meshes one after another, each a part with a box of its own */
class BuoyRope {
  static PIECES = 6; static K = 4; static S = 6;   /* rings per link of the chain, vertices of a ring */
  constructor(THREE, material){
    const { PIECES, K, S } = BuoyRope, L = this.rings = Buoy.N * K / PIECES;
    this.pieces = Array.from({ length: PIECES }, () => {
      const g = new THREE.BufferGeometry(), idx = [];
      for (let i = 0; i < L; i++) for (let j = 0; j < S; j++){
        const a = i * S + j, b = i * S + (j + 1) % S;
        idx.push(a, b, a + S, b, b + S, a + S);
      }
      for (const n of ['position', 'normal']) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(3 * (L + 1) * S), 3).setUsage(THREE.DynamicDrawUsage));
      g.setIndex(idx);
      const o = new THREE.Mesh(g, material);
      o.frustumCulled = false; o.userData.moves = true;
      return o;
    });
  }
  draw(x){   /* x — points of the chain, world */
    const { K, S } = BuoyRope, N = x.length - 1, M = N * K, L = this.rings;
    const at = j => {
      const i = Math.min(Math.floor(j / K), N - 1), t = j / K - i, a = x[Math.max(i - 1, 0)], b = x[i], c = x[i + 1], d = x[Math.min(i + 2, N)];
      return [0, 1, 2].map(k => b[k] + 0.5 * t * (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k]))));
    };
    const line = Array.from({ length: M + 1 }, (_, j) => at(j));
    let u = [0.6, 0.1, 0.8];
    for (let j = 0; j <= M; j++){
      const e = sub(line[Math.min(j + 1, M)], line[Math.max(j - 1, 0)]), l = Math.hypot(...e) || 1, f = e.map(q => q / l), s = dot(u, f);
      u = norm([u[0] - s * f[0] + 1e-6, u[1] - s * f[1], u[2] - s * f[2]]);
      const w = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
      /* the ring between two pieces belongs to both */
      this.pieces.forEach((o, i) => {
        const row = j - i * L;
        if (row < 0 || row > L) return;
        const rp = o.geometry.attributes.position.array, rn = o.geometry.attributes.normal.array;
        for (let q = 0; q < S; q++){
          const t = 2 * Math.PI * q / S, k = 3 * (row * S + q);
          for (let c = 0; c < 3; c++){ rn[k + c] = u[c] * Math.cos(t) + w[c] * Math.sin(t); rp[k + c] = line[j][c] + Buoy.ROPE.r * rn[k + c]; }
        }
      });
    }
    for (const o of this.pieces) o.geometry.attributes.position.needsUpdate = o.geometry.attributes.normal.needsUpdate = true;
  }
}

/* The buoy as an object in the water: its shapes and its tree of parts */
function buoyObject(THREE, sea){
  const paint = (color, roughness) => new THREE.MeshStandardMaterial({ color, roughness }), group = name => Object.assign(new THREE.Group(), { name });
  const red = paint(0xc8281c, 0.45), white = paint(0xe8e6e0, 0.5), steel = paint(0x50565c, 0.6), R = Buoy.R;
  /* a can with a mast and a top mark; zero of the hull is the waterline */
  const can = group('can'), mast = group('mast'), hull = group('hull');
  const drum = (o, r0, r1, h, y, m) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 32), m); c.position.y = y; o.add(c); };
  drum(can, R, R, 1.3, -0.15, red); drum(can, 0.62, R, 0.15, 0.575, red); drum(can, R, 0.5, 0.35, -0.975, red);
  drum(can, R + 0.015, R + 0.015, 0.16, 0.3, white);
  drum(can, 0.14, 0.14, 0.8, -1.5, steel);                 /* weight that keeps it upright */
  drum(mast, 0.16, 0.42, 1.5, 1.4, red); drum(mast, 0.27, 0.32, 0.3, 1.45, white);
  drum(mast, 0.0, 0.3, 0.45, 2.37, red);
  const rope = new BuoyRope(THREE, paint(0xb09a68, 0.9)), anchor = buoyAnchor(THREE, paint);
  return new SeaObject({ object: group('buoy'), physics: new Buoy(THREE, sea, { hull, rope, anchor }), parts: [
    new SeaObject({ object: hull, parts: [can, mast].map(object => new SeaObject({ object })) }),
    new SeaObject({ object: group('rope'), parts: rope.pieces.map(object => new SeaObject({ object, thin: 2 * Buoy.ROPE.r })) }),
    new SeaObject({ object: anchor }),
  ] });
}
/* An old anchor lying in the sand: one arm and half of the shank are buried; x — toward the buoy, zero — on the floor */
function buoyAnchor(THREE, paint){
  const iron = paint(0x3a3634, 0.85), o = new THREE.Group(), body = new THREE.Group();
  const rod = (r0, r1, h, m) => new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 12), m);
  const add = (mesh, x, y, z, rx = 0, ry = 0, rz = 0) => { mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); body.add(mesh); };
  add(rod(0.07, 0.11, 2.2, iron), 0, 0, 0, 0, 0, -Math.PI / 2);                                       /* shank along x */
  add(rod(0.05, 0.05, 1.7, iron), 0.85, 0, 0, Math.PI / 2);                                           /* stock across */
  for (const s of [-1, 1]) add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), iron), 0.85, 0, 0.85 * s);
  add(new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 8, 20), iron), 1.25, 0, 0, Math.PI / 2);     /* ring */
  add(new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.09, 8, 24, 2.2), iron), -0.25, 0, 0, 0, 0, Math.PI - 1.1);   /* arms, bent toward the ring */
  for (const s of [-1, 1]){                                                                           /* flukes */
    const b = 1.1 * s, f = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.55, 4), iron);
    f.scale.z = 0.35;
    add(f, -0.25 - 0.85 * Math.cos(b), 0.85 * Math.sin(b), 0, 0, 0, s > 0 ? -0.45 : Math.PI + 0.45);
  }
  body.rotation.z = Math.asin(Buoy.RING[1] / 1.35);   /* the ring is raised toward the rope */
  o.add(body);
  return o;
}
