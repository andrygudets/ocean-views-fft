/* Where the rocks with corals stand. Every tile of the floor, 128 m, has its own places by its number, so nothing repeats and nothing of the world is kept but what is around the camera. They gather in masses with sand between them. The
   ground there is asked for from the graphics card, some places in a frame: first a few points of the tile, for one that lies deeper than anything may be seen is passed over; then the height of every place, and only where it is shallow
   enough stands a rock. Then three points around it, so that the rock itself leans with the slope. In the world; heights — above the depth of the waves */
const SORTS = 3, SHAPES = SORTS * SIZES.length, ERRORS = [0.005, 0.03, 0.1, 0.22], MERGED = [0.7, 1.2, 2.2], ROUGH = MERGED.map(v => 0.6 * v);   /* SORTS — of the stands of a sea; SHAPES — each sort in each size; MERGED — the coarsest levels, for what is far or badly seen: the sides of the cells they are made with, m (coarser, build.js), ROUGH — how far they are from the finest one, by eye; ERRORS — how far a level seems to be from the finest one, m: by eye, less than it is, for the skin hides the difference */
const TILE = 128, NEAR = 4, ASK = 3072, FAR = 24, AROUND = [1.6, 2.6, 4], UP = new THREE.Vector3(0, 1, 0);   /* NEAR — tiles to each side of the camera whose rocks have their place in the world, at least; from high above up to FAR of them, as far as the largest rock takes a pixel (reach, webgl/api.js); ASK — points of one question; AROUND — how far from the middle of a rock its three points lie, m, by its size */
const HILL = 20;   /* so much higher than the nine points of a tile its ground may rise between them, m */

