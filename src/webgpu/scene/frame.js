/* A frame: the numbers of the light, of the water and of the view, and the passes from the camera to the canvas. What a number means and where it comes from is written in common/scene/frame.js and in webgl/scene/render.js, the frame of the WebGL page.
   All that depends on the height of the waves under the camera is counted on the card: the camera (camera.wgsl) comes after the waves of this frame, and the nodes of the mesh, the foam and the water after it.
   What stands in the sea besides, the objects of a host and their lamps, is given to it before every frame (hostStep).
   Where the eye is, in the air, in the water or in the surface itself, is known only to the card: it writes the calls of the passes for one side and for the other (drawArgs) */
const LOST_K = 0.5;
/* What the card told of the camera some frames ago: only for what changes slowly. deep — how deep the eye is, m, for the eyes that get used to the light (common/scene/env.js); floorHere — how deep the ground lies about it, m, for the silt of the frame;
   ground — its height there from the mean level, m, for the lowest place of the camera; eye — in the world, fwd, up — for the names over the picture */
const told = { deep: -1, floorHere: 0, ground: -1e4, eye: [0, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] };
const camTell = gpuTell(camNumbers, (room, { ox, oz }) => {
  const f = new Float32Array(room), at = (n, k = 3) => [...f.subarray(CAM.at[n].at, CAM.at[n].at + k)], [x, y, z] = at('eye');
  Object.assign(told, { deep: at('isUnder', 1)[0] > 0.5 ? at('depth', 1)[0] : -at('above', 1)[0], floorHere: at('floorHere', 1)[0], ground: at('ground', 1)[0], eye: [x + ox, y, z + oz], fwd: at('fwd'), up: at('up') });
});
const floorHere = ({ floor: { map }, floorDepth, floorDrop }) => map && told.floorHere > 0 ? told.floorHere : floorDepth + floorDrop;
const ocean = { lostVar: lostVarTab, get hs(){ return hs; }, get camSurfY(){ return told.eye[1] + told.deep; } };   /* common/scene/sight.js and lamps.js read it by this name */
const breakLow = () => { const a = 1 - smooth(0, 1, (1 - jFoam + 0.15) / 0.17); return Math.min(1.6 * a, 0.025); };

seaNumbers.set({ floorAt: Array(32).fill(0), shaftP: 0, objOn: 0, marks: 0, lampN: [0, 0, 0], lampP: Array(96).fill(0), lampC: Array(96).fill(0), lampG: Array(24).fill(0), lampQ: Array(96).fill(0), all: 0, lostK: LOST_K, aniso: 8, fanR: RAD_RMAX,
  seePattern: [0, 1, 1], seeTone: [0, 1, 1], seeTint: [0, 1, 1], seeMean: [1, 1], tintBy: [0, 1, 0], tintMean: [1, 1] });
Object.assign(gpuThings, { floorAT: ftNone[0], floorBT: ftNone[1], sandT: ftNone[0], shaftT: blank, picAT: blank, picBT: blank, waterlineT: blank });

