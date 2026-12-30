/* Things of a host in the sea: a set of forms (shapes), each in several levels of detail, and the things themselves, each with a form and a place. All of them lie in buffers on the card; in every frame it finds by itself which are seen, how fine, and writes the
   lists for the calls that draw them (wgsl/scene/objsee.wgsl). In JavaScript there is only what the things are and where they stand: js/webgpu/objects/.
   Three pictures: 0 — the frame itself, 1 — that for the refracted rays of the water, where the floor lies too, 2 — that for the reflected ones */
const THING_WORDS = 32, SHAPE_WORDS = 36, LOOK_WORDS = 16, BASES = 16, PICTURES = 3;
const BASE_AT = gpuStruct('Bases', { at: `vec4f[${BASES}]` }), SIEVE = gpuStruct('Sieve', { n: 'u32', meshes: 'u32', lists: 'u32', marks: 'u32', dt: 'f32', dot2: 'f32' }), LIST_AT = gpuStruct('ListAt', { first: 'u32' }), MARK = gpuStruct('Mark', { up: 'f32', first: 'u32' });
const progObjSee = gpuCompute('things, seen', NUMBERS + BASE_AT.wgsl + NOISE + SCENE + TONE + BEND + BODIES + LAMPS_NOW + LAMPS_COMMON + SKYAT + FAN + WATERMAP + PLUME_COMMON + SPRAY_COMMON + NOTICED + OBJSEE_CS);
const MARKS = NUMBERS + BEND + OBJMARKS, progMark = gpuRender('things, marks', MARKS, { targets: [{ format: 'rgba16float', blend: 'most' }] }), progMarked = gpuCompute('things, marked', MARKS);
/* A material: three programs, each with the light of the lamps and without, one that finds where its things are seen, before the light of the frame (place), and one that marks them in the finished frame (mask). own — what it reads besides (js/webgpu/objects/solidset.js) */
function thingMaterial(label, code, own = ''){
  const text = NUMBERS + BASE_AT.wgsl + own + NOISE + SCENE + TONE + LIGHTING + UNDERWATER + WATERLINE + BEND + BODIES + LAMPS_NOW + LAMPS_COMMON + code + OBJECTS_WGSL, side = { cull: 'front' };   /* front: the rows of a frame begin with the lowest one, so all turns are seen from behind */
  const of = (name, constants) => [gpuRender(label + name, text, { targets: [FRAME_FORMAT], depth: { write: false, compare: 'equal' }, constants, ...side }), ...[['vsBent', 'fsBent'], ['vsMirror', 'fsMirror']].map(([vs, fs]) => gpuRender(label + name + ', ' + vs, text, { targets: ['rgba16float'], depth: { compare: 'less' }, vs, fs, constants, ...side }))];
  return { dark: of('', {}), lit: of(', lamps', { LAMPS: true }), place: [gpuRender(label + ', place', text, { targets: ['rg16uint'], depth: { compare: 'less' }, fs: 'fsPlace', ...side })], mask: [gpuRender(label + ', mask', text, { targets: ['r8unorm'], depth: { write: false, compare: 'equal' }, fs: 'fsMask', ...side })], bind: {} };
}
lampWater.probe = { at(){}, read: () => null };   /* the water at the lamps is found on the card (scene/lampplace.wgsl): lampsOf takes the mean level, enough for what it chooses */
const waterLit = true;   /* asked by js/scene/lamps.js: this page has programs for the light of the lamps */
const plainMaterial = thingMaterial('things', OBJPLAIN);

