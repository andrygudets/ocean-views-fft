/* Objects of the three.js page in the Caribbean, an example of foreign objects in the water: a buoy at the start of the world (js/app/buoy.js) and rocks on
   the floor. Each has a checkbox in the panel, shown only for that sea and with
   the floor on: without a floor there is nothing for them to stand on. The materials are those of three.js and know nothing of the ocean. */
function caribProps(THREE, sea, scene){
  /* The checkboxes, in the group of the floor */
  Object.assign(I18N, {
    buoy: ['Buoy', 'Буй'], buoyTip: ['At the start point, on an anchor. Only with the floor on', 'В начальной точке, на якоре. Только с включённым дном'],
    rocks: ['Rocks', 'Скалы'], rocksTip: ['On the sea floor, only with the floor on', 'На дне, только с включённым дном'],
  });
  const place = document.getElementById('bottom').closest('.group'), rows = {}, on = {};
  for (const id of ['buoy', 'rocks']){
    const row = rows[id] = document.createElement('div'), label = document.createElement('label'), box = on[id] = document.createElement('input');
    row.className = 'row'; row.style.display = 'none';
    label.htmlFor = box.id = id; label.dataset.i18n = id; label.dataset.i18nTitle = id + 'Tip';
    box.type = 'checkbox'; box.checked = true;
    box.addEventListener('input', () => { still.view = 'changed'; });   /* on pause the frame is drawn anew (js/app/main.js) */
    row.append(label, box); place.append(row);
  }
  applyLang();
  document.getElementById('sea').addEventListener('change', e => { for (const id in on) on[id].checked = e.target.value === 'carib'; });

  /* Rocks: SHAPES different ones, each a ball pushed in and out by folded waves of its own, darker and greener on top, where weeds grow; half height 1, zero in the middle.
     Four levels of detail: cells around and along the ball, number of waves; errors — how far such a level is from the true surface, in its half sizes */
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
  /* Where they lie: every tile of the floor, 128 m, has its own rocks by its number, so nothing repeats; two stand by the buoy. The floor is about 2 m above the depth of the waves, the tops
     stay 4 m above that depth: the depth is at least 1.3 of the wave height + 9 m, so no trough bares them. In the world, the height — above the depth of the waves */
  const TILE = 128, SIDE = 7, PER = 14, UP = new THREE.Vector3(0, 1, 0);
  const one = (id, x, z, sx, sy, sz, turn, shape) => ({ id, shape, size: Math.max(sx, sy, sz),
    matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, 4 - sy, z), new THREE.Quaternion().setFromAxisAngle(UP, turn), new THREE.Vector3(sx, sy, sz)) });
  function rocksOf(i, j){
    const rnd = chance(Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ 83492791), out = [];
    for (let k = 0; k < PER; k++){
      const s = 0.6 + 3.4 * rnd() * rnd();
      out.push(one(`rock ${i} ${j} ${k}`, (i + rnd() - 0.5) * TILE, (j + rnd() - 0.5) * TILE, s * (0.8 + 0.5 * rnd()), Math.min(1.2 + 0.45 * s * (0.7 + 0.6 * rnd()), 3), s * (0.8 + 0.5 * rnd()), 6.28 * rnd(), Math.floor(SHAPES * rnd())));
    }
    if (i === 0 && j === 0) out.push(one('rock by the buoy', 9, -7, 3.2, 2.6, 2.4, 0.4, 0), one('stone by the buoy', 14.5, -10.5, 1.7, 1.6, 1.5, 2.1, 1));
    return out;
  }
  const laid = { i: NaN, j: NaN }, floors = sea.floorQuery(), SKIRT = 0.3;   /* the sand slopes under a rock: a little lower than at its middle, m */
  let asked = null, answered = null;
  let rocks = null;
  /* The tiles around the camera (x, z), anew when it comes to another one. The shapes are built when the rocks are first needed */
  function lay(x, z){
    if (!rocks){
      rocks = new SolidSet(THREE, { shapes: Array.from({ length: SHAPES }, (_, k) => LEVELS.map(l => rockGeometry(k, l))), errors: ERRORS, max: SIDE * SIDE * PER + 2, color: [0.22, 0.2, 0.17],
        material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }) });
      scene.add(rocks.object); sea.addSolids(rocks);
    }
    const ci = Math.round(x / TILE), cj = Math.round(z / TILE), h = (SIDE - 1) / 2, list = [];
    if (ci === laid.i && cj === laid.j) return;
    laid.i = ci; laid.j = cj;
    for (let j = -h; j <= h; j++) for (let i = -h; i <= h; i++) list.push(...rocksOf(ci + i, cj + j));
    rocks.lay(list, [ci * TILE, 0, cj * TILE]);
  }

  /* The true size of every rock, once: the floor at its place is asked for from the graphics card, 64 rocks a time */
  function measure(P, time){
    const a = floors.read();
    if (a && a !== answered && asked){ answered = a; asked.forEach((q, i) => rocks.measure(q.id, a.y[i] + asked.depth - SKIRT)); asked = null; }
    if (asked) return;
    const next = rocks.all.filter(q => !q.form).slice(0, 64);
    if (next.length && floors.ask(next.map(q => [q.world[12], q.world[14]]), P, time)) asked = Object.assign(next, { depth: P.depth });
  }

  const buoy = buoyObject(THREE, sea);
  scene.add(buoy.object); sea.addObject(buoy);

  let last = 0, before = null;
  return {
    /* After the step of the ocean, before sea.prepare */
    update(P, time, camera){
      const stand = P.sea === 'carib' && !!P.bottom, e = camera.matrixWorld.elements;
      /* the floor is switched off — so are they; the choice of this sea brings both back, as it does every setting */
      if (stand !== before){
        for (const id in rows){
          rows[id].style.display = stand ? '' : 'none';
          if (!stand) on[id].checked = false;
        }
        before = stand;
      }
      const dt = Math.min(Math.max(time - last, 0), 0.05);
      last = time;
      buoy.update({ P, time, dt, eye: [e[12], e[13], e[14]] }, stand && on.buoy.checked);
      const stones = stand && on.rocks.checked;
      if (stones){ lay(e[12], e[14]); rocks.lift(-P.depth); measure(P, time); }
      if (rocks) rocks.on = rocks.object.visible = stones;
    },
  };
}
