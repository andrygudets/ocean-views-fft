/* The sea floor: its tile, its map of heights, the coral sand and the mesh. What a floor is and what its shaders have to answer is written in webgl/scene/floortex.js. The tile and the maps are drawn once, when a floor appears, and with them it is found
   how strongly the ground bends; by that the card divides the triangles of the mesh for every view (webgpu/shaders/scene/floorsplit.wgsl) */
const FL_RANGE = 400;   /* how far the floor is drawn, m */
const floorFormat = STORES.RIP_STORE;
gpuMipsFor(floorFormat); gpuMipsFor('rgba8unorm'); gpuMipsDrawnFor('rg8unorm');
const FLOOR = NUMBERS + NOISE + SCENE;
const progTile = gpuRender('floor, tile', FLOOR + FULL_VS + FLOORTEX_FS, { targets: [floorFormat, 'rgba8unorm'] }), progRubble = gpuRender('coral sand', NUMBERS + NOISE + FULL_VS + RUBBLE_FS, { targets: Array(4).fill('rg8unorm') });
/* The shaders of the floors of the page: a tile of its own and the map */
const floorProgs = Object.fromEntries(Object.entries(FLOORS).map(([kind, { tile, map }]) => [kind, {
  tile: tile ? gpuRender('floor, tile of ' + kind, FLOOR + FULL_VS + tile, { targets: [floorFormat, 'rgba8unorm'] }) : progTile,
  map: map ? gpuRender('floor, map of ' + kind, FLOOR + CUBIC + FULL_VS + (map.shader || MAPPOINTS) + FLOORMAP_FS, { targets: [floorFormat] }) : null,
}]));
yield;
const GROUND = FLOOR + TONE + KEEP + LIGHTING + SAND + UNDERWATER + WATERLINE + BEND + LAMPS_NOW + LAMPS_COMMON + FLOORBITS + FLOOR_WGSL, PICTURE_FORMAT = 'rgba16float';
const progFloorPlace = gpuRender('floor, place', GROUND, { targets: ['rg16uint'], depth: { compare: 'less' }, fs: 'fsPlace' }), progFloor = gpuRenderBoth('floor', GROUND, { targets: [FRAME_FORMAT], depth: { write: false, compare: 'equal' } }), progGround = gpuRenderBoth('floor, for the water', GROUND, { targets: [PICTURE_FORMAT], depth: { compare: 'less' }, vs: 'vsBent', fs: 'fsBent' });
const progBits = Object.fromEntries(['Field', 'Most', 'Start', 'Base', 'Next', 'Split'].map(n => [n, gpuCompute('floor, ' + n, FLOOR + BEND + HALVING + FLOORBITS + FLOORSPLIT_CS, 'main' + n)]));

const ftNone = [gpuTexture('no floor', 'rgba8unorm', { size: 1, layers: 2 }), gpuTexture('no floor, fields', 'rgba8unorm', { size: 1 })];
let ftKind = '', sandTex = null, floorField = null;
/* What is asked for when a floor appears: how strongly each of its layers bends, the tile and up to FT_PLACES maps, a level after a level */
const FIELD_OF = gpuStruct('FieldOf', { l: 'u32', layer: 'u32' }), fieldSteps = Array.from({ length: 1 + FT_PLACES }, (_, layer) => Array.from({ length: 9 }, (_, l) => { const p = gpuParams(FIELD_OF); p.set({ l, layer }); return { l, p }; }));
const MAP_ONE = gpuStruct('MapOne', { sides: 'vec3f', form: 'i32' }), mapOnes = Array.from({ length: FT_PLACES }, () => gpuParams(MAP_ONE));
let floorFeet = [];   /* from the host (feet, webgpu/api.js) */
function floorNumbers(env){
  const { look } = env.floor, q = floorForm(env.floor), { ox, oz } = world, at = Array(4 * FT_PLACES).fill(0);
  q.at.forEach(([x, z], i) => { at[4 * i] = x; at[4 * i + 1] = z; });
  /* whether the waves raise silt anywhere over the map: at its highest ground, 1.5 m on top for the ridges of the tile */
  const silty = env.floor.map && siltAt(env.siltWaves, -floorSpan(env)[1] - 1.5) > 0;
  return { siltOn: silty ? 1 : 0, floorDepth: env.floorDepth, floorDrop: env.floorDrop, floorLook: q.look, floorMap: q.map, floorMapH: q.mapH,
    floorAt: at, floorPlaces: q.at.length, floorGround: look.ground, floorMean: env.floorMean, rubble: look.rubble || 0, sandO: sandAt(),
    feetN: floorFeet.length, feet: Array.from({ length: 24 }, (_, i) => floorFeet[i]).flatMap(q => q ? [q.at[0] - ox, q.at[1] - oz, ...q.half, ...q.axis, q.k, 0] : Array(8).fill(0)) };
}
/* The textures of the floor that is on, or of none. Called inside a frame */
function floorTextures(on, floor){
  const T = gpuThings, kind = on ? floor.kind : '', much = on && floor.look.rubble > 0;
  if (much !== !!sandTex){
    if (sandTex) gpuDrop(sandTex);
    sandTex = much ? gpuTexture('coral sand', 'rg8unorm', { size: SAND_N, layers: 4, mips: true }) : null;
    if (much){ gpuPass('coral sand', { targets: [0, 1, 2, 3].map(l => ({ to: gpuView(sandTex, 0, l), clear: [0, 0, 0, 0] })), draws: [{ prog: progRubble }] }); gpuMipsDrawn(sandTex); sandTex = gpuPack(sandTex, 'bc5'); }
    T.sandT = sandTex || ftNone[0];
  }
  if (kind === ftKind) return;
  if (ftKind){ gpuDrop(T.floorAT); gpuDrop(T.floorBT); gpuDrop(floorField); floorField = null; }
  ftKind = kind;
  [T.floorAT, T.floorBT] = ftNone;
  if (!kind) return;
  const map = FLOORS[kind].map, forms = map ? [0, ...map.more.map(q => q.form)] : [], use = 'sample target store';
  const relief = gpuTexture('floor, relief', floorFormat, { size: FT_N, layers: Math.max(1 + forms.length, 2), mips: true, use }), fields = gpuTexture('floor, fields', 'rgba8unorm', { size: FT_N, mips: true, use });
  gpuPass('floor, tile', { targets: [{ to: gpuView(relief, 0, 0), clear: [0, 0, 0, 0] }, { to: gpuView(fields, 0, 0), clear: [0, 0, 0, 0] }], draws: [{ prog: floorProgs[kind].tile }] });
  let points = null;
  if (map && map.data){   /* a map by a picture: its points, 16 bits each */
    const s = atob(map.data), b = Uint8Array.from(s, c => c.charCodeAt(0)), [w, h] = map.points;
    points = gpuTexture('floor, points', 'r16uint', { size: [w, h], use: 'sample to' });
    device.queue.writeTexture({ texture: points.tex }, b, { bytesPerRow: 2 * w }, [w, h]);
  }
  forms.forEach((form, i) => {
    mapOnes[i].set({ sides: [...map.side, map.high - map.low], form });
    gpuPass('floor, map', { targets: [{ to: gpuView(relief, 0, 1 + i), clear: [0, 0, 0, 0] }], draws: [{ prog: floorProgs[kind].map, bind: { mapOne: mapOnes[i], ...(points ? { mapT: points } : {}) } }] });
  });
  gpuMips(relief, fields);
  if (points) gpuAfter.push(() => gpuDrop(points));
  floorField = gpuBuffer('floor, field', 8 * 87381 * (1 + forms.length), 'storage');   /* 87381 — FIELD_ALL of common/halving.wgsl */
  gpuRun('floor, how it bends', fieldSteps.slice(0, 1 + forms.length).flatMap(steps => steps.map(({ l, p }) => ({ prog: l ? progBits.Most : progBits.Field, bind: { fieldOf: p, floorAT: relief, fieldOut: floorField }, size: [Math.ceil((256 >> l) / 8), Math.ceil((256 >> l) / 8), 1] }))));
  T.floorAT = relief; T.floorBT = gpuPack(fields, 'bc7');   /* the relief stays as it is: a ray is stopped by it */
}

