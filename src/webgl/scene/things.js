/* The things of a host in the sea: a set of forms (shapes), each in several levels of detail, and the things themselves, each with a form and a place. The ocean draws them itself: into the frame and into the two pictures that the water looks into.
   The same as webgpu/scene/objects.js for common/objects/, which knows nothing of the graphics card. There the card makes the lists of the calls too; here JavaScript makes them, a call for every pair of a form and a level, by the answers of the frames before (webgl/scene/objects.js), and what of them is
   drawn at last and how large tells the card in the same frame (scene/objects.vert) */
const THING_ROW = 128, THING_TEXELS = 8, THING_BASES = 16, THING_CELL = 64, THING_FADE = 0.4;   /* THING_ROW — things in a row of their texture, the same in scene/objects.vert; THING_CELL — sides of the cells by which they are left out at once, m; THING_FADE — how long a level gives way to another, s */
const THING_WAYS = ['direct', 'refracted', 'reflected', 'wire'];   /* their numbers are uWay of scene/objects.vert */
const OBJECT_KIND = '#define OBJECT_KIND 0', OBJECT_LAMPS = '#define OBJECT_LAMPS 0';
for (const mark of [OBJECT_KIND, OBJECT_LAMPS]) if (!OBJECTS_FS.includes(mark)) fail('objects.frag: ' + mark);

/* A material. code — its chunk, own — declarations of what it reads besides. frame, water — programs for the frame and for the pictures of the water, each without the light of the lamps and with it; wire — made when it is first asked for */
function thingMaterial(label, code, own = ''){
  const of = (kind, lit) => program(`${label}: ${['frame', 'water', 'wire'][kind]}${lit ? ', lamps' : ''}`, HDR + '#define THING_VERTEX 1\n' + own + BEND + code + OBJECTS_VS,
    HDR + '#define THING_VERTEX 0\n' + own + NOISE + SCENE + TONE + LIGHTING + UNDERWATER + WATERLINE + THING + code + OBJECTS_FS.replace(OBJECT_KIND, OBJECT_KIND.replace('0', kind)).replace(OBJECT_LAMPS, OBJECT_LAMPS.replace('0', lit ? '1' : '0') + (lit ? '\n' + BEND + LAMPS_COMMON : '')));
  let wire = null;
  return { frame: [of(0, false), of(0, true)], water: [of(1, false), of(1, true)], get wire(){ return wire || (wire = of(2, false)); }, tex: {}, uni: {}, warm: false };
}
const plainMaterial = THINGS ? thingMaterial('things', OBJPLAIN) : null;

const thingBox = { live: new Set(), free: [], n: 0, born: 0, words: new Float32Array(0), tex: null, rows: 0, from: Infinity, to: 0, shapes: new Set(), bases: Array.from({ length: THING_BASES }, () => null), cells: new Map(), copies: null, list: new Float32Array(1024), plan: 0,
  sides: null, sidesWords: new Float32Array(0), sidesRows: 0, sidesFree: [], sidesN: 0, sidesChanged: false, own: new Map() };   /* sides — texture: six sides of every form, a row a form; own — id of an object that the engine of the host draws itself → its numbers */