const noiseTex = gpuTexture('noise', 'rgb10a2unorm', { size: 512, mips: true });
gpuThings.noiseT = noiseTex;
/* The values of a noise in space at the corners of its cells, 64 to a side, then they repeat: the flying spray, the plankton along the rays and the Milky Way read them (mistNoise, common/noise.wgsl) */
const MIST_N = 64, mistTex = gpuTexture('noise in space', 'r8unorm', { size: MIST_N, deep: MIST_N, use: 'sample to' });
{
  const cells = new Uint8Array(MIST_N ** 3), k1 = 1597334673, k2 = 3812015801, k3 = 2798796415;
  for (let z = 0, i = 0; z < MIST_N; z++) for (let y = 0; y < MIST_N; y++) for (let x = 0; x < MIST_N; x++) cells[i++] = Math.imul(Math.imul(x, k1) ^ Math.imul(y, k2) ^ Math.imul(z, k3), k1) >>> 24;
  device.queue.writeTexture({ texture: mistTex.tex }, cells, { bytesPerRow: MIST_N, rowsPerImage: MIST_N }, [MIST_N, MIST_N, MIST_N]);
}
gpuThings.mistT = mistTex;
const progNoise = gpuRender('noise', NUMBERS + NOISE + FULL_VS + NOISETILE_FS, { targets: [noiseTex.format] });
gpuMipsDrawnFor(noiseTex.format);
const progClouds = gpuRender('clouds', NUMBERS + NOISE + FULL_VS + CLOUDS_FS, { targets: ['r8unorm'] }), SKY = NUMBERS + NOISE + SCENE + TONE + KEEP + LIGHTING;
const progSkyMap = gpuRender('sky map', SKY + FULL_VS + SKYMAP_FS, { targets: ['rgba16float'] });
yield;
const progCamera = gpuCompute('camera', NUMBERS + NOISE + SCENE + SPECTRUM + CUBIC + BREAKFIELD + WATERHEIGHT + WAKE_AT + FAN + CAMERA_CS), progLine = gpuCompute('waterline', NUMBERS + CUBIC + BREAKFIELD + WATERHEIGHT + WAKE_AT + WATERLINE_CS), progNodes = gpuCompute('nodes', NUMBERS + NOISE + SCENE + CUBIC + BREAKFIELD + SKYAT + NODELOOK + PLANKTON + FAN + FANREST + NODES_CS);
const progWaterMap = gpuRender('water in the frame', SKY + PLANKTON + WATERMASS + BREAKFIELD + FAN + FANREST + FULL_VS + WATERMAP_FS, { targets: Array(4).fill('rgba16float') });
/* The surface of the water (scene/split.wgsl): room for so many triangles, all that come up while they divide; SPLIT_MISS — see sea.split. The estimate is from above: what is drawn misses by about a tenth of it. SPLIT_STEPS — 23 halvings from the first triangles to the smallest, and one step more in which those stay */
/* A halved triangle leaves the list for two others, so no more than half of all stay, and half of the first ones (2 · 88 · 88, mainBase) */
const TRIS_MOST = 300000, TRIS_STAY = TRIS_MOST / 2 + 88 * 88, SPLIT_MISS = 10, SPLIT_STEPS = 24, SPLIT_DEEPER = 2, LEVEL = gpuStruct('Level', { l: 'u32' }), levels = [1, 2, 3, 4, 5, 6, 7, 8].map(l => { const p = gpuParams(LEVEL); p.set({ l }); return { l, p }; });
const progSplit = Object.fromEntries(['Lip', 'Field', 'Most', 'Start', 'Rows', 'Base', 'Next', 'Split', 'End', 'Stay'].map(n => [n, gpuCompute('surface, ' + n, NUMBERS + LEVEL.wgsl + NOISE + SCENE + CUBIC + BREAKFIELD + FAN + FANREST + NODES_CS + HALVING + WAKE_AT + SPLIT_CS.replace(/struct Level [^}]*}/, ''), 'main' + n)]));
const splitCount = gpuBuffer('surface, count', 24, 'storage from'), splitCall = gpuBuffer('surface, calls', 16, 'storage indirect'), splitField = gpuBuffer('surface, field', 3 * 87381 * 8, 'storage'), splitView = gpuBuffer('surface, view', 640, 'storage'), splitLip = gpuBuffer('surface, lip', 256 * 256 * 16, 'storage'), splitTold = { all: 0, seen: 0 };
const splitTell = gpuTell(splitCount, got => { [splitTold.all, splitTold.seen] = new Uint32Array(got); });
gpuThings.waterTris = gpuBuffer('surface, triangles', 64 * TRIS_MOST, 'storage'); gpuThings.waterSeen = gpuBuffer('surface, those that stay', 4 * TRIS_STAY, 'storage'); gpuThings.waterReady = gpuBuffer('surface, ready for the pixels', 88 * TRIS_STAY, 'storage');
/* The sizes of the calls are given here and not by the card. A call whose size the card gives itself costs the processor 0.08 ms in Chrome, which checks every one of them by a call of its own: 74 of them held the card up by 5 ms a frame. So each call is as large as
   may be needed, and a lane without work leaves at once */