/* The mesh, for two views: 0 — the floor itself, for an eye in the water, 1 — the picture for the water, whose pixels are larger. BITS_MISS — how many pixels of the view the mesh may miss the ground by, from above: what is drawn misses by about a fifth of it.
   BITS_STEPS — 19 halvings from the first triangles to the smallest, and one more in which those stay; two in a call (SPLIT_DEEPER). floorFind — asks for the triangles, floorDraws — the calls that draw them */
const BITS_MOST = 120000, BITS_MISS = [10, 6], BITS_STEPS = 20, LOOK = gpuStruct('Look', { bent: 'f32', range: 'f32', miss: 'f32' });
const floorViews = [0, 1].map(k => ({ look: gpuParams(LOOK, 'look ' + k), bits: gpuBuffer('floor, triangles ' + k, 32 * BITS_MOST, 'storage'), seen: gpuBuffer('floor, those that stay ' + k, 4 * BITS_MOST, 'storage'), count: gpuBuffer('floor, count ' + k, 20, 'storage from'), call: gpuBuffer('floor, calls ' + k, 16, 'storage indirect'), told: 0 }));
for (const v of floorViews) v.tell = gpuTell(v.count, got => { v.told = new Uint32Array(got)[1]; });
/* floorAsked — is the floor needed in the picture for the water of this frame: the card itself answers, before the triangles are made (scene/floorseen.wgsl); floorAsks — a new frame, nobody has asked yet */
gpuThings.floorAsked = gpuBuffer('floor, asked', 4, 'storage to');
const floorAsks = () => device.queue.writeBuffer(gpuThings.floorAsked.buffer, 0, new Uint32Array(1));
function floorFind(env, bent, range){
  const { look, bits, seen, count, call } = floorViews[bent], bind = { look, bitsNow: bits, bitsSeen: seen, count, splitCall: call, field: floorField }, of = (n, size) => ({ prog: progBits[n], bind, size });
  look.set({ bent, range, miss: BITS_MISS[bent] });
  const step = [of('Next', [1, 1, 1]), of('Split', [64, 1, 1])   /* BITS_LANES of scene/floorsplit.wgsl by 64 */];
  gpuRun('floor, triangles', [of('Start', [1, 1, 1]), of('Base', [1, 1, 1]), ...Array(BITS_STEPS / SPLIT_DEEPER).fill(step).flat(), step[0]]);
  floorViews[bent].tell.ask();
}
const floorDraws = (env, bent, prog) => { const { bits, seen, call } = floorViews[bent]; return [{ prog, from: { buffer: call }, bind: { floorBits: bits, floorSeen: seen } }]; };
/* The same triangles in the wire mode */
const floorWire = gpuLater(() => [0, 1].map(k => gpuRender('floor, wire', NUMBERS + NOISE + SCENE + TONE + WIRE_COMMON + FLOORBITS + FLOOR_WGSL, { targets: [FRAME_FORMAT], depth: { compare: 'less' }, vs: 'vsWire', fs: 'fsWire', constants: { WIRE_BENT: k === 1 } })));
const floorWires = (env, bent) => floorDraws(env, bent, floorWire()[bent]);
