/* The sea floor: its tile, its map of heights, the coral sand and the mesh. What a floor is and what its shaders have to answer is written in js/scene/floortex.js. The tile and the maps are drawn once, when a floor appears; which pieces of the
   mesh stand in the view the card finds itself (wgsl/scene/pieces.wgsl) */
const FT_PLACES = 8, FL_RANGE = 400, PIECES = 128;   /* maps of a floor at most, as in common/scene.wgsl; how far the floor is drawn, m; places for each mesh, as in pieces.wgsl */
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
const GROUND = FLOOR + TONE + LIGHTING + SAND + UNDERWATER + WATERLINE + BEND + LAMPS_NOW + LAMPS_COMMON + FLOOR_WGSL, PICTURE_FORMAT = 'rgba16float';
const progFloorPlace = gpuRender('floor, place', GROUND, { targets: ['rg16uint'], depth: { compare: 'less' }, fs: 'fsPlace' }), progFloor = gpuRenderBoth('floor', GROUND, { targets: [FRAME_FORMAT], depth: { write: false, compare: 'equal' } }), progGround = gpuRenderBoth('floor, for the water', GROUND, { targets: [PICTURE_FORMAT], depth: { compare: 'less' }, vs: 'vsBent', fs: 'fsBent' });
const progPieces = gpuCompute('floor, pieces', NUMBERS + BEND + PIECES_CS);

const ftNone = [gpuTexture('no floor', 'rgba8unorm', { size: 1, layers: 2 }), gpuTexture('no floor, fields', 'rgba8unorm', { size: 1 })];
let ftKind = '', sandTex = null;
const MAP_ONE = gpuStruct('MapOne', { sides: 'vec3f', form: 'i32' }), mapOnes = Array.from({ length: FT_PLACES }, () => gpuParams(MAP_ONE));
/* Between which heights the drawn ground of the frame lies, m from the mean level: [low, high]; without a map — the mean of the relief */
function floorSpan({ floor: { map }, floorDepth, floorDrop }){
  const y = 2 - floorDepth - floorDrop;
  return map ? [map.low, map.high].map(h => y + Math.min(h, map.top)) : [y, y];
}
const SAND_TURNS = [[0.8021, 0.5972, 1 / SAND_SIDE], [0.6216, -0.7833, 0.59 / SAND_SIDE]];   /* the same in common/sand.wgsl */
let floorFeet = [];   /* from the host (feet, js/webgpu/api.js) */
function floorNumbers(env){
  const { look, map } = env.floor, { ox, oz } = world, part = v => v - Math.floor(v), at = Array(4 * FT_PLACES).fill(0);
  if (map) [map.at, ...map.more.map(q => q.at)].forEach(([x, z], i) => { at[4 * i] = x; at[4 * i + 1] = z; });
  return { floorDepth: env.floorDepth, floorDrop: env.floorDrop, floorLook: [look.dunes, look.ripples, look.meadows, look.heads ? 1 : 0], floorMap: map ? [...map.at, 1 / map.side[0], 1 / map.side[1]] : [0, 0, 0, 0], floorMapH: map ? [map.low, map.high - map.low, map.top, 1] : [0, 0, 0, 0],
    floorAt: at, floorPlaces: map ? 1 + map.more.length : 0, floorGround: look.ground, floorMean: env.floorMean, rubble: look.rubble || 0, sandO: SAND_TURNS.flatMap(([c, s, k]) => [part((c * ox - s * oz) * k), part((s * ox + c * oz) * k)]),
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
  if (ftKind){ gpuDrop(T.floorAT); gpuDrop(T.floorBT); }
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
  T.floorAT = relief; T.floorBT = gpuPack(fields, 'bc7');   /* the relief stays as it is: a ray is stopped by it */
}

/* The mesh: the ready pieces of js/scene/floormesh.js in one buffer of vertices and one of their numbers. calls — what an indirect call of each mesh begins with: numbers, places (filled by the card), first number, first vertex, 0 */
const gpuMesh = (v, n, tri) => ({ v, tri });   /* floormesh.js asks for a mesh by this name */
const floorKits = {}, FL_MESH = gpuStruct('Mesh', { list: 'u32' }), LOOK = gpuStruct('Look', { bent: 'f32', range: 'f32', span: 'vec2f', meshes: 'u32', variants: 'u32', whole: 'f32' });
const looks = [0, 1].map(k => gpuParams(LOOK, 'look ' + k));
function floorKitOf(look){
  const key = !!look.heads;
  if (floorKits[key]) return floorKits[key];
  const kit = floorKit({ heads: key }), meshes = [...kit.flat(), kit.far], v = [], tri = [], calls = [];
  for (const m of meshes){ calls.push(m.tri.length, 0, tri.length, v.length / 3, 0); for (const x of m.v) v.push(x); for (const i of m.tri) tri.push(i); }
  const views = [0, 1].map(k => ({ calls: gpuBuffer('floor, calls ' + k, 4 * calls.length, 'storage indirect to'), pieces: gpuBuffer('floor, places ' + k, 8 * PIECES * meshes.length, 'storage') }));
  return floorKits[key] = { variants: kit.length, n: meshes.length, first: new Uint32Array(calls), views, corners: gpuBuffer('floor, corners', new Float32Array(v), 'storage'), index: gpuBuffer('floor, index', new Uint32Array(tri), 'index'),
    meshes: meshes.map((_, m) => { const p = gpuParams(FL_MESH, 'mesh ' + m); p.set({ list: PIECES * m }); return p; }) };
}
/* bent — 0: the floor itself, for an eye in the water; 1: the picture for the water. floorFind — asks which pieces are seen, floorDraws — the calls that draw them */
function floorFind(env, bent, range){
  const kit = floorKitOf(env.floor.look), { calls, pieces } = kit.views[bent];
  device.queue.writeBuffer(calls.buffer, 0, kit.first);
  looks[bent].set({ bent, range, span: floorSpan(env), meshes: kit.n, variants: kit.variants, whole: FL_WHOLE });
  gpuRun('floor, pieces', [{ prog: progPieces, bind: { look: looks[bent], piecesOut: pieces, calls }, size: [16, 1, 1] }]);
}
function floorDraws(env, bent, prog){
  const kit = floorKitOf(env.floor.look), { calls, pieces } = kit.views[bent];
  return kit.meshes.map((mesh, m) => ({ prog, index: kit.index, from: { buffer: calls, at: 20 * m }, bind: { mesh, corners: kit.corners, pieces } }));
}