const thingBox = { n: 0, free: [], born: 0, words: new ArrayBuffer(0), from: Infinity, to: 0, shapes: new Set(), bases: Array.from({ length: BASES }, () => null), changed: true, shown: 0 };
const basesNumbers = gpuParams(BASE_AT, 'bases'), sieveNumbers = gpuParams(SIEVE, 'sieve'), markNumbers = [0, 1].map(k => gpuParams(MARK, 'marks ' + k));
/* A form. levels — from the finest: [{ words — of the vertices, 9 each (scene/objects.wgsl), index }]; errors — of each level, m; sides — six [r, g, b, share of the box]; material */
function thingShape({ levels, errors, sides, material = plainMaterial }){
  const s = { errors, sides, material, count: 0, cap: 0, first: 0, list: 0, meshes: levels.map(({ words, index }) => ({ n: index.length, corners: gpuBuffer('things, corners', words, 'storage to'), index: gpuBuffer('things, index', index, 'index'), at: [0, 1, 2].map(() => gpuParams(LIST_AT, 'list')) })) };
  thingBox.shapes.add(s); thingBox.changed = true;
  return s;
}
function thingShapeFree(s){ for (const m of s.meshes) for (const b of [m.corners, m.index, ...m.at]) gpuDrop(b); thingBox.shapes.delete(s); thingBox.changed = true; }
/* A beginning of coordinates: things count their places from it. set([x, y, z] in the world, on) */
function thingBase(){
  const i = thingBox.bases.findIndex(b => !b);
  if (i < 0) fail(L('Too many sets of things', 'Слишком много наборов предметов'));
  const b = thingBox.bases[i] = { i, at: [0, 0, 0], on: false, set(at, on){ b.at = at; b.on = on; }, free(){ thingBox.bases[i] = null; } };
  return b;
}
/* A place for a thing of the form shape. set({ m — matrix by columns, as of three.js, from its base, lo, hi — its box, form — [axis x, z, half sizes] or none, glow — its own light, thin, size, shines, pose, bones — it stands in the pose of a body, its number from 1 on, or bends along so many of them; then m, lo and hi are in its axes }) — where it stands; none — it is not there; free() */
function thingNew(shape, base){
  const box = thingBox, i = box.free.length ? box.free.pop() : box.n++;
  if ((i + 1) * THING_WORDS * 4 > box.words.byteLength){ const more = new ArrayBuffer(Math.max(2 * box.words.byteLength, 256 * THING_WORDS * 4)); new Uint8Array(more).set(new Uint8Array(box.words)); box.words = more; box.changed = true; }
  const born = ++box.born;
  let there = false;
  shape.count++; if (shape.count > shape.cap) box.changed = true;
  const touch = () => { box.from = Math.min(box.from, i); box.to = Math.max(box.to, i + 1); };
  const t = {
    set({ m, lo, hi, form = null, glow = [0, 0, 0], thin = 0, size = 1, shines = false, pose = 0, bones = 1 }){
      const f = new Float32Array(box.words, 4 * THING_WORDS * i, THING_WORDS), u = new Uint32Array(box.words, 4 * THING_WORDS * i, THING_WORDS);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) f[4 * r + c] = m[4 * c + r];
      f.set(lo, 12); u[15] = shape.no; f.set(hi, 16); u[19] = base.i; f.set(form || [1, 0, 0, 0], 20); f.set(glow, 24); f[27] = thin; f[28] = size; u[29] = born; u[30] = (shines ? 1 : 0) | bones << 8; u[31] = pose;
      t.shape = shape; there = true; touch();
    },
    none(){ if (!there) return; there = false; new Uint32Array(box.words, 4 * THING_WORDS * i, THING_WORDS)[29] = 0; touch(); },
    free(){ t.none(); shape.count--; box.free.push(i); box.live.delete(t); },
    renumber(){ if (there) new Uint32Array(box.words, 4 * THING_WORDS * i, THING_WORDS)[15] = shape.no; },
  };
  box.live.add(t);
  return t;
}
thingBox.live = new Set();
/* The buffers for the forms and the things there are now */
function thingRoom(){
  const box = thingBox;
  if (box.changed){
    box.changed = false;
    for (const n of ['things', 'shapesAt', 'looks', 'lists', 'calls', 'marks']) if (box[n]) gpuDrop(box[n]);
    let meshes = 0, lists = 0, no = 0;
    for (const s of box.shapes){ s.no = no++; s.first = meshes; s.list = lists; s.cap = Math.max(4, 2 ** Math.ceil(Math.log2(Math.max(s.count, 1)))); meshes += s.meshes.length; lists += s.cap * s.meshes.length; }
    box.size = { meshes, lists }; box.places = box.words.byteLength / 4 / THING_WORDS;
    for (const t of box.live) t.renumber();
    const words = new ArrayBuffer(4 * SHAPE_WORDS * Math.max(no, 1)), f = new Float32Array(words), u = new Uint32Array(words), calls = box.start = new Uint32Array(5 * PICTURES * meshes + 8);
    for (const s of box.shapes){
      const o = SHAPE_WORDS * s.no;
      f.set(s.sides.flat(), o); f.set(s.errors, o + 24); u.set([s.first, s.meshes.length, s.list, s.cap], o + 32);
      s.meshes.forEach((m, k) => m.at.forEach((p, v) => { p.set({ first: v * lists + s.list + k * s.cap }); calls[5 * (v * meshes + s.first + k)] = m.n; }));
    }
    calls[15 * meshes] = calls[15 * meshes + 4] = 6;   /* the marks: six vertices each */
    box.things = gpuBuffer('things', box.words.byteLength || 128, 'storage to');
    box.shapesAt = gpuBuffer('shapes', f, 'storage');
    box.looks = gpuBuffer('things, looks', 4 * LOOK_WORDS * Math.max(box.places, 1), 'storage'); box.lists = gpuBuffer('things, lists', 16 * PICTURES * Math.max(lists, 1), 'storage');
    box.calls = gpuBuffer('things, calls', calls.byteLength, 'storage indirect to'); box.marks = gpuBuffer('things, marks', 64 * Math.max(box.places, 1), 'storage');
    box.from = 0; box.to = box.n;
  }
  if (box.to > box.from) device.queue.writeBuffer(box.things.buffer, 4 * THING_WORDS * box.from, box.words, 4 * THING_WORDS * box.from, 4 * THING_WORDS * (box.to - box.from));
  box.from = Infinity; box.to = 0;
}
const thingsAre = () => thingBox.live.size > 0 && thingBox.shapes.size > 0;
/* The calls of the picture v; only — other programs for the frame: 'place' — where the things are seen at all, 'mask' — the marks of them in the finished frame */
function thingDraws(v, lamps, only = ''){
  const box = thingBox, out = [];
  for (const s of box.shapes){
    const prog = s.material[only || (lamps ? 'lit' : 'dark')][v];
    if (s.count && prog.pipeline) s.meshes.forEach((m, k) => out.push({ prog, index: m.index, from: { buffer: box.calls, at: 20 * (v * box.size.meshes + s.first + k) }, bind: { list: m.at[v], bases: basesNumbers, corners: m.corners, things: box.things, lists: box.lists, ...s.material.bind } }));
  }
  return out;
}
/* Asks the card what is seen; the water map and the nodes of the water have to be there. dt — step of the world, s; dot2 — m that a pixel of the picture for the water takes a metre away */
function thingFind(dt, dot2){
  const box = thingBox;
  thingRoom();
  basesNumbers.set({ at: box.bases.flatMap(b => b ? [b.at[0] - world.ox, b.at[1], b.at[2] - world.oz, b.on ? 1 : 0] : [0, 0, 0, 0]) });
  sieveNumbers.set({ n: box.n, ...box.size, marks: box.places, dt, dot2 });
  markNumbers.forEach((p, k) => p.set({ up: k, first: k * box.places }));
  device.queue.writeBuffer(box.calls.buffer, 0, box.start);
  gpuRun('things, seen', [{ prog: progObjSee, bind: { sieve: sieveNumbers, bases: basesNumbers, things: box.things, shapes: box.shapesAt, looksOut: box.looks, listsOut: box.lists, calls: box.calls, marksOut: box.marks }, size: [Math.ceil(box.n / 64), 1, 1] }]);
}
/* Where the water has to look for them: into its nodes */
function thingMark(target){
  const box = thingBox;
  gpuPass('things, marks', { targets: [{ to: target, clear: [0, 0, 0, 0] }], draws: [0, 1].map(k => ({ prog: progMark, from: { buffer: box.calls, at: 4 * (15 * box.size.meshes + 4 * k) }, bind: { kind: markNumbers[k], marks: box.marks } })) });
  gpuRun('things, marked', [{ prog: progMarked, bind: { marksT: target, nodesOut: gpuThings.nodes }, size: CALL.nodes }]);
}

