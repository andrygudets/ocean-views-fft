/* Many different solid objects in one batch of three.js (BatchedMesh). Each is an object of its own: shape, place, box, level of detail, and whether it is seen — directly, through the
   surface or in it (js/scene/objects.js). They stand in a small tree: cells of CELL m, so most of them are dropped by whole cells.
     shapes — for each shape its levels of detail, the finest first: [geometry, …], of the unit size; errors — how far the surface of a level is from the true one, in units
     color — the share of light they reflect, linear, while an image of a texture of the material has not come. Where they are seen at all is known by the sides of their shapes (js/three/cube.js): one cube a shape, drawn when
       the first object of this shape may be seen, and turned with every object
     measure(id, floor) — the true size of an object, once: what stands above the floor, in its own turn. Until then its box is taken
     move(id, dy) — one object up or down, before its measure
     prints — for a set that has far more objects than can be drawn: from afar they are seen by their prints on the ground (js/scene/imprint.js). In the constructor { tile, places } as there; the pictures are made of its shapes. The objects
       of such a set come with their true sizes, form
     A change of level goes smoothly, in FADE s: the old level goes away by points of the picture and the new one comes in at the same points, so the object is solid all the time. What has only just become large enough to be drawn (edge)
       comes and goes in the same way, over its print
     sea.addSolids(set) — into the water; set.object — into the scene */
