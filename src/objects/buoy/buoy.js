/* The look of a buoy, an object made of parts (common/objects/seaobject.js): the hull — a can, a mast on it and the lens of the lantern on top; one that floats has also the rope — a chain of pieces, and the anchor. Where they
   stand is counted by BuoyPhysics (buoyphysics.js), for a sunken one by SunkenBuoy (sunken.js), how the lantern shines — by Lantern (lantern.js), here their numbers are only shown; the sizes are those of BuoyPhysics too. */
/* The rope as a tube through the points of the chain, a smooth line (Catmull — Rom); the ring of vertices is carried along it without a twist. PIECES meshes one after another, each a part with a box of its own */
class BuoyRope {
  static PIECES = 6; static K = 4; static S = 6;   /* rings per link of the chain, vertices of a ring */
  constructor(THREE, material){
    const { PIECES, K, S } = BuoyRope, L = this.rings = BuoyPhysics.N * K / PIECES;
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
          for (let c = 0; c < 3; c++){ rn[k + c] = u[c] * Math.cos(t) + w[c] * Math.sin(t); rp[k + c] = line[j][c] + BuoyPhysics.ROPE.r * rn[k + c]; }
        }
      });
    }
    for (const o of this.pieces) o.geometry.attributes.position.needsUpdate = o.geometry.attributes.normal.needsUpdate = true;
  }
}

const LENS_Y = 2.75, LENS_GLOW = 8;   /* the middle of the lens above the waterline, m; its brightness when the lantern shines, linear */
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
  body.rotation.z = Math.asin(BuoyPhysics.RING[1] / 1.35);   /* the ring is raised toward the rope */
  o.add(body);
  return o;
}

/* The shape of the hull, the only one: sections from below, [height over the waterline, radius], m; two at one height — a step (common/objects/hull.js). It is drawn by them, and by them the card counts its buoyancy and where the water stands on it.
   The weight that keeps it upright, a cone, the can, its shoulder; the mast and the top mark */
const SHAPE = [[-1.9, 0.14], [-1.15, 0.14], [-1.15, 0.5], [-0.8, BuoyPhysics.R], [0.5, BuoyPhysics.R], [0.65, 0.62], [0.65, 0.42], [2.15, 0.16], [2.15, 0.3], [2.6, 0]];
/* The buoy as an object in the water: its shapes, its tree of parts, and what moves them; its lines in the panel — the state of the lantern and, while it is not off, the reach of its lamp (common/scene/lamps.js) */
function create(params, id){
  const { THREE, SeaObject, core } = kit, { medium } = core;
  const paint = (color, roughness) => new THREE.MeshStandardMaterial({ color, roughness }), group = name => Object.assign(new THREE.Group(), { name });
  const coat = paint(new THREE.Color().setRGB(...params.paint), 0.45), white = paint(0xe8e6e0, 0.5), steel = paint(0x50565c, 0.6), R = BuoyPhysics.R;
  /* a can with a mast and a top mark; zero of the hull is the waterline */
  const can = group('can'), mast = group('mast'), lens = group('lens'), hull = group('hull');
  const drum = (o, r0, r1, h, y, m) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 32), m); c.position.y = y; o.add(c); };
  SHAPE.forEach(([y, r], i) => { const [a, q] = SHAPE[i - 1] || [y]; if (y > a) drum(y > 0.65 ? mast : can, r, q, y - a, (a + y) / 2, i > 1 ? coat : steel); });
  drum(can, R + 0.015, R + 0.015, 0.16, 0.3, white);
  drum(mast, 0.27, 0.32, 0.3, 1.45, white);
  drum(mast, 0.03, 0.03, 0.18, 2.585, steel);              /* stem of the lens */
  const hue = new THREE.Color().setRGB(...params.color), glass = Object.assign(paint(hue.clone().multiplyScalar(0.1), 0.15), { emissive: hue, emissiveIntensity: 0 });   /* unlit it is dark glass of the colour of its light */
  drum(lens, 0.09, 0.09, 0.16, LENS_Y, glass);
  const rope = params.sunk ? null : new BuoyRope(THREE, paint(0xb09a68, 0.9)), anchor = params.sunk ? null : buoyAnchor(THREE, paint);
  const lantern = new Lantern({ ...params, state: params.lantern }), bulb = new SeaObject({ object: lens, lampOf: lantern.lamp });
  const body = params.sunk ? new SunkenBuoy(medium, params.turn) : new BuoyPhysics(medium), upright = new THREE.Vector3(0, 1, 0), axis = new THREE.Vector3();
  body.home = params.at;
  const physics = {
    update(node, { P, time, dt, eye }){
      body.step({ P, time, dt });
      if (!body.pos){ hull.visible = false; return; }   /* the sunken one, until the floor has answered; its lamp is dark */
      hull.position.set(...body.pos);
      hull.quaternion.setFromUnitVectors(upright, axis.set(...body.up));
      hull.visible = Math.hypot(...sub(eye, body.pos)) > 2.2;   /* not from inside: the boat of the page starts here too */
      if (!params.sunk){
        anchor.position.set(...body.anchor.at);
        anchor.rotation.y = body.anchor.turn;
        rope.draw(body.x);
      }
      lantern.step(time, body.pos.map((v, i) => v + LENS_Y * body.up[i]));
      bulb.glow = glass.emissiveIntensity = LENS_GLOW * lantern.shine;
    },
    stop(){ body.stop(); lantern.lamp.power = 0; },
  };
  /* The lamp belongs to the whole, which stands at the zero of the world: it shines also while the hull is hidden from an eye close to it */
  const buoy = new SeaObject({ object: group(id), physics, lamps: [lantern.lamp], parts: [
    new SeaObject({ object: hull, parts: [...[can, mast].map(object => new SeaObject({ object })), bulb] }),
    ...(params.sunk ? [] : [
      new SeaObject({ object: group('rope'), parts: rope.pieces.map(object => new SeaObject({ object, thin: 2 * BuoyPhysics.ROPE.r })) }),
      new SeaObject({ object: anchor }),
    ]),
  ] });
  return { trees: [buoy], sets: [], 
    /* beyond the end of the picture it is out of the water: there its physics would be counted for nobody, and it starts anew when the eye comes back */
    update(world, on){ buoy.update(world, on && Math.hypot(world.eye[0] - params.at[0], world.eye[2] - params.at[1]) < core.pictureEnd); }, free(){ body.free(); }, rows: [
    { key: 'lantern', type: 'range', min: 0, max: 2, step: 1, names: [['off', 'выкл'], ['flashes', 'мигает'], ['steady', 'горит']],   /* in the order of Lantern.STATES */
      title: ['Lantern', 'Фонарь'], tip: ['Light on the buoy: off, flashes, burns steadily', 'Огонь на буе: выключен, мигает, горит постоянно'],
      get: () => Lantern.STATES.indexOf(lantern.state), set(v){ lantern.state = Lantern.STATES[v]; }, shown: () => true },
    { key: 'reach', type: 'range', min: 0, max: 1, step: 0.05, title: ['Lantern light', 'Свет фонаря'],
      tip: ['How far the light of the lantern reaches: 1 — while it adds 2/255 to the screen, 0 — it lights nothing around', 'Как далеко светит фонарь: 1 — пока его вклад на экране не меньше 2/255, 0 — ничего вокруг не освещает'],
      get: () => lantern.lamp.reach, set(v){ lantern.lamp.reach = v; }, shown: () => lantern.state !== 'off' },
  ] };
}