/* A row for the sides of a form: its number; [r, g, b, share of the box] six times */
function sidesNew(){ const box = thingBox; return box.sidesFree.length ? box.sidesFree.pop() : box.sidesN++; }
function sidesSet(no, sides){
  const box = thingBox;
  if (24 * (no + 1) > box.sidesWords.length){ const more = new Float32Array(Math.max(2 * box.sidesWords.length, 24 * 32)); more.set(box.sidesWords); box.sidesWords = more; }
  sides.forEach((q, k) => box.sidesWords.set(q, 24 * no + 4 * k));
  box.sidesChanged = true;
}
/* A place for the numbers of a thing: 8 texels (scene/objects.vert) */
function numberNew(){
  const box = thingBox, i = box.free.length ? box.free.pop() : box.n++, W = 4 * THING_TEXELS;
  if ((i + 1) * W > box.words.length){ const more = new Float32Array(Math.max(2 * box.words.length, 2 * THING_ROW * W)); more.set(box.words); box.words = more; }
  askedAt.delete(i);   /* the last answer there is about another one */
  return i;
}
function numberSet(i, { m, lo, hi, base, no, form, glow, thin, size }){
  const box = thingBox, f = box.words, o = 4 * THING_TEXELS * i;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) f[o + 4 * r + c] = m[4 * c + r];
  f.set(lo, o + 12); f[o + 15] = base; f.set(hi, o + 16); f[o + 19] = no; f.set(form, o + 20); f.set(glow, o + 24); f[o + 27] = thin; f[o + 28] = size;
  box.from = Math.min(box.from, i); box.to = Math.max(box.to, i + 1);
}
/* A form. levels — from the finest: [{ words — of the vertices, 9 each (gpuSolid, webgl/engine/gpu.js), index }]; errors — of each level, m; sides — six [r, g, b, share of the box]; material */
function thingShape({ levels, errors, sides, material = plainMaterial }){
  const s = { no: sidesNew(), errors, material, meshes: levels.map(({ words, index }) => Object.assign(gpuSolid(words, index), { lists: {} })) };
  sidesSet(s.no, sides);
  thingBox.shapes.add(s);
  return s;
}
function thingShapeFree(s){ for (const m of s.meshes) m.free(); if (thingBox.shapes.delete(s)) thingBox.sidesFree.push(s.no); }
const BASE_OWN = THING_BASES - 1;   /* the last one stands at the zero of the local coordinates: for what the engine of the host draws */
/* A beginning of coordinates: things count their places from it. set([x, y, z] in the world, on) */
function thingBase(){
  const { bases } = thingBox, i = bases.findIndex(b => !b);
  if (i < 0 || i === BASE_OWN) fail(L('Too many sets of things', 'Слишком много наборов предметов'));
  const b = bases[i] = { i, at: [0, 0, 0], on: false, set(at, on){ b.at = at; b.on = on; }, free(){ bases[i] = null; } };
  return b;
}
function thingBases(){
  const at = new Float32Array(4 * THING_BASES);
  thingBox.bases.forEach((b, i) => { if (b) at.set([b.at[0] - world.ox, b.at[1], b.at[2] - world.oz], 4 * i); });
  return GPU.v4a(at);
}
/* A place for a thing of the form shape. set({ m — matrix by columns, as of three.js, from its base, lo, hi — its box, form — [axis x, z, half sizes] or none, glow — its own light, thin, size, shines — it is the lens of a lamp that counts now }) — where it stands; none — it is not there; free() */
function thingNew(shape, base){
  const box = thingBox, i = numberNew();
  const t = {
    id: 'thing ' + ++box.born, i, shape, base, cell: null, lo: null, hi: null, glow: 0, size: 1, shines: false, ways: { direct: null, refracted: null, reflected: null, wire: null },
    set({ m, lo, hi, form = null, glow = [0, 0, 0], thin = 0, size = 1, shines = false }){
      numberSet(i, { m, lo, hi, base: base.i, no: shape.no, form: form || [1, 0, 0, 0], glow, thin, size });
      Object.assign(t, { lo, hi, glow: Math.max(...glow), size, shines });
      const key = base.i + ' ' + Math.floor(0.5 * (lo[0] + hi[0]) / THING_CELL) + ' ' + Math.floor(0.5 * (lo[2] + hi[2]) / THING_CELL);
      if (!t.cell || t.cell.key !== key){
        t.leave();
        t.cell = box.cells.get(key);
        if (!t.cell) box.cells.set(key, t.cell = { key, base, items: new Set(), lo: null, hi: null, keep: false, size: 0, changed: true });
        t.cell.items.add(t);
      }
      t.cell.changed = true;
    },
    leave(){ const c = t.cell; if (!c) return; c.items.delete(t); c.changed = true; if (!c.items.size) box.cells.delete(c.key); t.cell = null; },
    none(){ t.leave(); },
    free(){ if (!box.live.delete(t)) return; t.leave(); box.free.push(i); },
  };
  box.live.add(t);
  return t;
}
function thingsRoom(){
  const box = thingBox, W = 4 * THING_TEXELS * THING_ROW, rows = box.words.length / W;
  if (rows > box.rows){ if (box.tex) gpuDrop('Texture', box.tex); box.tex = gpuData(THING_TEXELS * THING_ROW, rows); box.rows = rows; box.from = 0; box.to = box.n; }
  if (box.to > box.from){ const a = Math.floor(box.from / THING_ROW), b = Math.ceil(box.to / THING_ROW); gpuDataSet(box.tex, THING_TEXELS * THING_ROW, b - a, box.words.subarray(W * a, W * b), a); }
  box.from = Infinity; box.to = 0;
  const forms = box.sidesWords.length / 24;
  if (forms > box.sidesRows){ if (box.sides) gpuDrop('Texture', box.sides); box.sides = gpuData(6, forms); box.sidesRows = forms; }
  if (box.sidesChanged){ gpuDataSet(box.sides, 6, forms, box.sidesWords); box.sidesChanged = false; }
}
/* The numbers of the objects that the engine of the host draws itself: their boxes and sides stand among those of the things, along the axes of the world */
const UPRIGHT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function ownNumbers(own){
  const { own: all, free, sidesFree } = thingBox;
  for (const q of own){
    let o = all.get(q.id);
    if (!o) all.set(q.id, o = { i: numberNew(), no: sidesNew(), used: 0, sides: null });
    if (o.sides !== q.sides || !q.sides) sidesSet(o.no, q.sides || Array(6).fill([...(q.color || [1, 1, 1]), 1]));   /* a thing without sides: its colour, white if it has none, and full */
    const glow = q.glow || 0;
    numberSet(o.i, { m: UPRIGHT, lo: q.lo, hi: q.hi, base: BASE_OWN, no: o.no, form: q.form ? [...q.form.axis, ...q.form.half] : [1, 0, 0, 0], glow: [glow, glow, glow], thin: q.thin || 0, size: 1 });
    Object.assign(o, { sides: q.sides, used: sceneFrameNo }); q.i = o.i;
  }
  for (const [id, o] of all) if (o.used < sceneFrameNo - 120){ all.delete(id); free.push(o.i); sidesFree.push(o.no); }
}
/* The things that may be seen in the frame F, by the coarse test (objectNear, webgl/scene/objects.js) of a cell and then of what stands in it: items for objectsPlan */
function thingsNear(F){
  const out = [], moved = { lo: [0, 0, 0], hi: [0, 0, 0] };
  for (const c of thingBox.cells.values()){
    const { base } = c;
    if (!base.on) continue;
    if (c.changed){
      c.changed = false; c.keep = false; c.size = 0; c.lo = [Infinity, Infinity, Infinity]; c.hi = [-Infinity, -Infinity, -Infinity];
      for (const t of c.items){
        for (let k = 0; k < 3; k++){ c.lo[k] = Math.min(c.lo[k], t.lo[k]); c.hi[k] = Math.max(c.hi[k], t.hi[k]); }
        if (t.glow > 0 || t.shines) c.keep = true;
        c.size = Math.max(c.size, (t.hi[0] - t.lo[0]) ** 2 + (t.hi[1] - t.lo[1]) ** 2 + (t.hi[2] - t.lo[2]) ** 2);
      }
    }
    const x = base.at[0] - world.ox, y = base.at[1], z = base.at[2] - world.oz, at = ({ lo, hi }, b) => { b.lo[0] = lo[0] + x; b.lo[1] = lo[1] + y; b.lo[2] = lo[2] + z; b.hi[0] = hi[0] + x; b.hi[1] = hi[1] + y; b.hi[2] = hi[2] + z; return b; };
    if (!objectNear(F, at(c, moved), c.keep, c.size)) continue;
    for (const t of c.items){
      if (objectRests(F, t.id) || !objectNear(F, at(t, moved), t.glow > 0 || t.shines)) continue;
      out.push({ id: t.id, lo: [...moved.lo], hi: [...moved.hi], shines: t.shines, i: t.i, thing: t });
    }
  }
  return out;
}
/* The level of the thing t for the picture way, whose smallest detail worth drawing is so many m: the coarsest one whose error is below it. It goes over smoothly: the old one goes away by the points of the picture and the new one comes in at the same points.
   dt — s since the last frame, 0 — the world stands: then it changes at once. Returns { level, old — the one that goes away, −1 — none, t — 0…1, how far the new one has come } */