const splitSizes = { Lip: [32, 32, 1], Field: [32, 32, 3], Most: levels.map(({ l }) => [Math.ceil((256 >> l) / 8), Math.ceil((256 >> l) / 8), 3]), Rows: [3, 1, 1], Base: [11, 11, 1] };
function splitRun(){
  const bind = { trisNow: gpuThings.waterTris, trisSeen: gpuThings.waterSeen, readyOut: gpuThings.waterReady, count: splitCount, splitCall, fieldOut: splitField, field: splitField, viewOut: splitView, splitView, lipOut: splitLip, lipIn: splitLip }, of = (n, size, more) => ({ prog: progSplit[n], bind: { ...bind, ...more }, size });
  const step = [of('Next', [1, 1, 1]), of('Split', [256, 1, 1])];   /* SPLIT_LANES of scene/split.wgsl by 64 */
  gpuRun('surface', [of('Lip', splitSizes.Lip), of('Field', splitSizes.Field), ...levels.map(({ p }, i) => of('Most', splitSizes.Most[i], { level: p })), of('Start', [1, 1, 1]), of('Rows', splitSizes.Rows), of('Base', splitSizes.Base), ...Array(SPLIT_STEPS / SPLIT_DEEPER).fill(step).flat(), of('End', [1, 1, 1]), of('Stay', [256, 1, 1])]);
  splitTell.ask();
}
const progSeen = gpuCompute('floor, seen', NUMBERS + NOISE + SCENE + TONE + SKYAT + FAN + WATERMAP + PLUME_COMMON + SPRAY_COMMON + KEEP + NOTICED + BEND + LAMPS_NOW + LAMPS_COMMON + FLOORSEEN_CS);
const progLampMark = gpuCompute('lamps, marks', NUMBERS + TONE + NOTICED + BEND + LAMPS_NOW + LAMPS_COMMON + WATERMAP + LAMPMARK_CS);
const progCells = gpuCompute('cells', NUMBERS + WAKE_AT + CELLS_CS), progNodesPack = gpuCompute('nodes, packed', NUMBERS + WAKE_AT + CELLS_CS, 'mainPack'), progPlace = gpuRender('water, place', NUMBERS + PLACE, { targets: ['rg16uint'], depth: { compare: 'less' } });
const WATER = SKY + PLANKTON + WATERMASS + UNDERWATER + WATERLINE + CUBIC + BREAKFIELD + SKYAT + BEND + LAMPS_NOW + LAMPS_COMMON + WAKE_AT + WATERSURFACE + WATERMESH;
yield;
const SLOW_FORMAT = 'rgba16float', progSlow = gpuRender('water, slow', WATER + FULL_VS + SLOW_FS, { targets: Array(4).fill(SLOW_FORMAT), fs: 'fsSlow' });
yield;
const progFoamDraw = gpuRender('water, foam', WATER + FULL_VS + WATERFOAM_FS, { targets: ['r32uint'] }), progBubbles = gpuRender('water, bubbles', WATER + FULL_VS + WATERBUBBLES_FS, { targets: ['r32uint'] });
yield;
/* The water, by programs that hold only what they need: a card reserves its registers for the fullest place of a shader, also for a branch that is never taken. plain — neither foam nor the floor nor a thing is seen; foam — with it; floor — with the look into the water;
   things — with the search for things by the reflected rays too; lit — with all that and the light of the lamps. From the air each draws the cells of its kind (webgpu/shaders/scene/kinds.wgsl); alone — that with foam, where there is no floor, no thing and no lamp. From below one of
   them draws all */
const WATER_KINDS = { plain: { WATER_FOAM: false }, foam: {}, floor: { WATER_SEES: true }, things: { WATER_SEES: true, WATER_OBJECTS: true }, lit: { WATER_SEES: true, WATER_OBJECTS: true, LAMPS: true } }, FARTHER = { write: false, compare: 'greater' };   /* FARTHER — only where the place pass has left something nearer than the far end */
const waterKinds = (label, more, first = 1) => Object.entries(WATER_KINDS).map(([n, own], k) => gpuRender(`${label}, ${n}`, WATER + KINDS + WATER_FS, { targets: [FRAME_FORMAT], depth: { format: 'depth16unorm', write: false, compare: 'equal' }, vs: 'vsKind', constants: { WATER_SKEW: false, ...more, ...own, WATER_KIND: k + first } }));
const waterNames = list => Object.fromEntries(Object.keys(WATER_KINDS).map((n, k) => [n, list[k]]));
const waterPrograms = (label, more) => ({ alone: gpuRender(label + ', alone', WATER + FARTHEST_VS + WATER_FS, { targets: [FRAME_FORMAT], depth: FARTHER, constants: { WATER_SKEW: false, ...more } }), ...waterNames(waterKinds(label, more)) });
const progWater = waterPrograms('water', {});
yield;
const progWaterGlow = waterPrograms('water, glow', { WATER_GLOW: true });
yield;
const BELOW = ['plain', 'things', 'lit'], belowPrograms = (label, more) => BELOW.map(n => gpuRender(`${label}, from below, ${n}`, WATER + FARTHEST_VS + WATERBELOW_FS, { targets: [FRAME_FORMAT], depth: FARTHER, constants: { ...more, ...WATER_KINDS[n], WATER_FOAM: true } }));
const progBelow = Object.fromEntries(belowPrograms('water', {}).map((p, k) => [BELOW[k], p]));
/* The same near a body that makes waves (scene/flow.js): only the triangles there are drawn by them, and the others hold nothing for it. Made when such a body first comes near. own — with its ripples, glow — with the night glow of the plankton: that of the other time of the day is made in advance.
   Returns { kinds, below, foam }, null until they are built */
