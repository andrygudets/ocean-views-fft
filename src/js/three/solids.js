/* Many different solid objects in one batch of three.js (BatchedMesh). Each is an object of its own: shape, place, box, level of detail, and whether it is seen — directly, through the
   surface or in it (js/scene/objects.js). They stand in a small tree: cells of CELL m, so most of them are dropped by whole cells.
     shapes — for each shape its levels of detail, the finest first: [geometry, …], of the unit size; errors — how far the surface of a level is from the true one, in units
     color — the share of light they reflect, linear, while an image of a texture of the material has not come. Where they are seen at all is known by the sides of their shapes (js/three/cube.js): one cube a shape, drawn when
       the first object of this shape may be seen, and turned with every object
     measure(id, floor) — the true size of an object, once: what stands above the floor, in its own turn. Until then its box is taken
     move(id, dy) — one object up or down, before its measure
     sea.addSolids(set) — into the water; set.object — into the scene */
class SolidSet {
  static CELL = 64;
  constructor(THREE, { shapes, errors, material, max, color = [1, 1, 1] }){
    let v = 0, n = 0;
    for (const s of shapes) for (const g of s){ v += g.attributes.position.count; n += g.index.count; }
    const b = this.object = new THREE.BatchedMesh(max, v, n, material);
    b.frustumCulled = false; b.sortObjects = false;   /* one by one they are culled by the camera of each picture */
    this.levels = shapes.map(s => s.map(g => b.addGeometry(g)));
    this.boxes = shapes.map(s => { s[0].computeBoundingBox(); return s[0].boundingBox.clone(); });
    this.errors = errors; this.max = max; this.color = color;
    this.slots = Array.from({ length: max }, () => { const i = b.addInstance(this.levels[0][0]); b.setVisibleAt(i, false); return i; });
    this.B = new THREE.Box3(); this.M = new THREE.Matrix4();
    this.all = []; this.cells = [];
    this.looks = shapes.map(s => s[Math.min(1, s.length - 1)]);   /* the second level of every shape: for its cube and for the measure */
    this.cubes = shapes.map(() => null);
    this.forms = new Map();   /* by id */
  }
  /* The true size of object id: floor — height below which it is buried, in the numbers of its matrix. Its middle and half sizes along its own axes. The object stands
     still, so this is counted once and kept */
  measure(id, floor){
    const q = this.all.find(o => o.id === id);
    if (!q || this.forms.has(id)) return;
    const g = this.looks[q.shape], p = g.attributes.position.array, i = g.index.array, e = q.world, n = p.length / 3, v = new Float32Array(3 * n), l = Math.hypot(e[0], e[2]) || 1, ax = e[0] / l, az = e[2] / l;
    for (let k = 0; k < n; k++){   /* along its axis, up, across */
      const a = p[3 * k], b = p[3 * k + 1], d = p[3 * k + 2], x = e[0] * a + e[4] * b + e[8] * d, z = e[2] * a + e[6] * b + e[10] * d;
      v[3 * k] = x * ax + z * az; v[3 * k + 1] = e[1] * a + e[5] * b + e[9] * d + e[13]; v[3 * k + 2] = z * ax - x * az;
    }
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let t = 0; t < i.length; t += 3){
      const A = 3 * i[t], B = 3 * i[t + 1], C = 3 * i[t + 2];
      if ((v[A + 1] + v[B + 1] + v[C + 1]) / 3 < floor) continue;
      for (const k of [A, B, C]) for (let j = 0; j < 3; j++){ const w = j === 1 ? Math.max(v[k + 1], floor) : v[k + j]; lo[j] = Math.min(lo[j], w); hi[j] = Math.max(hi[j], w); }
    }
    if (lo[0] > hi[0]){ this.forms.set(id, { buried: true }); q.form = this.forms.get(id); return; }   /* nothing of it is above the floor */
    const W = hi[0] - lo[0], D = hi[2] - lo[2], a = 0.5 * (lo[0] + hi[0]), d = 0.5 * (lo[2] + hi[2]);
    const x = e[12] + a * ax - d * az, z = e[14] + a * az + d * ax, hx = Math.hypot(0.5 * W * ax, 0.5 * D * az), hz = Math.hypot(0.5 * W * az, 0.5 * D * ax);
    this.forms.set(id, { lo: [x - hx, lo[1], z - hz], hi: [x + hx, hi[1], z + hz], axis: [ax, az], half: [0.5 * W, 0.5 * D] });
    q.form = this.forms.get(id);
  }
  /* Lays the objects out anew. list — { id, shape, matrix (its place in the world), size, glow (its own brightness, linear, if it gives light) }; origin — [x, y, z] the numbers for the graphics card are counted from, near the camera */
  lay(list, origin){
    const b = this.object, cells = new Map();
    b.position.set(...origin);
    this.origin = origin;
    this.all = list.slice(0, this.max).map((o, k) => {
      const m = this.M.copy(o.matrix), e = m.elements;
      this.B.copy(this.boxes[o.shape]).applyMatrix4(m);
      const q = { id: o.id, shape: o.shape, size: o.size, glow: o.glow || 0, scale: 1, slot: this.slots[k], world: [...o.matrix.elements], form: this.forms.get(o.id), lo: this.B.min.toArray(), hi: this.B.max.toArray() };
      e[12] -= origin[0]; e[13] -= origin[1]; e[14] -= origin[2];
      b.setMatrixAt(q.slot, m);
      q.matrix = m.clone();
      q.foot = [0.5 * (q.lo[0] + q.hi[0]) - origin[0], q.lo[1] - origin[1], 0.5 * (q.lo[2] + q.hi[2]) - origin[2]];   /* it shrinks to the middle of its foot */
      const key = Math.floor(o.matrix.elements[12] / SolidSet.CELL) + ',' + Math.floor(o.matrix.elements[14] / SolidSet.CELL);
      let c = cells.get(key);
      if (!c) cells.set(key, c = { lo: [...q.lo], hi: [...q.hi], glows: false, size: 0, items: [] });   /* size — of its largest object, the square of the diagonal of the box, m² */
      for (let i = 0; i < 3; i++){ c.lo[i] = Math.min(c.lo[i], q.lo[i]); c.hi[i] = Math.max(c.hi[i], q.hi[i]); }
      if (q.glow > 0) c.glows = true;
      c.size = Math.max(c.size, (q.hi[0] - q.lo[0]) ** 2 + (q.hi[1] - q.lo[1]) ** 2 + (q.hi[2] - q.lo[2]) ** 2);
      c.items.push(q);
      return q;
    });
    this.cells = [...cells.values()];
    if (this.forms.size > 4 * this.max){ const near = new Set(this.all.map(q => q.id)); for (const id of this.forms.keys()) if (!near.has(id)) this.forms.delete(id); }
  }
  /* Object id up or down by dy, m, until the next lay. Before its measure: that is of the place where the object stands */
  move(id, dy){
    const q = this.all.find(o => o.id === id), c = this.cells.find(c => c.items.includes(q));
    for (const v of [q.world, q.matrix.elements]) v[13] += dy;
    for (const v of [q.lo, q.hi, q.foot]) v[1] += dy;
    c.lo[1] = Math.min(c.lo[1], q.lo[1]); c.hi[1] = Math.max(c.hi[1], q.hi[1]);
    q.scale = 1;
    this.object.setMatrixAt(q.slot, q.matrix);
  }
  /* All of them up or down with the floor, m */
  lift(y){ this.y = y; this.object.position.y = this.origin[1] + y; }
  /* The sides of object q along the axes of the world, null while its cube cannot be drawn; cubes — SideCubes */
  sidesOf(q, cubes){
    if (!this.cubes[q.shape]){
      const g = this.looks[q.shape];
      this.cubes[q.shape] = cubes.of({ geometry: g, material: this.object.material });
      g.dispose();   /* the batch has a copy of its own */
    }
    return this.cubes[q.shape] && SideCubes.turned(this.cubes[q.shape], q.world);
  }
  /* The objects that may be seen; near(box, keep, size) — the coarse test (nearObject, js/api.js), of a cell, then of what stands in it; rests(id) — the object is left out of this frame (objectRests, js/scene/objects.js). The sides of an object are counted once, at its first time here after the lay */
  gather(near, out, cubes, rests){
    const y = this.y || 0, up = q => ({ lo: [q.lo[0], q.lo[1] + y, q.lo[2]], hi: [q.hi[0], q.hi[1] + y, q.hi[2]] });
    for (const c of this.cells){
      if (!near(up(c), c.glows, c.size)) continue;
      for (const q of c.items){
        if ((q.form && q.form.buried) || rests(q.id)) continue;
        const f = q.form, b = up(f || q);
        if (near(b, q.glow > 0)) out.push({ id: q.id, ...b, glow: q.glow, color: this.color, sides: q.sides || (q.sides = this.sidesOf(q, cubes)), form: f, of: this, q });
      }
    }
  }
  /* Before a picture: shows the objects of list, [{ q, detail, size — 0…1 }], each at the coarsest level whose error is below its detail */
  show(list){
    const b = this.object;
    for (const s of this.shown || []) b.setVisibleAt(s, false);
    this.shown = list.map(({ q, detail, size }) => {
      const s = Math.max(Math.round(32 * size) / 32, 0.03);
      if (s !== q.scale){
        q.scale = s;
        const m = this.M.makeScale(s, s, s), e = m.elements;
        for (let i = 0; i < 3; i++) e[12 + i] = q.foot[i] * (1 - s);
        b.setMatrixAt(q.slot, m.multiply(q.matrix));
      }
      let k = 0;
      while (k < this.errors.length - 1 && this.errors[k + 1] * q.size < detail) k++;
      b.setGeometryIdAt(q.slot, this.levels[q.shape][k]);
      b.setVisibleAt(q.slot, true);
      return q.slot;
    });
    b.visible = list.length > 0;
  }
}