function thingLevel(t, way, detail, dt){
  const { errors } = t.shape;
  let k = 0, o = t.ways[way];
  while (k < errors.length - 1 && errors[k + 1] * t.size < detail) k++;
  if (o && o.plan !== thingBox.plan - 1) o = null;   /* it was not in the last picture */
  if (o && k < o.level && errors[o.level] * t.size < 1.2 * detail) k = o.level;   /* back to a finer level a little later than it was left, or near the limit the two would take turns */
  if (!o) o = t.ways[way] = { level: k, old: -1, t: 1, plan: 0 };
  else if (o.level !== k && o.t >= 1){ o.old = o.level; o.level = k; o.t = 0; }
  o.plan = thingBox.plan; o.t = dt > 0 ? Math.min(1, o.t + dt / THING_FADE) : 1;
  if (!(dt > 0)) o.level = k;
  if (o.t >= 1) o.old = -1;
  return o;
}
/* What is seen of the things and of the objects of the engine of the host in the frame F, and the lists of the calls. own — items of the host's own objects, as for objectsPlan, first in its plan. F.solids: { plan, own — how many of them are the host's; calls — by the ways: [{ material, mesh }] }, null — nothing at all */
function solidsPlan(F, own = []){
  if (!THINGS){ F.solids = null; return; }
  const box = thingBox, dt = Math.min(Math.max(F.time - (box.time ?? F.time), 0), 0.1), { eye } = F.v, far = q => Math.hypot(0.5 * (q.lo[0] + q.hi[0]) - eye[0], 0.5 * (q.lo[1] + q.hi[1]) - eye[1], 0.5 * (q.lo[2] + q.hi[2]) - eye[2]);
  ownNumbers(own);
  const things = thingsNear(F).map(q => ({ ...q, d: far(q) })).sort((a, b) => a.d - b.d), items = [...own, ...things].slice(0, OBJ_MAX);   /* the nearest first: they hide the others */
  box.time = F.time; box.plan++;
  F.solids = null;
  if (!items.length) return;
  const plan = objectsPlan(F, items), calls = { direct: [], refracted: [], reflected: [], wire: [] };
  F.solids = { plan, own: own.length, calls };
  thingsRoom(); objectsRoom();
  let n = 0;
  const put = data => { const first = n, count = data.length / 4; if (4 * n + data.length > box.list.length){ const more = new Float32Array(Math.max(2 * box.list.length, 4 * n + data.length)); more.set(box.list); box.list = more; } box.list.set(data, 4 * n); n += count; return [first, count]; };
  const [asks] = put(objectsAsks(F, items)), marks = ['refracted', 'reflected'].map(way => put(F.sees ? items.flatMap((q, k) => plan.looks[k][way] > 0 ? [q.i, 0, 0, 0] : []) : []));
  for (const way of F.wire ? ['wire'] : ['direct', 'refracted', 'reflected']){
    const met = [];
    items.forEach(({ thing: t }, k) => {
      if (!t) return;
      const look = plan.looks[k], detail = way === 'wire' ? Math.min(look.direct || Infinity, look.refracted || Infinity, look.reflected || Infinity) : look[way];
      if (!(detail > 0 && detail < Infinity)) return;
      const o = thingLevel(t, way, detail, dt), add = (level, share) => { const m = t.shape.meshes[level]; if (!m.lists[way]){ m.lists[way] = []; met.push([t.shape.material, m]); } m.lists[way].push(t.i, share, 0, 0); };
      if (o.old >= 0 && way !== 'wire') add(o.old, -o.t);
      add(o.level, way === 'wire' ? 1 : o.t);
    });
    for (const [material, m] of met){ const [first, count] = put(m.lists[way]); m.lists[way] = null; calls[way].push({ material, mesh: m, first, count }); }
  }
  if (!box.copies) box.copies = gpuCopies();
  box.copies.set(box.list, n);
  objectsSee(F, items, asks);
  if (F.sees) objectsMark(F, ...marks);
}
const seenBy = (F, way) => !!F.solids && F.solids.plan.looks.some(l => l[way] > 0);

