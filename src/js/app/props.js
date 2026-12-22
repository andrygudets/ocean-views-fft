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

  /* Rock: a ball pushed in and out by a few folded waves, darker and greener on top, where weeds grow. Its zero is its middle, half height 1.
     cols, rows — cells of the ball, waves — how many waves fold it */
  function rockGeometry(cols, rows, waves){
    const g = new THREE.SphereGeometry(1, cols, rows), p = g.attributes.position, col = new Float32Array(3 * p.count);
    const fold = (x, y, z) => {
      let s = 0, a = 0.5;
      for (let k = 0, f = 1.7; k < waves; k++, f *= 2.03, a *= 0.52)
        s += a * (1 - 2 * Math.abs(Math.sin(f * (x + 0.31 * z) + 1.3 * k + Math.sin(f * 0.8 * y + 2.1 * k)) * Math.sin(f * (z - 0.27 * y) + 2.7 * k + 0.7 * Math.sin(f * x))));
      return s;
    };
    for (let i = 0; i < p.count; i++){
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = fold(x, y, z), r = 0.86 + 0.22 * n, weed = Math.min(Math.max(0.5 * y + 0.5 * n + 0.2, 0), 1);
      p.setXYZ(i, x * r, Math.min(y * r, 1), z * r);
      const tone = 0.8 + 0.7 * n;
      col.set([0.26 * tone * (1 - 0.55 * weed), 0.24 * tone * (1 - 0.25 * weed), 0.2 * tone * (1 - 0.6 * weed)], 3 * i);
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
  /* They repeat with the period of the floor tile, 128 m: x, z of the middle, half sizes, turn. The floor is about 2 m above the depth of the waves, the
     tops stay 4 m above that depth: the depth is at least 1.3 of the wave height + 9 m, so no trough bares them */
  const TILE = 128, ROCKS = [[9, -7, 3.2, 2.6, 2.4, 0.4], [14.5, -10.5, 1.7, 1.6, 1.5, 2.1], [57, 41, 4.2, 2.7, 3.1, 1.2], [-44, 30, 2.6, 2.2, 3.4, 2.9], [-31, -52, 3.6, 2.5, 2.7, 4.0], [38, -47, 2.2, 1.9, 2.0, 5.2]];
  /* Two levels of detail: the full one nearer than NEAR, m; the rough one over 7 × 7 tiles */
  const NEAR = 45, SIDE = 7, stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const kinds = [[128, 88, 7], [24, 16, 5]].map(a => new THREE.InstancedMesh(rockGeometry(...a), stone, ROCKS.length * SIDE * SIDE));
  const rocks = new THREE.Group(), UP = new THREE.Vector3(0, 1, 0);
  rocks.add(...kinds);
  for (const o of kinds) o.frustumCulled = false;
  const shapes = ROCKS.map(([x, z, sx, sy, sz, turn]) => new THREE.Matrix4().compose(new THREE.Vector3(x, 4 - sy, z), new THREE.Quaternion().setFromAxisAngle(UP, turn), new THREE.Vector3(sx, sy, sz)));
  const M = new THREE.Matrix4(), laid = { x: NaN, z: NaN };
  /* All the rocks around the camera (x, z), anew only after every few metres of its way: what is outside the frame the graphics card drops itself. Their places are counted from the
     tile of the camera: small numbers for the shader */
  function lay(x, z){
    if (Math.hypot(x - laid.x, z - laid.z) < 4) return;
    laid.x = x; laid.z = z;
    const ci = Math.round(x / TILE), cj = Math.round(z / TILE), n = [0, 0], h = (SIDE - 1) / 2;
    rocks.position.x = ci * TILE; rocks.position.z = cj * TILE;
    for (let j = -h; j <= h; j++) for (let i = -h; i <= h; i++) ROCKS.forEach((q, a) => {
      const k = Math.hypot((ci + i) * TILE + q[0] - x, (cj + j) * TILE + q[1] - z) < NEAR ? 0 : 1;
      M.copy(shapes[a]); M.elements[12] += i * TILE; M.elements[14] += j * TILE;
      kinds[k].setMatrixAt(n[k]++, M);
    });
    kinds.forEach((o, k) => { o.count = n[k]; o.visible = n[k] > 0; o.instanceMatrix.needsUpdate = true; o.computeBoundingBox(); });
  }

  const buoy = new Buoy(THREE, sea);
  scene.add(rocks, ...buoy.objects);
  for (const o of [rocks, ...buoy.objects]) sea.addSolid(o);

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
      buoy.update(stand && on.buoy.checked, P, time, dt, [e[12], e[13], e[14]]);
      rocks.visible = stand && on.rocks.checked;
      rocks.position.y = -P.depth;
      if (rocks.visible) lay(e[12], e[14]);
    },
  };
}