/* The light on the things, by the six sides; white surfaces in the air and under the water: as in js/api.js, js/scene/objects.js and render.js */
let envNow = null;
function lightNow(){
  const env = envNow, k = env.sky, sy = Math.max(env.sun[1], 0), sky = env.edSky.map((v, i) => v + (k.sunE[i] - k.sunB[i]) * sy);
  return { dir: env.sun, direct: k.sunB, sky, water: env.lsea.map((v, i) => Math.PI * v + 0.05 * sky[i] + (env.bottom ? 0.7 * env.floorMean[i] * env.edUp[i] * Math.exp(-2 * env.kdT[i] * (env.floorDepth + env.floorDrop)) : 0)) };
}
function sideLight({ dir, direct, sky, water }){
  return [0, 1, 2, 3, 4, 5].map(k => {
    const s = k & 1 ? -1 : 1, i = k >> 1, sun = Math.max(s * dir[i], 0), up = 0.5 + (i === 1 ? 0.5 * s : 0);
    return direct.map((v, c) => (v * sun + sky[c] * up + water[c] * (1 - up)) / Math.PI);
  });
}
function whites(env){
  const k = env.sky, sy = Math.max(env.sun[1], 0);
  return { uWhiteW: env.edUp.map(v => v / Math.PI), uWhiteA: env.edSky.map((v, i) => (v + (k.sunE[i] - k.sunB[i]) * sy + k.sunB[i]) / Math.PI) };
}
const wideK = eye => 1 + 1.3 / (1 + 0.25 * Math.abs(eye[1])), wideView = ({ eye, th, asp }) => [wideK(eye) * th * asp, wideK(eye) * th];
function sphereInFrame(at, R, { eye, Fw, Rt, Ut }, [tx, ty]){
  const a = sub(at, eye), f = dot(a, Fw), d = Math.max(f, 0);
  return f > -R && Math.abs(dot(a, Rt)) < d * tx + R * Math.hypot(1, tx) && Math.abs(dot(a, Ut)) < d * ty + R * Math.hypot(1, ty);
}
function thingNumbers(env, P, time){
  const light = lightNow(), { uWhiteW, uWhiteA } = whites(env), { a, bp, bbp, K, body, loss } = sightWater(env, P, false), s = sightThings(env, P, time), of = l => [Math.max(l.B, 0), l.c, l.K];
  return { litSky: light.sky, litWater: light.water, sideL: sideLight(light).flatMap(e => [...e, 0]), whiteA: uWhiteA, whiteW: uWhiteW, loss, ahead: body.map((v, i) => sightRay(a[i], bp[i], bbp[i], WATER_BW[i], K[i]) * env.edUp[i] / Math.max(1.7689 * v, 1e-9)),
    lossLeast: Math.min(...env.waterA.map((v, i) => v + env.plkA[i] + WATER_BW[i] + (env.waterBp[i] + env.plkBp[i]) * (1 - 0.924))), floorY: 2 - env.floorDepth - env.floorDrop, spark: P.glint * (1 - env.storm),
    seen: [...of(s.tone), s.side, ...of(s.tint), 0, env.waterBp[1] + env.plkBp[1], sightDetail(P.floor.look), 0, 0] };
}
/* The lamps of the frame: list — of the host, { at — in the world, m, color, power, peak, reach, of } (js/scene/lamps.js). The camera is that of the last answer of the card, and the view is taken wider: which lamps count changes slowly */
function lampNumbers(list, env, P, view, th){
  const { eye: [x, y, z] } = told, Fw = view.look, Rt = norm(cross(Fw, Math.abs(Fw[1]) > 0.999 ? [1, 0, 0] : [0, 1, 0])), under = told.deep > 0, v = { eye: [x - world.ox, y, z - world.oz], Fw, Rt, Ut: cross(Rt, Fw), th: 1.2 * th, asp: view.W / view.H, W: view.W, H: view.H };
  const { lamps, sources } = lampsOf(list, env, P, { v, range: underRange(env), under, nearSurf: Math.abs(told.deep) < 0.5 + 0.1 * hs });
  const wet = told.deep > -0.5 - 0.1 * hs, rays = raysOf({ v: { ...v, th }, env, P, wet, lamps, camSurfY: ocean.camSurfY }), q = Array(96).fill(0), p = Array(96).fill(0), c = Array(96).fill(0), g = Array(24).fill(0);
  [lamps, sources, rays].forEach((of, k) => of.forEach(({ at, color, power, range, glint, level, of: { pose } }, i) => {
    const o = 8 * k + i;
    [...at, range].forEach((v, j) => { p[4 * o + j] = v; });
    [...color.map(q => q * power), level - at[1]].forEach((v, j) => { c[4 * o + j] = v; });
    g[o] = glint;
    if (pose) [...pose.at, pose.body.first + pose.index + 1].forEach((v, j) => { q[4 * o + j] = v; });
  }));
  thingBox.shine = new Set(sources.map(q => q.of));
  return { lamps, rays, numbers: { lampN: [lamps.length, sources.length, rays.length], lampP: p, lampC: c, lampG: g, lampQ: q } };
}
/* A tile for the material of a module: layers of n × n points, two numbers of 8 bits each, one after another in data; it repeats, has mips and is compressed where the card can do it */
function tileNew(data, n, layers){
  const t = gpuTexture('tile of a module', 'rg8unorm', { size: n, layers, mips: true, use: 'sample target to' });
  for (let l = 0; l < layers; l++) device.queue.writeTexture({ texture: t.tex, origin: [0, 0, l] }, data, { offset: 2 * n * n * l, bytesPerRow: 2 * n }, [n, n]);
  gpuBegin(); gpuMipsDrawn(t); const packed = gpuPack(t, 'bc5'); gpuEnd();
  return packed;
}
/* What js/webgpu/objects/ asks of the ocean. material(text, kinds, maps) — text: a chunk with ownMove and ownLook, kinds — { name: type } of the numbers it reads as own.name, maps — { name: texture } */
const thingsApi = {
  shape: thingShape, dropShape: thingShapeFree, base: thingBase, thing: thingNew, plain: plainMaterial,
  corners(shape, words){ device.queue.writeBuffer(shape.meshes[0].corners.buffer, 0, words); },
  material(text, kinds, maps){
    const own = gpuStruct('OwnNow', kinds), numbers = gpuParams(own, 'material of a module'), of = thingMaterial('things of a module', text, own.wgsl + '@group(0) @binding(AUTO) var<uniform> own: OwnNow;\n');
    of.bind = { own: numbers, skinS: gpuSampler({ grazing: 4 }), ...maps };
    gpuBuilt();
    return { of, set: numbers.set };
  },
  /* Are the programs of all the materials built */
  get ready(){ return [...thingBox.shapes].every(s => [...s.material.dark, ...s.material.lit, ...s.material.place, ...s.material.mask].every(p => p.pipeline)) && [...bodies].every(b => b.prog.pipeline); },
  get shine(){ return thingBox.shine || new Set(); },   /* of — the lamps that count now */
};