/* Draws the things that are seen this way: into the frame, or into a picture of the water. target — as for gpuPass, scissor — only so much of it; lamps — some lamp may shine on them */
function thingsDraw(F, way, target, { lamps = false, scissor = null, VP = null, all = null } = {}){
  const list = all || (F.solids ? F.solids.calls[way] : []);
  if (!list.length) return;
  const { env, v, views: V, under } = F, light = lightOf(env), picture = way === 'refracted' || way === 'reflected', cam = way === 'reflected' ? V.reflected : V.refracted, [w, h] = [target.w, target.h];
  const uni = { ...F.uni, uBases: thingBases(), uWay: GPU.i(THING_WAYS.indexOf(way)), uVP: GPU.m4(picture ? cam.VP : VP || F.VP), uCam: picture ? cam.eye : v.eye, uBendH: way === 'refracted' ? cam.bend : 0, uLitSky: light.sky, uLitWater: light.water, uSunB: env.sky.sunB,
    uSide: [...v.eye, (way === 'refracted') !== under ? 1 : 0], ...(lamps ? lampUni(F) : {}) };
  const seen = seeFB[seeNow].tex, tex = { uThings: thingBox.tex, uSeenA: seen[0], uSeenB: seen[1], uSeenC: seen[2], ...(picture || way === 'wire' ? {} : { uShaft: F.shaftTex, uWaterline: wlTex, uCloudTex: cloudTex, uWaves: ocean.waves }) };
  for (const material of new Set(list.map(q => q.material))){
    const prog = way === 'wire' ? material.wire : material[picture ? 'water' : 'frame'][lamps ? 1 : 0];
    gpuPass({ prog, target, viewport: [0, 0, w, h], scissor, state: { depth: true, cull: way !== 'wire' }, wire: way === 'wire', tex: { ...tex, ...material.tex }, uni: { ...uni, ...material.uni },
      draws: list.filter(q => q.material === material).map(q => ({ mesh: q.mesh.copies(thingBox.copies, q.first, q.count) })) });
  }
}
/* A material that has just come is drawn once by each of its programs, one pixel: the pipelines are built under the cover of the page and not at the first dive or the first flash. way — where */
function thingsWarm(F, way, target){
  const made = new Map();
  for (const s of thingBox.shapes) if (!(s.material.warm || {})[way] && !made.has(s.material)) made.set(s.material, s);
  if (!made.size) return;
  if (!thingBox.copies) thingBox.copies = gpuCopies();
  if (!F.solids || !Object.values(F.solids.calls).some(c => c.length)){ thingBox.copies.set(new Float32Array(4), 1); if (!thingBox.words.length) return; thingsRoom(); objectsRoom(); }
  for (const [material, s] of made){
    material.warm = { ...material.warm, [way]: true };
    for (const lamps of [false, true]) thingsDraw(F, way, target, { lamps, scissor: WARM, all: [{ material, mesh: s.meshes[s.meshes.length - 1], first: 0, count: 1 }] });
  }
}