function create({ sea, per, deep, clear }, id){
  const n = Math.ceil(Math.sqrt(per)), skin = skinTexture(), sway = skinNumbers(), flow = [0, 1].map(() => ({ late: [0, 0], later: [0, 0] })), floors = core.medium.floor(ASK), max = Math.max((2 * NEAR + 1) ** 2 * per, 1), v = new THREE.Vector3();
  const rocks = Array.from({ length: SHAPES }, (_, k) => reefRock(sea, k, k % SORTS, Math.floor(k / SORTS), ERRORS.length));
  for (const { levels } of rocks) levels.push(...MERGED.map(v => coarser(levels[ERRORS.length - 1], v)));
  const tiles = new Map();   /* 'i,j' → { i, j, used — the last frame it was asked for, top — the highest its ground may be, undefined — not known; spots — its places; list — those where a rock stands, null — not known yet; near — they have
                                their matrices; skipped — not 0: something was left out there, for it lies deeper than so much, m }. A place: { id, x, z, size, kind, turn, scale, y — the ground, form — its shape; matrix, solid — of the geometry } */
  const corals = new SolidSet(THREE, { shapes: rocks.map(q => q.levels), errors: [...ERRORS, ...ROUGH], max, material: { colour: [1, 1, 1], rough: 0.9, numbers: sway, maps: { skinMap: skin.texture } } });
  /* the true sizes: what of a shape is over the sand, in its own axes, and by the turn and the scale of a rock in the world */
  const boxes = rocks.map(({ levels }) => {
    const p = levels[1].attributes.position, lo = [1e9, 0, 1e9], hi = [-1e9, 0, -1e9];
    for (let k = 0; k < p.count; k++) if (p.getY(k) > -0.3) for (const c of [0, 1, 2]){ const a = p.getComponent(k, c); if (c !== 1) lo[c] = Math.min(lo[c], a); hi[c] = Math.max(hi[c], a); }
    return { at: [0.5 * (lo[0] + hi[0]), 0.5 * (lo[2] + hi[2])], half: [0.53 * (hi[0] - lo[0]), 0.53 * (hi[2] - lo[2])], high: hi[1] };   /* a little more than half: it leans */
  });
  const largest = 1.2 * Math.max(...boxes.map(q => 2 * Math.max(...q.half) + q.high));   /* its extent on the ground and its height, m, at the largest scale */
  let wide = NEAR, frame = 0, asked = null, answered = null, laid = '', ground = '', limit = 0, wanted = [], full = false;

  /* The water of this frame for what is soft (ownMove, skin.glsl, skin.wgsl): its shift by the long and by the short waves, those of the particles around the camera, and the same about a quarter of a period ago: late, and later again */
  function swayStep(P, time, dt, { at, long, short }){
    const c = core.medium.current(P, 6), place = corals.object.position, h = P.depth;
    core.medium.orbits(P).forEach(({ k, x, z, w }, n) => {
      const shift = n ? short : long, { late, later } = flow[n], e = 1 - Math.exp(-w * dt), g = 1 / (P.chop * (1 - Math.exp(-2 * k * h)));
      for (const i of [0, 1]){ late[i] += (shift[2 * i] - late[i]) * e; later[i] += (late[i] - later[i]) * e; }
      sway.swayU.value[n].set(g * shift[0], g * shift[2], 2 * g * later[0], 2 * g * later[1]);
      sway.swayK.value[n].set(x, z, k);
    });
    sway.swayC.value.set(...c, place.x - at[0], place.z - at[1]);
    sway.swayY.value.set(place.y, 2 * h, time % (200 * Math.PI));
  }
  function tileOf(i, j){
    const key = i + ',' + j;
    if (!tiles.has(key)) tiles.set(key, { i, j, key, used: 0, top: undefined, spots: null, list: null, near: false, skipped: 0 });
    return tiles.get(key);
  }
  function want(t){
    if (t.used !== frame && !t.list) wanted.push(t);
    t.used = frame;
  }
  function spotsOf({ i, j, key }){
    const rnd = chance(Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ 57885161), out = [], step = TILE / Math.max(n, 1);
    for (let k = 0; k < n * n; k++){
      const x = (i - 0.5) * TILE + (k % n + 0.15 + 0.7 * rnd()) * step, z = (j - 0.5) * TILE + (Math.floor(k / n) + 0.15 + 0.7 * rnd()) * step;
      const mass = noise3(x / 38, 3.5, z / 38), big = 0.8 * rnd() + 1.6 * (mass - 0.42);   /* mass — how thick they stand there, over ~40 m; in the middle of a mass there are the large ones, and they grow into each other */
      const q = { id: `${id} ${key} ${k}`, x, z, size: big > 0.72 ? 2 : big > 0.42 ? 1 : 0, kind: rnd(), turn: TAU * rnd(), scale: 0.8 + 0.4 * rnd(), y: 0, form: 0, matrix: null, solid: null };
      if (rnd() * n * n < per * smooth(0.36, 0.52, mass) && !clear.some(({ at, r }) => Math.hypot(x - at[0], z - at[1]) < r + 1.4 * SIZES[q.size].W[1])) out.push(q);
    }
    return out;
  }
  /* The height of a place is known: may a rock stand there, and which one. The shallower, the more often there is Acropora on it, the deeper, the more often sea fans and soft corals */
  function choose(q, y, top){
    const up = smooth(top - deep, top - 0.4 * deep, y), sort = q.kind < 0.1 + 0.45 * up ? 1 : q.kind > 0.35 + 0.57 * up ? 2 : 0;
    q.y = y; q.form = SORTS * q.size + sort;
    return top - y <= deep;
  }
  /* The heights at the three points are known: the rock is set on the plane through them and leans half as much. No rock stands higher than the ground may under these waves (bound): it is sunk into the sand, or a trough would bare it */
  function grow(q, [a, b, c], bound){
    const wide = AROUND[q.size], sx = (2 * a - b - c) / (3 * wide), sz = (b - c) / (Math.sqrt(3) * wide), { at, half, high } = boxes[q.form], cos = Math.cos(q.turn), sin = Math.sin(q.turn), s = q.scale;
    const foot = Math.min((a + b + c) / 3, bound - high * s), lean = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(-0.5 * sx, 1, -0.5 * sz).normalize()), turn = new THREE.Quaternion().setFromAxisAngle(UP, q.turn);
    q.matrix = new THREE.Matrix4().compose(new THREE.Vector3(q.x, foot, q.z), lean.multiply(turn), new THREE.Vector3(s, s, s));
    const x = q.x + s * (at[0] * cos + at[1] * sin), z = q.z + s * (at[1] * cos - at[0] * sin), h = [s * half[0], s * half[1]], X = Math.hypot(h[0] * cos, h[1] * sin), Z = Math.hypot(h[0] * sin, h[1] * cos);
    q.solid = { lo: [x - X, foot - 0.4, z - Z], hi: [x + X, foot + high * s, z + Z], axis: [cos, -sin], half: h };
  }
  /* An answer has come: what it was asked for is done, or asked about anew if the depth has changed on the way */
  function take(P){
    const a = floors.read();
    if (!a || a === answered || !asked) return;
    answered = a;
    if (!asked.moved){
      const top = P.floor.depth, bound = P.floor.map ? P.floor.map.top : Infinity;
      let k = 0;
      const next = m => a.y.slice(k, k += m).map(v => v + asked.depth);
      for (const [what, t, list] of asked.jobs){
        if (what === 'top') t.top = Math.max(...next(9)) + HILL;
        else if (what === 'list'){
          const y = next(t.spots.length), seen = asked.limit;
          t.list = t.spots.filter((q, i) => choose(q, y[i], top) && (top - y[i] <= seen || !(t.skipped = seen))); t.spots = null;
        }
        else {
          for (const q of list) if (!q.matrix) grow(q, next(3), bound);
          if (t.list === list){ t.near = true; laid = ''; }   /* else it has been given up on the way: more is seen now */
        }
      }
    }
    asked = null;
  }
  function ask(P, near){
    take(P);
    if (asked) return;
    const points = [], jobs = [], put = (job, list) => { if (points.length + list.length > ASK) return false; jobs.push(job); points.push(...list); return true; };
    full = near.every(t => t.near);
    for (const t of near) if (t.list && !t.near && !put(['near', t, t.list], t.list.filter(q => !q.matrix).flatMap(({ x, z, size }) => { const r = AROUND[size]; return [[x + r, z], [x - 0.5 * r, z + 0.866 * r], [x - 0.5 * r, z - 0.866 * r]]; }))) break;
    for (const t of wanted){
      if (t.list) continue;
      if (t.top === undefined){ if (!put(['top', t], [-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => [(t.i + 0.4 * a) * TILE, (t.j + 0.4 * b) * TILE])))) break; continue; }
      if (P.floor.depth - t.top > Math.min(deep, limit)){ t.list = []; t.near = true; t.skipped = limit; continue; }
      t.spots = t.spots || spotsOf(t);
      if (!put(['list', t], t.spots.map(q => [q.x, q.z]))) break;
    }
    if (!points.length){ for (const [, t] of jobs) t.near = true; return; }
    floors.at(points);
    asked = { jobs, limit, depth: P.depth, moved: false };
  }

  return { trees: [], sets: [corals], rows: [],
    update({ P, time, dt, eye, deep: seen, water }, on){
      if (asked && (!on || P.depth !== asked.depth)) asked.moved = true;   /* off, they do not see the depth change */
      corals.on = corals.object.visible = on;
      if (!on) return;
      frame++;
      /* under high waves the ground of a map bends lower: then it is another one, and all is asked about anew */
      const now = P.floor.kind + (P.floor.map ? Math.round(4 * Math.min(P.floor.map.top, P.floor.map.high + 4)) : '');
      if (now !== ground){ ground = now; tiles.clear(); wanted = []; laid = ''; if (asked) asked.moved = true; }
      /* deeper is seen now: the tiles that were passed over are looked at again */
      const sees = 4 * Math.ceil(Math.min(seen, 400) / 4);
      if (sees > limit){ limit = sees; for (const t of tiles.values()) if (t.skipped && t.skipped < limit && P.floor.depth - t.top <= Math.min(deep, limit)){ t.list = null; t.near = false; t.skipped = 0; } }
      else if (sees < limit - 8) limit = sees;
      const ci = Math.round(eye[0] / TILE), cj = Math.round(eye[2] / TILE), near = [], reach = Math.min(core.reach(largest) / TILE, FAR);
      if (reach > wide || reach < wide - 2) wide = Math.max(Math.ceil(reach), NEAR);
      for (let j = -wide; j <= wide; j++) for (let i = -wide; i <= wide; i++) if (wide <= NEAR || Math.hypot(i, j) <= wide + 0.5) near.push([Math.hypot(i, j), i, j]);
      near.sort((a, b) => a[0] - b[0]);
      const list = near.map(([, i, j]) => tileOf(ci + i, cj + j)), here = ci + ',' + cj + ',' + wide;
      wanted = [...list.filter(t => !t.list), ...wanted.filter(t => !t.list && !list.includes(t))];
      for (const t of list) t.used = frame;
      ask(P, list);
      wanted = [];
      if (here !== laid){
        for (const [k, t] of tiles) if (t.used < frame - 600) tiles.delete(k);   /* left behind */
        laid = here;
        const o = corals.origin, origin = o && Math.hypot(o[0] - eye[0], o[2] - eye[2]) < 1000 ? o : [ci * TILE, 0, cj * TILE];
        corals.lay(list.flatMap(t => t.near && t.list ? t.list : []).filter(q => q.matrix).map(q => ({ id: q.id, shape: q.form, matrix: q.matrix, size: q.scale, form: q.solid })), origin);
      }
      corals.lift(-P.depth);
      swayStep(P, time, dt, water);
      sway.skinSoft.value.set(core.soft.rate, core.soft.most, core.soft.through);
    },
    ready: () => full, grows: true,
    feet([x, , z], far){
      const out = [];
      for (let j = Math.round((z - far) / TILE); j <= Math.round((z + far) / TILE); j++) for (let i = Math.round((x - far) / TILE); i <= Math.round((x + far) / TILE); i++) for (const { solid: s } of tiles.get(i + ',' + j)?.list || [])
        if (s) out.push({ at: [0.5 * (s.lo[0] + s.hi[0]), 0.5 * (s.lo[2] + s.hi[2])], axis: s.axis, half: s.half });
      return out;
    },
    solid([x, y, z]){
      let s = Infinity;
      for (let j = Math.round((z - 10) / TILE); j <= Math.round((z + 10) / TILE); j++) for (let i = Math.round((x - 10) / TILE); i <= Math.round((x + 10) / TILE); i++) for (const q of tiles.get(i + ',' + j)?.list || []){
        if (!q.matrix || Math.hypot(x - q.x, z - q.z) > 10 * q.scale) continue;
        if (!q.back) q.back = q.matrix.clone().invert();   /* from the world into its own axes */
        v.set(x, y - corals.y, z).applyMatrix4(q.back);
        s = Math.min(s, rocks[q.form].far(v.x, v.y, v.z) * q.scale);
      }
      return s;
    },
    free(){ floors.free(); skin.free(); },
  };
}