const wakePrograms = new Map(), wakeLater = (key, make) => { if (!wakePrograms.has(key)) wakePrograms.set(key, gpuLater(make)); const all = wakePrograms.get(key)(); return all.every(p => p.pipeline) ? all : null; };
function wakeWater(own, glow){
  const more = { WATER_WAKE: true, WATER_OWN: own }, kinds = g => wakeLater(`kinds ${own} ${g}`, () => waterKinds('water at a body' + (g ? ', glow' : ''), { ...more, WATER_GLOW: g }, 6));
  const rest = wakeLater(`rest ${own}`, () => [...belowPrograms('water at a body', more), gpuRender('water at a body, foam', WATER + FULL_VS + WATERFOAM_FS, { targets: ['r32uint'], constants: more })]), now = kinds(glow);
  if (!rest || !now) return null;
  kinds(!glow);
  return { kinds: waterNames(now), below: Object.fromEntries(BELOW.map((n, k) => [n, rest[k]])), foam: rest[BELOW.length] };
}
const progKinds = gpuRender('water, kinds', NUMBERS + FULL_VS + KINDS, { depth: { format: 'depth16unorm', compare: 'always' }, fs: 'fsKind' });
yield;
const progSky = gpuRender('sky', SKY + UNDERWATER + WATERLINE + FARTHEST_VS + SKY_FS, { targets: [FRAME_FORMAT], depth: { write: false, compare: 'equal' } });
const progFog = gpuRender('spray', SKY + WATERLINE + PLUME_COMMON + SPRAY_COMMON + FULL_VS + SPRAYFOG_FS, { targets: ['rgba8unorm'] }), progFogComp = gpuRender('spray, laid', NUMBERS + TONE + FULL_VS + FOGCOMP_FS, { targets: [{ format: FRAME_FORMAT, blend: 'premul' }] });
const progEdges = [false, true].map(SPRAY_LAST => gpuRender('edges' + (SPRAY_LAST ? ', spray' : ''), NUMBERS + TONE + FULL_VS + AA_FS, { targets: [host.format], constants: { SPRAY_LAST } }));

/* The wire mode (P.wire): the triangles of the water, of the floor and of the things that this frame would show, straight, without refraction. Everything is found as for the picture; only the light is not counted */
const ZONE = gpuStruct('Zone', { fore: 'f32', long: 'f32', wide: 'f32' }), zoneNumbers = gpuParams(ZONE, 'zones');
const waterZones = gpuLater(() => [gpuRender('water at a body, zones', WATER + EGG + ZONE.wgsl + FULL_VS + ZONES_FS, { targets: [{ format: FRAME_FORMAT, blend: 'premul' }] })]);
const waterWire = gpuLater(() => [gpuRender('water, wire', NUMBERS + TONE + WIRE_COMMON + PLACE, { targets: [{ format: FRAME_FORMAT, blend: 'premul' }], depth: { write: false, compare: 'equal' }, vs: 'vsWire', fs: 'fsWire' })]);
const WIRE_BACK = [0.000803, 0.001821, 0.004694, 1];   /* behind the lines: 5, 8, 13 of 255 on the screen */
/* First what is solid, with a depth of its own, for it is seen through the water; over it the water */
function wireDraw(env, { things, floors, water }){
  const T = gpuThings;
  room.wire = room.wire || gpuTexture('wire, depth', 'depth32float', { size: [room.w, room.h], use: 'target' });
  gpuPass('wire', { targets: [{ to: T.frameT, clear: WIRE_BACK }], depth: { to: room.wire, clear: true }, draws: [...floors.flatMap(k => floorWires(env, k)), ...(things ? [0, 1].flatMap(thingWires) : [])] });
  gpuPass('wire, water', { targets: [T.frameT], depth: T.depthT, draws: [{ prog: water, from: { buffer: splitCall } }] });
}

