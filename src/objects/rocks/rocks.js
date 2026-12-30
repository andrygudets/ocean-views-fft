/* Rocks on the sea floor, many different ones in one SolidSet (webgl/three/solids.js), and single stones at the places a scene names. The material is that of three.js and knows nothing of the ocean. */
const { THREE, SolidSet, core } = kit;

/* Rocks: SHAPES different ones, each a ball pushed in and out by folded waves of its own, darker and greener on top, where weeds grow; half height 1, zero in the middle.
   Their number bounds the shape of a stone in module.json. Four levels of detail: cells around and along the ball, number of waves; errors — how far such a level is from the true surface, in its half sizes */
const SHAPES = 24, LEVELS = [[96, 64, 7], [48, 32, 6], [24, 16, 5], [12, 8, 4]], ERRORS = [0.008, 0.025, 0.07, 0.16];
const chance = seed => () => { seed = Math.imul(seed ^ seed >>> 15, seed | 1); seed ^= seed + Math.imul(seed ^ seed >>> 7, seed | 61); return ((seed ^ seed >>> 14) >>> 0) / 4294967296; };
function rockGeometry(shape, [cols, rows, waves]){
  const g = new THREE.SphereGeometry(1, cols, rows), p = g.attributes.position, col = new Float32Array(3 * p.count), rnd = chance(7919 * (shape + 1)), W = [];
  for (let k = 0; k < 8; k++) W.push([0.2 + 0.5 * rnd(), 0.5 * rnd(), 6.28 * rnd(), 6.28 * rnd(), 0.5 + 0.5 * rnd()]);
  const flat = 0.75 + 0.5 * rnd(), rough = 0.16 + 0.14 * rnd(), hue = rnd(), cut = 0.6 + 0.5 * rnd(), lean = 0.35 * (rnd() - 0.5);
  const fold = (x, y, z) => {
    let s = 0, a = 0.5;
    for (let k = 0, f = 1.2 + 0.8 * W[0][4]; k < waves; k++, f *= 2.03, a *= 0.52){
      const [u, v, b, c, e] = W[k];
      s += a * (1 - 2 * Math.abs(Math.sin(f * (x + u * z) + b + e * Math.sin(f * 0.8 * y + c)) * Math.sin(f * (z - v * y) + c + 0.7 * Math.sin(f * x + b))));
    }
    return s;
  };
  for (let i = 0; i < p.count; i++){
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = fold(x, y, z), r = 0.84 + rough * n, weed = Math.min(Math.max(0.5 * y + 0.5 * n + 0.2, 0), 1);
    p.setXYZ(i, x * r + lean * y, Math.min(Math.sign(y) * Math.pow(Math.abs(y), flat) * r, cut), z * r);
    const tone = 0.8 + 0.7 * n;
    col.set([(0.22 + 0.08 * hue) * tone * (1 - 0.55 * weed), 0.24 * tone * (1 - 0.25 * weed), (0.24 - 0.07 * hue) * tone * (1 - 0.6 * weed)], 3 * i);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = g.attributes.normal;   /* the two edges of the ball where it closes get one normal */
  for (let j = 0; j <= rows; j++){
    const a = j * (cols + 1), b = a + cols, v = new THREE.Vector3(m.getX(a) + m.getX(b), m.getY(a) + m.getY(b), m.getZ(a) + m.getZ(b)).normalize();
    m.setXYZ(a, v.x, v.y, v.z); m.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

/* Where they lie: every tile of the floor, 128 m, has its own rocks by its number, so nothing repeats; the stones of the scene stand among them. The sand is about 2 m above the depth of the waves, the tops
   stand 4 m above that depth: the depth is at least 1.3 of the wave height + 9 m, so no trough bares them. Where the ground is lower, on the slopes of a map of heights, a rock whose foot is over the ground goes down to it
   (settle, below); up it never goes: on a shoal the sand covers it. In the world, the height — above the depth of the waves */
const TILE = 128, SIDE = 7, UP = new THREE.Vector3(0, 1, 0);
const one = (id, x, z, sx, sy, sz, turn, shape) => ({ id, shape, size: Math.max(sx, sy, sz),
  matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, 4 - sy, z), new THREE.Quaternion().setFromAxisAngle(UP, turn), new THREE.Vector3(sx, sy, sz)) });

/* id goes into the names of the rocks: the core knows a solid by its name among all that stand in the water (webgl/scene/objects.js) */
function create({ per, stones }, id){
  function rocksOf(i, j){
    const rnd = chance(Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ 83492791), out = [];
    for (let k = 0; k < per; k++){
      const s = 0.6 + 3.4 * rnd() * rnd();
      out.push(one(`${id} ${i} ${j} ${k}`, (i + rnd() - 0.5) * TILE, (j + rnd() - 0.5) * TILE, s * (0.8 + 0.5 * rnd()), Math.min(1.2 + 0.45 * s * (0.7 + 0.6 * rnd()), 3), s * (0.8 + 0.5 * rnd()), 6.28 * rnd(), Math.floor(SHAPES * rnd())));
    }
    stones.forEach(({ at: [x, z], size: [sx, sy, sz], turn, shape }, k) => { if (Math.round(x / TILE) === i && Math.round(z / TILE) === j) out.push(one(`${id} stone ${k}`, x, z, sx, sy, sz, turn, shape)); });
    return out;
  }
  const laid = { i: NaN, j: NaN }, floors = core.medium.floor(64), SKIRT = 0.3;   /* the sand slopes under a rock: a little lower than at its middle, m */
  let asked = null, answered = null;
  const sunk = new Map();   /* by the name of a rock: how far it has gone down to the ground, m, below 0 */
  const rocks = new SolidSet(THREE, { shapes: Array.from({ length: SHAPES }, (_, k) => LEVELS.map(l => rockGeometry(k, l))), errors: ERRORS, max: Math.max(SIDE * SIDE * per + stones.length, 1), color: [0.22, 0.2, 0.17],
    material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }) });
  /* The tiles around the camera (x, z), anew when it comes to another one */
  function lay(x, z){
    const ci = Math.round(x / TILE), cj = Math.round(z / TILE), h = (SIDE - 1) / 2, list = [];
    if (ci === laid.i && cj === laid.j) return;
    laid.i = ci; laid.j = cj;
    for (let j = -h; j <= h; j++) for (let i = -h; i <= h; i++) list.push(...rocksOf(ci + i, cj + j));
    for (const o of list) o.matrix.elements[13] += sunk.get(o.id) || 0;
    rocks.lay(list, [ci * TILE, 0, cj * TILE]);
    for (const id of sunk.keys()) if (!rocks.forms.has(id)) sunk.delete(id);   /* one that the set has forgotten is asked about anew, at its first height */
  }
  /* The ground under a rock is known now: a rock that hangs over it goes down until its foot is in the sand; then its true size is counted, there */
  function settle(id, ground){
    const q = rocks.all.find(o => o.id === id), dy = q ? ground - SKIRT - q.lo[1] : 0;
    if (dy < -SKIRT){ rocks.move(id, dy); sunk.set(id, (sunk.get(id) || 0) + dy); }
    rocks.measure(id, ground - SKIRT);
  }

  /* The true size of every rock, once: the floor at its place is asked for from the graphics card, 64 rocks a time. The answer is counted from the mean level of
     the water, the rocks from the depth of the waves, and it has to be the depth of the frame of the question, a later one than this: if it has changed on the way (asked.moved), the
     answer is dropped and the rocks are asked about again */
  function measure(P){
    const a = floors.read();
    if (a && a !== answered && asked){ answered = a; if (!asked.moved) asked.forEach((q, i) => settle(q.id, a.y[i] + asked.depth)); asked = null; }
    if (asked) return;
    const next = rocks.all.filter(q => !q.form).slice(0, 64);
    if (next.length){ floors.at(next.map(q => [q.world[12], q.world[14]])); asked = Object.assign(next, { depth: P.depth, moved: false }); }
  }

  return { trees: [], sets: [rocks], rows: [],
    update({ P, eye }, on){
      if (asked && (!on || P.depth !== asked.depth)) asked.moved = true;   /* off, they do not see the depth change */
      if (on){ lay(eye[0], eye[2]); rocks.lift(-P.depth); measure(P); }
      rocks.on = rocks.object.visible = on;
    },
    solid([x, y, z]){   /* a rock counts as an ellipsoid in its measured box */
      let s = Infinity;
      for (const { form: f } of rocks.all){
        if (!f || f.buried) continue;
        const dx = x - 0.5 * (f.lo[0] + f.hi[0]), dz = z - 0.5 * (f.lo[2] + f.hi[2]), h = [f.half[0], 0.5 * (f.hi[1] - f.lo[1]), f.half[1]];
        if (Math.hypot(dx, dz) > h[0] + h[2] + 2) continue;
        const v = [dx * f.axis[0] + dz * f.axis[1], y - rocks.y - f.lo[1] - h[1], dz * f.axis[0] - dx * f.axis[1]], k = Math.hypot(...v.map((a, i) => a / h[i])), g = Math.hypot(...v.map((a, i) => a / h[i] ** 2));
        s = Math.min(s, g > 1e-6 ? k * (k - 1) / g : -Math.min(...h));
      }
      return s;
    },
    free(){ floors.free(); },
  };
}