class SolidSet {
  static CELL = 64; static FADE = 0.4; static GHOSTS = 48;   /* GHOSTS — places in the batch for the old levels: when all are taken, the change is at once */
  constructor(THREE, { shapes, errors, material, max, color = [1, 1, 1], prints = null }){
    let v = 0, n = 0;
    for (const s of shapes) for (const g of s){ v += g.attributes.position.count; n += g.index.count; }
    const b = this.object = new THREE.BatchedMesh(max + (errors.length > 1 ? SolidSet.GHOSTS : 0), v, n, SolidSet.fading(material));
    b.frustumCulled = false; b.sortObjects = true;   /* one by one they are culled by the camera of each picture; the nearest first, for they hide each other */
    this.levels = shapes.map(s => s.map(g => b.addGeometry(g)));
    this.boxes = shapes.map(s => { s[0].computeBoundingBox(); return s[0].boundingBox.clone(); });
    this.errors = errors; this.max = max; this.color = color;
    this.slots = Array.from({ length: max }, () => { const i = b.addInstance(this.levels[0][0]); b.setVisibleAt(i, false); return i; });
    this.ghosts = errors.length > 1 ? Array.from({ length: SolidSet.GHOSTS }, () => { const i = b.addInstance(this.levels[0][0]); b.setVisibleAt(i, false); return i; }) : [];
    this.ways = new Map(); this.shares = new Map(); this.tint = new THREE.Vector4(1, 1, 1, 1);   /* ways — way an object is seen → what was drawn so in the last picture; shares — place in the batch → the share of its points now, not 1 */
    for (const i of [...this.slots, ...this.ghosts]) b.setColorAt(i, this.tint);
    this.B = new THREE.Box3(); this.M = new THREE.Matrix4();
    this.all = []; this.cells = [];
    this.looks = shapes.map(s => s[Math.min(1, s.length - 1)]);   /* the second level of every shape: for its cube and for the measure */
    this.cubes = shapes.map(() => null);
    this.forms = new Map();   /* by id */
    this.byId = new Map(); this.free = [...this.slots].reverse();   /* free — places in the batch where nothing stands */
    this.prints = prints && { version: 0, small: 1, ...prints, shapes: shapes.map(s => SolidSet.picture(s[Math.min(1, s.length - 1)])) };
  }
  /* The alpha of the colour of an instance is the share of its points: a — those below a, −a — those that −a has left. The pattern of the points (Jimenez 2014) has every share evenly */
  static fading(material){
    const own = material.onBeforeCompile, key = material.customProgramCacheKey;
    material.onBeforeCompile = function(shader, r){
      own.call(this, shader, r);
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
{
  float share = diffuseColor.a, point = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (share < 0.0 ? point < -share : point >= share) discard;
  diffuseColor.a = 1.0;
}`);
    };
    material.customProgramCacheKey = function(){ return 'share ' + key.call(this) + own.toString(); };
    return material;
  }
  /* A shape for its picture from above: its vertices with the colours packed into a number, its extent */
  static picture(g){
    const p = g.attributes.position, c = g.attributes.color, verts = new Float32Array(4 * p.count), byte = v => Math.round(255 * Math.min(Math.max(v, 0), 1));
    let half = 0, high = 0, round = 0;
    for (let i = 0; i < p.count; i++){
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), l = Math.hypot(x, z);
      verts.set([x, y, z, c ? byte(c.getX(i)) * 65536 + byte(c.getY(i)) * 256 + byte(c.getZ(i)) : 0x808080], 4 * i);
      if (y > 0){ half = Math.max(half, l); high = Math.max(high, y); }
      if (y > 0 && y < 0.6) round = Math.max(round, l);
    }
    return { verts, tri: new Uint32Array(g.index.array), half, high, round: 0.85 * round };
  }
  /* The true size of object id: floor — height below which it is buried, in the numbers of its matrix. Its middle and half sizes along its own axes. The object stands
     still, so this is counted once and kept */
  measure(id, floor){
    const q = this.byId.get(id);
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
  /* Lays the objects out: those that were there with the same matrix stay as they are, so a few that come and go cost little. list — { id, shape, matrix (its place in the world), size, glow (its own brightness, linear, if it gives light),
     form (its true size, as measure finds it, if it is known) }; origin — [x, y, z] the numbers for the graphics card are counted from, near the camera: with another one all is laid anew */
  lay(list, origin){
    const b = this.object, cells = new Map(), was = this.byId, moved = !this.origin || origin.some((v, i) => v !== this.origin[i]);
    b.position.set(...origin);
    this.origin = origin; this.byId = new Map();
    list = list.slice(0, this.max);
    for (const o of list){ const q = was.get(o.id); if (q && !moved && q.source === o.matrix && q.shape === o.shape){ this.byId.set(o.id, q); was.delete(o.id); } }
    for (const q of was.values()){ b.setVisibleAt(q.slot, false); this.free.push(q.slot); }
    this.all = list.map(o => {
      let q = this.byId.get(o.id);
      if (!q){
        const m = this.M.copy(o.matrix), e = m.elements;
        this.B.copy(this.boxes[o.shape]).applyMatrix4(m);
        if (o.form) this.forms.set(o.id, o.form);
        q = { id: o.id, shape: o.shape, source: o.matrix, size: o.size, glow: o.glow || 0, scale: 1, slot: this.free.pop(), world: [...o.matrix.elements], form: this.forms.get(o.id), lo: this.B.min.toArray(), hi: this.B.max.toArray() };
        e[12] -= origin[0]; e[13] -= origin[1]; e[14] -= origin[2];
        b.setMatrixAt(q.slot, m);
        q.matrix = m.clone();
        q.foot = [0.5 * (q.lo[0] + q.hi[0]) - origin[0], q.lo[1] - origin[1], 0.5 * (q.lo[2] + q.hi[2]) - origin[2]];   /* it shrinks to the middle of its foot */
        this.byId.set(o.id, q);
      }
      const key = Math.floor(q.world[12] / SolidSet.CELL) * 65536 + Math.floor(q.world[14] / SolidSet.CELL);
      let c = cells.get(key);
      if (!c) cells.set(key, c = { lo: [...q.lo], hi: [...q.hi], glows: false, size: 0, items: [] });   /* size — of its largest object, the square of the diagonal of the box, m² */
      for (let i = 0; i < 3; i++){ c.lo[i] = Math.min(c.lo[i], q.lo[i]); c.hi[i] = Math.max(c.hi[i], q.hi[i]); }
      if (q.glow > 0) c.glows = true;
      c.size = Math.max(c.size, (q.hi[0] - q.lo[0]) ** 2 + (q.hi[1] - q.lo[1]) ** 2 + (q.hi[2] - q.lo[2]) ** 2);
      c.items.push(q);
      return q;
    });
    this.cells = [...cells.values()];
    if (this.forms.size > 4 * this.max || this.prints) for (const id of this.forms.keys()) if (!this.byId.has(id)) this.forms.delete(id);
  }
  /* Object id up or down by dy, m, until the next lay. Before its measure: that is of the place where the object stands */
  move(id, dy){
    const q = this.byId.get(id), c = this.cells.find(c => c.items.includes(q));
    for (const v of [q.world, q.matrix.elements]) v[13] += dy;
    for (const v of [q.lo, q.hi, q.foot]) v[1] += dy;
    c.lo[1] = Math.min(c.lo[1], q.lo[1]); c.hi[1] = Math.max(c.hi[1], q.hi[1]);
    q.scale = 1;
    this.object.setMatrixAt(q.slot, q.matrix);
  }
  /* All of them up or down with the floor, m */
  lift(y){ this.y = y; this.object.position.y = this.origin[1] + y; }
  cubeOf(k, cubes){
    if (!this.cubes[k]){
      const g = this.looks[k];
      this.cubes[k] = cubes.of({ geometry: g, material: this.object.material });
      g.dispose();   /* the batch has a copy of its own */
    }
    return this.cubes[k];
  }
  /* While the page still has its cover: the cubes of all the shapes, and one object that is drawn wherever it stands, so that its geometry and its program are on the card. The result ends it */
  warm(cubes){
    const b = this.object, was = [b.visible, b.perObjectFrustumCulled], slot = this.slots[0];
    this.cubes.forEach((_, k) => this.cubeOf(k, cubes));
    b.visible = true; b.perObjectFrustumCulled = false; b.setVisibleAt(slot, true);
    return () => { b.setVisibleAt(slot, false); [b.visible, b.perObjectFrustumCulled] = was; };
  }
  /* The sides of object q along the axes of the world, null while its cube cannot be drawn; cubes — SideCubes */
  sidesOf(q, cubes){
    return this.cubeOf(q.shape, cubes) && SideCubes.turned(this.cubes[q.shape], q.world);
  }
  /* The objects that may be seen; near(box, keep, size) — the coarse test (nearObject, js/api.js), of a cell, then of what stands in it; pixels — how many of them an object of a set with prints has to have; rests(id) — the object is left out of this frame (objectRests, js/scene/objects.js). The sides of an object are counted once, at its first time here after the lay */
  gather(near, out, cubes, rests, pixels = 1, print = null){
    const least = this.prints ? pixels : 1, y = this.y || 0, up = q => ({ lo: [q.lo[0], q.lo[1] + y, q.lo[2]], hi: [q.hi[0], q.hi[1] + y, q.hi[2]] });
    for (const c of this.cells){
      if (!near(up(c), c.glows, c.size, least)) continue;
      for (const q of c.items){
        if ((q.form && q.form.buried) || rests(q.id)) continue;
        const f = q.form, b = up(f || q);
        if (!near(b, q.glow > 0, 0, least)) continue;
        if (this.prints && print && print(b)) continue;
        q.edge = least > 1 && !near(b, q.glow > 0, 0, 1.3 * least);   /* it has only just become large enough, or soon will be too small */
        out.push({ id: q.id, ...b, glow: q.glow, color: this.color, sides: q.sides || (q.sides = this.sidesOf(q, cubes)), form: f, of: this, q });
      }
    }
  }
  /* Before a picture: shows the objects of list, [{ q, detail, size — 0…1 }], each at the coarsest level whose error is below its detail. way — which of the pictures of a frame it is, for the smooth changes; dt — s since the last frame,
     0 — the world stands: then everything changes at once */
  show(list, way = '', dt = 0){
    const b = this.object, { FADE } = SolidSet, step = dt / FADE, was = this.ways.get(way), now = new Map(), ghosts = [...this.ghosts];
    for (const s of this.shown || []) b.setVisibleAt(s, false);
    this.shown = [];
    const put = (slot, geometry, share) => {
      if ((this.shares.get(slot) ?? 1) !== share){ this.tint.w = share; b.setColorAt(slot, this.tint); if (share === 1) this.shares.delete(slot); else this.shares.set(slot, share); }
      b.setGeometryIdAt(slot, geometry); b.setVisibleAt(slot, true);
      this.shown.push(slot);
    };
    for (const { q, detail, size } of list){
      const s = Math.max(Math.round(32 * size) / 32, 0.03), levels = this.levels[q.shape];
      if (s !== q.scale){
        q.scale = s;
        const m = this.M.makeScale(s, s, s), e = m.elements;
        for (let i = 0; i < 3; i++) e[12 + i] = q.foot[i] * (1 - s);
        b.setMatrixAt(q.slot, m.multiply(q.matrix));
      }
      let k = 0;
      while (k < this.errors.length - 1 && this.errors[k + 1] * q.size < detail) k++;
      /* o — how it is drawn: level, old — the level that goes away, −1 — none, t — 0…1, how far the new one has come */
      let o = was && was.get(q.id);
      if (!o) o = { q, level: k, old: -1, t: was && q.edge ? 0 : 1 };
      else if (o.level !== k && o.t >= 1){ o.old = o.level; o.level = k; o.t = 0; }
      o.q = q; o.t = dt > 0 ? Math.min(1, o.t + step) : 1;
      if (!(dt > 0)) o.level = k;
      now.set(q.id, o);
      if (o.t < 1 && o.old >= 0 && ghosts.length){
        const g = ghosts.pop();
        b.setMatrixAt(g, b.getMatrixAt(q.slot, this.M));
        put(g, levels[o.old], -o.t);
      } else if (o.old >= 0) o.t = 1;
      put(q.slot, levels[o.level], o.t);
    }
    if (was && dt > 0) for (const [id, o] of was){   /* no longer drawn: what has become too small goes away by points too */
      if (now.has(id) || !o.q.edge || this.byId.get(id) !== o.q) continue;
      o.t -= step; o.old = -1;
      if (o.t > 0){ now.set(id, o); put(o.q.slot, this.levels[o.q.shape][o.level], o.t); }
    }
    this.ways.set(way, now);
    b.visible = this.shown.length > 0;
  }
}