const camState = gpuBuffer('state of the camera', 160, 'storage'), drawArgs = gpuBuffer('args', 132, 'storage indirect');
const CALL = Object.fromEntries(['air', 'water', 'specks'].map((n, i) => [n, { buffer: drawArgs, at: 16 * i }]).concat(['nodes', 'cells', 'line'].map((n, i) => [n, { buffer: drawArgs, at: 48 + 12 * i }]), ['top', 'below', 'surface'].map((n, i) => [n, { buffer: drawArgs, at: 84 + 16 * i }])));   /* camera.wgsl */
gpuMipsFor(PICTURE_FORMAT);
/* What goes by the window */
const room = { grid: null, w: 0, h: 0, n: 0, pic: [1, 1], map: [1, 1], line: [1, 1], fog: [1, 1] };
const WATER_MAP = ['wmUT', 'wmDT', 'wmKT', 'wmLT'];
function roomFor(W, H){
  const g = radGrid(W, H);
  if (room.grid !== g){
    if (room.grid){ for (const n of ['nodes', 'nodesLook', 'cells', 'lampMarks', 'waterlineT', ...WATER_MAP]) gpuDrop(gpuThings[n]); if (room.marks) gpuDrop(room.marks); room.marks = null; }
    room.grid = g;
    gpuThings.nodes = gpuBuffer('nodes', (g.most + 1) * (g.rows + 1) * 4 * 16, 'storage'); gpuThings.nodesLook = gpuBuffer('nodes, packed', (g.most + 1) * (g.rows + 1) * 16, 'storage'); gpuThings.cells = gpuBuffer('cells', g.most * g.rows * 4, 'storage'); gpuThings.lampMarks = gpuBuffer('lamps, marks', (g.most + 1) * (g.rows + 1) * 4, 'storage');
    room.map = [Math.round((g.most + 1) / 2), Math.round(g.rows * 0.71)]; room.line = mapSizes(g).line;
    for (const n of WATER_MAP) gpuThings[n] = gpuTexture('water in the frame', 'rgba16float', { size: room.map });
    gpuThings.waterlineT = gpuTexture('waterline', 'r32float', { size: room.line, use: 'sample store' });
    const n = mapSizes(g).sky;
    if (n !== room.n){
      if (room.n){ gpuDrop(gpuThings.cloudT); gpuDrop(gpuThings.skyMapT); }
      room.n = n;
      gpuThings.cloudT = gpuTexture('clouds', 'r8unorm', { size: n }); gpuThings.skyMapT = gpuTexture('sky map', 'rgba16float', { size: n });
    }
  }
  if (room.w === W && room.h === H) return;
  if (room.w) { for (const n of ['placeT', 'depthT', 'slowT', 'foamDrawnT', 'frameT']) gpuDrop(gpuThings[n]); for (const n of ['kinds', 'wire']) if (room[n]){ gpuDrop(room[n]); room[n] = null; } }
  pictureDrop(); fogDrop(); underDrop();
  room.w = W; room.h = H; room.pic = pictureSides(W, H); room.fog = [Math.max(W >> 1, 1), Math.max(H >> 1, 1)];
  const bw = W + 3 >> 2, bh = H + 3 >> 2;   /* the bubbles, a point for 4 × 4 pixels, four rows of them side by side, over the foam of the frame */
  gpuThings.placeT = gpuTexture('water, place', 'rg16uint', { size: [W, H] }); gpuThings.depthT = gpuTexture('depth', 'depth32float', { size: [W, H] });
  gpuThings.slowT = gpuTexture('water, slow', SLOW_FORMAT, { size: [bw, bh], layers: 4 });
  gpuThings.foamDrawnT = gpuTexture('water, foam', 'r32uint', { size: [4 * bw, H + (bh + 3 >> 2)] }); gpuThings.frameT = gpuTexture('frame', FRAME_FORMAT, { size: [W, H] });
}

/* The picture of the floor that the water looks into (pictureSides, common/scene/frame.js) */
let picDepth = null, pixelNow = 1e-3, sightDeepest = 0;
function pictureRoom(){
  if (picDepth) return;
  picDepth = gpuTexture('floor for the water, depth', 'depth32float', { size: room.pic, use: 'target' });
  gpuThings.picAT = gpuTexture('floor for the water', PICTURE_FORMAT, { size: room.pic, mips: true, use: 'sample target store' });
}
/* That of the reflections, for an eye in the air of what stands out of the water, in the water of what lies in it: only while there is something to be reflected */
let mirrorDepth = null;
function mirrorRoom(){
  if (!room.marks) room.marks = gpuTexture('things, marks', 'rgba16float', { size: room.map });
  if (mirrorDepth) return;
  mirrorDepth = gpuTexture('reflections, depth', 'depth32float', { size: room.pic, use: 'target' });
  gpuThings.picBT = gpuTexture('reflections', PICTURE_FORMAT, { size: room.pic, mips: true, use: 'sample target store' });
}
function pictureDrop(){ if (mirrorDepth){ gpuDrop(mirrorDepth); gpuDrop(gpuThings.picBT); mirrorDepth = null; gpuThings.picBT = blank; }  if (picDepth){ gpuDrop(picDepth); gpuDrop(gpuThings.picAT); picDepth = null; gpuThings.picAT = blank; } room.pic = pictureSides(room.w || 1, room.h || 1); }
function fogRoom(){ if (!gpuThings.fogT) gpuThings.fogT = gpuTexture('spray', 'rgba8unorm', { size: room.fog }); }
function fogDrop(){ if (gpuThings.fogT){ gpuDrop(gpuThings.fogT); gpuThings.fogT = null; } }