/* What common/objects/ asks of the ocean, the same as on WebGPU. material(text, kinds, maps) — text: a chunk with ownMove and ownLook in GLSL, kinds — { name: type, as in WGSL } of the numbers it reads, maps — { name: texture } */
const THING_KINDS = { f32: 'float', vec2f: 'vec2', vec3f: 'vec3', vec4f: 'vec4' };
const thingsApi = {
  shape: thingShape, dropShape: thingShapeFree, base: thingBase, thing: thingNew, plain: plainMaterial,
  corners(shape, words){ shape.meshes[0].set(words); },
  material(text, kinds, maps){
    const of = Object.entries(kinds).map(([n, k]) => { const [, type, size] = /^(\w+)(\[\d+\])?$/.exec(k); return [n, THING_KINDS[type], size || '']; });
    const made = thingMaterial('things of a module', text, of.map(([n, type, size]) => `uniform highp ${type} ${n}${size};\n`).join('') + Object.keys(maps).map(n => `uniform highp sampler2DArray ${n};\n`).join(''));
    made.tex = maps;
    return { of: made, set(now){ for (const [n, , size] of of) made.uni[n] = size ? GPU.v4a(now[n]) : now[n]; } };
  },
  ready: true,   /* here the programs are built at once */
  get shine(){ return thingBox.shine || new Set(); },   /* of — the lamps that count now */
};