function lightNumbers(env, P, time){
  const k = env.sky, ct = time * (0.01 + 0.02 * env.storm);
  return { sun: env.sun, sunW: k.lightW, sunE: k.sunE, sunB: k.sunB, sunTr: env.sunTr, beam: env.beam, discC: k.disc, discQ: k.discQ, glareC: k.glare, warmC: k.warmC, haloC: k.halo, skyHor: k.hor, skyZen: k.zen, skyAnti: k.hor, twiC: k.twiC, twiD: k.twiD,
    cloudC: k.cloudC, storm: env.storm, cloudT: [ct, ct], cloudN: room.n, skyN: room.n, mist: env.mist, mistC: k.mistC, haze: env.haze, softEdge: softEdge(),
    moon: k.moon, moonAx: k.moonAx, moonC: k.moonC, moonG: k.moonG, moonPh: k.moonPh, moonQ: k.moonQ, starK: k.stars, eqX: k.eq[0], eqY: k.eq[1], eqZ: k.eq[2] };
}
function waterNumbers(env, P, time){
  const pairs = [...plk.W];
  return { ...waterLook(env, P, time), waterA: env.waterA, waterBp: env.waterBp, waterBw: env.waterBw, edSky: env.edSky, edUp: env.edUp, kdT: env.kdT, lsea: env.lsea, scatK: env.scatK, surfLoss: env.surfLoss, driftPos: world.drift,
    plkA: env.plkA, plkBp: env.plkBp, plkBb: env.plkBb, plkCh: env.plkCh, plkQ: env.plkQ, plkRow: world.plkRow, plkG: plk.G, plkW: [0, 1, 2, 3, 4, 5].flatMap(i => [pairs[2 * i], pairs[2 * i + 1], 0, 0]), plkH: plk.H, siltW: env.siltWaves.waves, siltK: [env.siltWaves.speed, env.siltWaves.amount, env.silt],
    bio: env.bio, bioC: env.bioC, bioD: env.bioD,
    foamK: P.foam > 0 && foamLive ? 1 : 0, foamAmt, tex: P.ftex, patPos: world.pat, brkLow: breakLow(),
    glint: P.glint, farWave: farWave(P), hue: env.hue };
}
/* How far the floor is noticed in the water of the frame (common/scene/sight.js), and what is needed to look into it: scene/floorseen.wgsl carries it to the nodes of the mesh */
function sightNumbers(env, P, sight){
  const { mean } = sight, by = mean.tint.by;
  return { seePattern: sightUni(mean.pattern), seeTone: sightUni(mean.even), seeTint: sightUni(mean.tint), seeMean: sightMean(env, P), tintBy: by, tintMean: sightTone(env, P, by) };
}
/* view — { W, H, fov, near, far, eye: [x, y, z] in the world, without the waves, look: [x, y, z], at: [x, z] — where the waves are asked for, boat: null or { mast }, fresh — it has just come there }. dt — the step of the world, 0 — it stands; dtCam — of the camera */
let noiseDone = false, frameNo = 0, hostStep = null;   /* hostStep(P, time) — the host puts its objects to their places (thingsApi) and returns its lamps */
function frameDraw(target, view, P, time, dt, dtCam, still){
  const { W, H, boat, eye } = view, th = Math.tan(0.5 * view.fov), step = simulateNumbers(time, dt, P);
  frameNo++; pixelNow = 2 * th / H;
  worldShift(P.wind, [driftPosX, driftPosZ], [ownPosX, ownPosZ], gustPos);
  planktonStep(time, [driftPosX - ownPosX, driftPosZ - ownPosZ], [ownPosX, ownPosZ], P.U, Math.max(told.deep, 0));
  const env = sceneEnv(P, time, told.deep, dtCam);
  roomFor(W, H);
  envNow = env;
  const shining = hostStep ? hostStep(P, time) : [], things = thingsAre(), { lamps, rays, numbers: lampNow } = lampNumbers(shining, env, P, view, th), lit = lamps.length > 0, light = lit ? 'lit' : 'dark';
  foamLive = foamLive || step.foams;
  /* on which sides of the surface the eye may be at all, whatever wave comes: only the passes for them are asked for */
  const wave = 1.5 * hs + 1, mayWet = !boat && eye[1] < wave, mayDry = !!boat || eye[1] > -wave;
  const sight = sightFrame(env, P, { rip: rippleRest(P), lost: sightLost }, time), bottom = env.bottom > 0 && (mayWet || !floorLost(env, sight.deep)), spray = P.sprayAmt > 0 && step.plumes && mayDry;
  sightDeepest = sight ? 1.1 * sight.stand + P.depth : 0;
  const near = 2 * th / H * (Math.abs(boat ? boat.mast : eye[1]) - 2 * hs) < 0.006, rip = rippleNumbers(P.wind, world.drift, P.U, time, P.F, near), { grid } = room;
  seaNumbers.set({ time, pxS: [2 / W, 2 / H], pixAng: 2 * th / H, org: [world.ox, world.oz], ...step.numbers, ...rip.numbers, ...lightNumbers(env, P, time), ...waterNumbers(env, P, time), ...floorNumbers(env), ...underNumbers(env, P, W, H, th), ...(bottom ? sightNumbers(env, P, sight) : {}),
    bottom: bottom ? 1 : 0, ground: bottom ? 1 : 0, picN: room.pic, wmN: room.map, low: bottom ? Math.max(P.depth - 1, 2) : 20, lineN: room.line, fogN: room.fog, jit: frameNo % 4096, rare: P.U < 15 ? 1 : 0, sprayOn: P.sprayAmt > 0 ? 1 : 0, shaftOn: mayWet ? 1 : 0,
    ...thingNumbers(env, P, time), ...lampNow, objOn: things ? 1 : 0, marks: (lit ? 1 : 0) + (things ? 2 : 0),
    eye: [eye[0] - world.ox, eye[1], eye[2] - world.oz], look: view.look, th, asp: W / H, nearZ: view.near, farZ: view.far, onBoat: boat ? 1 : 0, boatAt: [view.at[0] - world.ox, view.at[1] - world.oz], mast: boat ? boat.mast : 0,
    boatNew: view.fresh ? 1 : 0, dtBoat: dtCam, across: grid.cols, lines: grid.rows, most: grid.most });
  const T = gpuThings, none = [0, 0, 0, 0], whole = (label, to, prog, from) => gpuPass(label, { targets: [{ to, clear: none }], draws: [{ prog, from }] });
  /* the programs of the wire mode are asked for at its first frame; until they are built the usual picture stands */
  const wire = P.wire && [waterWire, ...(bottom ? [floorWire] : []), ...(things ? [...new Set([...thingBox.shapes].filter(s => s.count).map(s => s.material.wire))] : [])].map(f => f()).flat().every(p => p.pipeline);
  seaNumbers.set({ all: wire ? 2 : 0, split: SPLIT_MISS });
  gpuBegin();
  if (!noiseDone){ whole('noise', gpuView(noiseTex, 0, 0), progNoise); gpuMipsDrawn(noiseTex); noiseDone = true; }
  floorTextures(env.bottom > 0, P.floor);
  if (!still || step.spectrum || simFresh) simulateRun(step);
  if (env.storm > 0) whole('clouds', T.cloudT, progClouds);
  whole('sky map', T.skyMapT, progSkyMap);
  gpuRun('camera', [{ prog: progCamera, bind: { made: camNumbers, state: camState, args: drawArgs }, size: [1, 1, 1] }]);
  const sees = surfaceMaySee(view, th, hs);   /* scene/seen.js */
  if (sees) rippleRun(rip); else if (rip.spectrum) rippleSpectrum();
  bodiesRun(P);
  const waked = flowRun(P, view, (at, R) => sees && placeMaySee(view, th, hs, at, 1.3 * R + 2), time, own => wakeWater(own, env.bio > 0));   /* the water around a body (scene/flow.js) */
  camTell.ask({ ox: world.ox, oz: world.oz });
  probesAsk(P, time, ftKind);
  const looks_ = bottom && mayDry;   /* the water looks for the floor */
  if (looks_) floorAsks();
  if (looks_ || things || (lit && mayDry)) gpuPass('water in the frame', { targets: WATER_MAP.map(n => ({ to: T[n], clear: none })), draws: [{ prog: progWaterMap }] });
  gpuRun('mesh of the water', [{ prog: progNodes, bind: { nodesOut: T.nodes }, size: CALL.nodes }, ...(looks_ ? [{ prog: progSeen, bind: { nodesOut: T.nodes }, size: CALL.nodes }] : []), ...(mayWet ? [{ prog: progLine, bind: { lineOut: T.waterlineT }, size: CALL.line }] : [])]);
  if (things) thingFind(dt, 2.4 * th / room.pic[1]);
  if (looks_ || things){   /* the things first: what they hide of the floor costs nothing */
    pictureRoom();
    if (looks_) floorFind(env, 1, FL_RANGE);
    if (!wire) gpuPass('floor for the water', { targets: [{ to: gpuView(T.picAT, 0, 0), clear: none }], depth: { to: picDepth, clear: true }, draws: [...(things ? thingDraws(1, lit) : []), ...(looks_ ? floorDraws(env, 1, progGround[light]) : [])] });
    if (!wire) gpuMips(T.picAT);
  }
  if (things && !wire){
    mirrorRoom();
    gpuPass('reflections', { targets: [{ to: gpuView(T.picBT, 0, 0), clear: none }], depth: { to: mirrorDepth, clear: true }, draws: thingDraws(2, lit) });
    gpuMips(T.picBT);
    thingMark(room.marks);
  }
  gpuRun('cells of the water', [...(lit && mayDry ? [{ prog: progLampMark, bind: { lampMarksOut: T.lampMarks }, size: CALL.nodes }] : []), { prog: progCells, bind: { cellsOut: T.cells }, size: CALL.cells }, { prog: progNodesPack, bind: { nodesLookOut: T.nodesLook }, size: CALL.nodes }]);   /* after the things: they are marked in it */
  if (sees) splitRun();
  if (bottom && mayWet) floorFind(env, 0, lampNow.lampN[1] > 0 ? underRange(env) : Math.min(underRange(env), sightGround(env)));   /* what a lamp lights on the floor is seen farther */
  if (mayWet && !wire){ underRoom(W, H); underLight(P, CALL.water); underGlow(rays, P, CALL.water); }
  if (spray && !wire){ fogRoom(); whole('spray', T.fogT, progFog, CALL.air); }
  gpuPass('water, place', { targets: [{ to: T.placeT, clear: none }], depth: { to: T.depthT, clear: true }, draws: [...(sees ? [{ prog: progPlace, from: { buffer: splitCall } }] : []), ...(things ? thingDraws(0, false, 'place') : []), ...(bottom && mayWet ? floorDraws(env, 0, progFloorPlace) : [])] });
  const last = SPRAY => gpuPass('edges', { targets: [{ to: gpuOutside(target), clear: [0, 0, 0, 1] }], draws: [{ prog: progEdges[SPRAY], bind: { fogT: T.fogT || blank } }] });
  /* where the water around a body is counted, over the finished picture, in the wire mode too */
  const zones = () => {
    if (!waked || !sees || !flowSet.show) return;
    const [prog] = waterZones(); if (!prog.pipeline) return;
    zoneNumbers.set(flowNow.drawnAs);
    gpuPass('zones', { targets: [T.frameT], draws: [{ prog, bind: { zone: zoneNumbers } }] });
  };
  if (wire){
    wireDraw(env, { things, floors: [...(bottom && mayWet ? [0] : []), ...(looks_ ? [1] : [])], water: waterWire()[0] });
    zones(); last(0); gpuEnd();
    return;
  }
  gpuPass('water, slow', { targets: [0, 1, 2, 3].map(k => ({ to: gpuView(T.slowT, 0, k), clear: k < 3 ? none : [-100, 0, 0, 0] })), draws: [{ prog: progSlow, from: CALL.surface }] });
  if (P.foam > 0 && foamLive && mayDry){
    gpuPass('water, foam', { targets: [T.foamDrawnT], viewport: [0, 0, W, H], draws: [progFoamDraw, ...(waked ? [waked.foam] : [])].map(prog => ({ prog, from: CALL.top })) });
    if (hsWind > 0) gpuPass('water, bubbles', { targets: [T.foamDrawnT], viewport: [0, H, T.foamDrawnT.w, T.foamDrawnT.h - H], draws: [{ prog: progBubbles, from: CALL.top }] });
  }
  const water = env.bio > 0 ? progWaterGlow : progWater, kinds = mayDry && (looks_ || things || lit || waked) ? ['plain', ...(P.foam > 0 && foamLive ? ['foam'] : []), 'floor', ...(things ? ['things'] : []), ...(lit ? ['lit'] : [])] : null;
  if (kinds){
    room.kinds = room.kinds || gpuTexture('water, kinds', 'depth16unorm', { size: [W, H], use: 'target' });
    gpuPass('water, kinds', { depth: { to: room.kinds, clear: true }, draws: [{ prog: progKinds, from: CALL.top }] });
    gpuPass('water', { targets: [{ to: T.frameT, clear: [0, 0, 0, 1] }], depth: room.kinds, draws: [water, ...(waked ? [waked.kinds] : [])].flatMap(w => kinds.map(n => ({ prog: w[n], from: CALL.top }))) });
  }
  gpuPass('frame', { targets: [kinds ? T.frameT : { to: T.frameT, clear: [0, 0, 0, 1] }], depth: T.depthT, draws: [...(mayDry && !kinds ? [{ prog: water.alone, from: CALL.top }] : []), ...(mayWet ? [...[progBelow, ...(waked ? [waked.below] : [])].map(w => ({ prog: w[lit ? 'lit' : things ? 'things' : 'plain'], from: CALL.below })), ...(bottom ? floorDraws(env, 0, progFloor[light]) : [])] : []), ...(things ? thingDraws(0, lit) : []), { prog: progSky }] });
  if (mayWet) underSoft(CALL.water);
  if (spray && mayWet) gpuPass('spray, laid', { targets: [T.frameT], draws: [{ prog: progFogComp, from: CALL.air }] });
  if (mayWet && (P.snow > 0 || env.bio > 0)) gpuPass('particles', { targets: [T.frameT], depth: T.depthT, draws: [{ prog: progSnow[light], from: CALL.specks }] });
  if (mayWet) underGlowLaid(rays, CALL.water, things ? thingDraws(0, false, 'mask') : []);
  zones();
  last(spray && !mayWet ? 1 : 0);
  gpuEnd();
}
