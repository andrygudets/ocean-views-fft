/* A frame: the numbers of the light, of the water and of the view, and the passes from the camera to the canvas. What a number means and where it comes from is written in js/scene/render.js, the frame of the WebGL page.
   All that depends on the height of the waves under the camera is counted on the card: the camera (camera.wgsl) comes after the waves of this frame, and the nodes of the mesh, the foam and the water after it.
   What stands in the sea besides, the objects of a host and their lamps, is given to it before every frame (hostStep).
   Where the eye is, in the air, in the water or in the surface itself, is known only to the card: it writes the calls of the passes for one side and for the other (drawArgs) */
const LOST_K = 0.5, GLINT_CELL_JS = 0.005, GLINT_HZ_JS = 6, RIP_CM = 16, SKY_LEAST = 256;
const rippleRest = P => Math.max(0.003 + 0.00512 * Math.min(P.U, RIP_CM) - slopeVarFFT, ripSum(P.U, P.F) + ripFine(P.U));
/* What the card told of the camera some frames ago: only for what changes slowly. deep — how deep the eye is, m, for the eyes that get used to the light (js/scene/env.js); floorHere — how deep the ground lies about it, m, for the silt of the frame;
   ground — its height there from the mean level, m, for the lowest place of the camera; eye — in the world, fwd, up — for the names over the picture */
const told = { deep: -1, floorHere: 0, ground: -1e4, eye: [0, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0] };
const camTell = gpuTell(camNumbers, (room, { ox, oz }) => {
  const f = new Float32Array(room), at = (n, k = 3) => [...f.subarray(CAM.at[n].at, CAM.at[n].at + k)], [x, y, z] = at('eye');
  Object.assign(told, { deep: at('isUnder', 1)[0] > 0.5 ? at('depth', 1)[0] : -at('above', 1)[0], floorHere: at('floorHere', 1)[0], ground: at('ground', 1)[0], eye: [x + ox, y, z + oz], fwd: at('fwd'), up: at('up') });
});
const floorHere = ({ floor: { map }, floorDepth, floorDrop }) => map && told.floorHere > 0 ? told.floorHere : floorDepth + floorDrop;
/* The floor lies so deep that nothing of it can be noticed: then it is not drawn at all */
function floorLost(env, deep){
  const level = floorSpan(env)[1], top = level + 2;
  return -top - troughs() > deep && !(env.floor.map && siltAt(env.siltWaves, Math.max(env.floorDepth + env.floorDrop, 2 - level)) > 0);
}
const ocean = { lostVar: lostVarTab, get hs(){ return hs; }, get camSurfY(){ return told.eye[1] + told.deep; } };   /* js/scene/sight.js and lamps.js read it by this name */
const farKeep = () => smooth(2.5, 6, hs);
const farWave = P => { const w = P.swell > hsWind ? 2 * Math.PI / P.swellT : peakOmega(P.U, P.F); return [2 * Math.PI * G / (w * w), farKeep()]; };
const breakLow = () => { const a = 1 - smooth(0, 1, (1 - jFoam + 0.15) / 0.17); return Math.min(1.6 * a, 0.025); };

seaNumbers.set({ floorAt: Array(32).fill(0), shaftP: 0, objOn: 0, marks: 0, lampN: [0, 0, 0], lampP: Array(96).fill(0), lampC: Array(96).fill(0), lampG: Array(24).fill(0), lampQ: Array(96).fill(0), all: 0, lostK: LOST_K, aniso: 8, fanR: RAD_RMAX,
  seePattern: [0, 1, 1], seeTone: [0, 1, 1], seeTint: [0, 1, 1], seeMean: [1, 1], tintBy: [0, 1, 0], tintMean: [1, 1] });
Object.assign(gpuThings, { floorAT: ftNone[0], floorBT: ftNone[1], sandT: ftNone[0], shaftT: blank, picAT: blank, picBT: blank, waterlineT: blank });

const noiseTex = gpuTexture('noise', 'rgb10a2unorm', { size: 512, mips: true });
gpuThings.noiseT = noiseTex;
const progNoise = gpuRender('noise', NUMBERS + NOISE + FULL_VS + NOISETILE_FS, { targets: [noiseTex.format] });
gpuMipsDrawnFor(noiseTex.format);
const progClouds = gpuRender('clouds', NUMBERS + NOISE + FULL_VS + CLOUDS_FS, { targets: ['r8unorm'] }), SKY = NUMBERS + NOISE + SCENE + TONE + LIGHTING;
const progSkyMap = gpuRender('sky map', SKY + FULL_VS + SKYMAP_FS, { targets: ['rgba16float'] });
yield;
const progCamera = gpuCompute('camera', NUMBERS + NOISE + SCENE + SPECTRUM + CUBIC + BREAKFIELD + WATERHEIGHT + FAN + CAMERA_CS), progLine = gpuCompute('waterline', NUMBERS + CUBIC + BREAKFIELD + WATERHEIGHT + WATERLINE_CS), progNodes = gpuCompute('nodes', NUMBERS + NOISE + SCENE + CUBIC + BREAKFIELD + SKYAT + NODELOOK + PLANKTON + FAN + FANREST + NODES_CS);
const progWaterMap = gpuRender('water in the frame', SKY + PLANKTON + WATERMASS + BREAKFIELD + FAN + FANREST + FULL_VS + WATERMAP_FS, { targets: Array(4).fill('rgba16float') });
const progSeen = gpuCompute('floor, seen', NUMBERS + NOISE + SCENE + TONE + SKYAT + FAN + WATERMAP + PLUME_COMMON + SPRAY_COMMON + NOTICED + BEND + LAMPS_NOW + LAMPS_COMMON + FLOORSEEN_CS);
const progLampMark = gpuCompute('lamps, marks', NUMBERS + TONE + BEND + LAMPS_NOW + LAMPS_COMMON + WATERMAP + LAMPMARK_CS);
const progCells = gpuCompute('cells', NUMBERS + CELLS_CS), progPlace = gpuRender('water, place', NUMBERS + PLACE, { targets: ['rg16uint'], depth: { compare: 'less' } });
const WATER = SKY + PLANKTON + WATERMASS + UNDERWATER + WATERLINE + CUBIC + BREAKFIELD + SKYAT + BEND + LAMPS_NOW + LAMPS_COMMON + WATERSURFACE + WATERMESH;
yield;
const SLOW_FORMAT = 'rgba16float', progSlow = gpuRender('water, slow', WATER + FULL_VS + SLOW_FS, { targets: Array(4).fill(SLOW_FORMAT), fs: 'fsSlow' });
yield;
const progFoamDraw = gpuRender('water, foam', WATER + FULL_VS + WATERFOAM_FS, { targets: ['r32uint'] }), progBubbles = gpuRender('water, bubbles', WATER + FULL_VS + WATERBUBBLES_FS, { targets: ['r32uint'] });
yield;
/* The water, by programs that hold only what they need: a card reserves its registers for the fullest place of a shader, also for a branch that is never taken. plain — neither foam nor the floor nor a thing is seen; foam — with it; floor — with the look into the water;
   things — with the search for things by the reflected rays too; lit — with all that and the light of the lamps. From the air each draws the cells of its kind (wgsl/scene/kinds.wgsl); alone — that with foam, where there is no floor, no thing and no lamp. From below one of
   them draws all */
const WATER_KINDS = { plain: { WATER_FOAM: false }, foam: {}, floor: { WATER_SEES: true }, things: { WATER_SEES: true, WATER_OBJECTS: true }, lit: { WATER_SEES: true, WATER_OBJECTS: true, LAMPS: true } }, FARTHER = { write: false, compare: 'greater' };   /* FARTHER — only where the place pass has left something nearer than the far end */
const waterPrograms = (label, more) => ({ alone: gpuRender(label + ', alone', WATER + FARTHEST_VS + WATER_FS, { targets: [FRAME_FORMAT], depth: FARTHER, constants: more }),
  ...Object.fromEntries(Object.entries(WATER_KINDS).map(([n, own], k) => [n, gpuRender(`${label}, ${n}`, WATER + KINDS + WATER_FS, { targets: [FRAME_FORMAT], depth: { format: 'depth16unorm', write: false, compare: 'equal' }, vs: 'vsKind', constants: { ...more, ...own, WATER_KIND: k + 1 } })])) });
const progWater = waterPrograms('water', {});
yield;
const progWaterGlow = waterPrograms('water, glow', { WATER_GLOW: true });
yield;
const progBelow = Object.fromEntries(['plain', 'things', 'lit'].map(n => [n, gpuRender('water, from below, ' + n, WATER + FARTHEST_VS + WATERBELOW_FS, { targets: [FRAME_FORMAT], depth: FARTHER, constants: { ...WATER_KINDS[n], WATER_FOAM: true } })]));
const progKinds = gpuRender('water, kinds', NUMBERS + FULL_VS + KINDS, { depth: { format: 'depth16unorm', compare: 'always' }, fs: 'fsKind' });
yield;
const progSky = gpuRender('sky', SKY + UNDERWATER + WATERLINE + FARTHEST_VS + SKY_FS, { targets: [FRAME_FORMAT], depth: { write: false, compare: 'equal' } });
const progFog = gpuRender('spray', SKY + WATERLINE + PLUME_COMMON + SPRAY_COMMON + FULL_VS + SPRAYFOG_FS, { targets: ['rgba8unorm'] }), progFogComp = gpuRender('spray, laid', NUMBERS + TONE + FULL_VS + FOGCOMP_FS, { targets: [{ format: FRAME_FORMAT, blend: 'premul' }] });
const progEdges = [false, true].map(SPRAY_LAST => gpuRender('edges' + (SPRAY_LAST ? ', spray' : ''), NUMBERS + TONE + FULL_VS + AA_FS, { targets: [host.format], constants: { SPRAY_LAST } }));

const camState = gpuBuffer('state of the camera', 160, 'storage'), drawArgs = gpuBuffer('args', 100, 'storage indirect');
const CALL = Object.fromEntries(['mesh', 'air', 'water', 'specks'].map((n, i) => [n, { buffer: drawArgs, at: 16 * i }]).concat(['nodes', 'cells', 'line'].map((n, i) => [n, { buffer: drawArgs, at: 64 + 12 * i }])));   /* camera.wgsl */
gpuMipsFor(PICTURE_FORMAT);
/* What goes by the window */
const room = { grid: null, w: 0, h: 0, n: 0, pic: [1, 1], map: [1, 1], line: [1, 1], fog: [1, 1] };
const WATER_MAP = ['wmUT', 'wmDT', 'wmKT', 'wmLT'], PIC_STEP = 128;
function roomFor(W, H){
  const g = radGrid(W, H);
  if (room.grid !== g){
    if (room.grid){ for (const n of ['nodes', 'cells', 'lampMarks', 'waterlineT', ...WATER_MAP]) gpuDrop(gpuThings[n]); if (room.marks) gpuDrop(room.marks); room.marks = null; }
    room.grid = g;
    gpuThings.nodes = gpuBuffer('nodes', (g.most + 1) * (g.rows + 1) * 5 * 16, 'storage'); gpuThings.cells = gpuBuffer('cells', g.most * g.rows * 4, 'storage'); gpuThings.lampMarks = gpuBuffer('lamps, marks', (g.most + 1) * (g.rows + 1) * 4, 'storage');
    room.map = [Math.round((g.most + 1) / 2), Math.round(g.rows * 0.71)]; room.line = [Math.max(Math.round(0.4 * g.cols), 48), Math.max(Math.round(0.355 * g.rows), 48)];
    for (const n of WATER_MAP) gpuThings[n] = gpuTexture('water in the frame', 'rgba16float', { size: room.map });
    gpuThings.waterlineT = gpuTexture('waterline', 'r32float', { size: room.line, use: 'sample store' });
    const n = Math.max(32 * Math.round(SKY_LEAST / 180 * g.rows / 32), SKY_LEAST);
    if (n !== room.n){
      if (room.n){ gpuDrop(gpuThings.cloudT); gpuDrop(gpuThings.skyMapT); }
      room.n = n;
      gpuThings.cloudT = gpuTexture('clouds', 'r8unorm', { size: n }); gpuThings.skyMapT = gpuTexture('sky map', 'rgba16float', { size: n });
    }
  }
  if (room.w === W && room.h === H) return;
  if (room.w) { for (const n of ['placeT', 'depthT', 'slowT', 'foamDrawnT', 'frameT']) gpuDrop(gpuThings[n]); if (room.kinds){ gpuDrop(room.kinds); room.kinds = null; } }
  pictureDrop(); fogDrop(); underDrop();
  room.w = W; room.h = H; room.pic = pictureSize(W, H); room.fog = [Math.max(W >> 1, 1), Math.max(H >> 1, 1)];
  const bw = W + 3 >> 2, bh = H + 3 >> 2;   /* the bubbles, a point for 4 × 4 pixels, four rows of them side by side, over the foam of the frame */
  gpuThings.placeT = gpuTexture('water, place', 'rg16uint', { size: [W, H] }); gpuThings.depthT = gpuTexture('depth', 'depth32float', { size: [W, H] });
  gpuThings.slowT = gpuTexture('water, slow', SLOW_FORMAT, { size: [bw, bh], layers: 4 });
  gpuThings.foamDrawnT = gpuTexture('water, foam', 'r32uint', { size: [4 * bw, H + (bh + 3 >> 2)] }); gpuThings.frameT = gpuTexture('frame', FRAME_FORMAT, { size: [W, H] });
}

/* The picture of the floor that the water looks into (js/scene/ground.js): its sides are multiples of 128 pixels, 0.3 of the frame at a height of 1620 pixels and more, 0.5 at 800 and less; the waves tear the image more finely than a finer one would show */
let picDepth = null, pixelNow = 1e-3, sightDeepest = 0;
const pictureSize = (W, H) => { const k = 0.5 - 0.2 * Math.min(Math.max((H - 800) / 820, 0), 1); return [W, H].map(n => Math.max(Math.ceil(k * n / PIC_STEP), 1) * PIC_STEP); };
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
function pictureDrop(){ if (mirrorDepth){ gpuDrop(mirrorDepth); gpuDrop(gpuThings.picBT); mirrorDepth = null; gpuThings.picBT = blank; }  if (picDepth){ gpuDrop(picDepth); gpuDrop(gpuThings.picAT); picDepth = null; gpuThings.picAT = blank; } room.pic = pictureSize(room.w || 1, room.h || 1); }
function fogRoom(){ if (!gpuThings.fogT) gpuThings.fogT = gpuTexture('spray', 'rgba8unorm', { size: room.fog }); }
function fogDrop(){ if (gpuThings.fogT){ gpuDrop(gpuThings.fogT); gpuThings.fogT = null; } }

function lightNumbers(env, P, time){
  const k = env.sky, ct = time * (0.01 + 0.02 * env.storm);
  return { sun: env.sun, sunW: k.lightW, sunE: k.sunE, sunB: k.sunB, sunTr: env.sunTr, beam: env.beam, discC: k.disc, discQ: k.discQ, glareC: k.glare, warmC: k.warmC, haloC: k.halo, skyHor: k.hor, skyZen: k.zen, skyAnti: k.hor, twiC: k.twiC, twiD: k.twiD,
    cloudC: k.cloudC, storm: env.storm, cloudT: [ct, ct], cloudN: room.n, skyN: room.n, mist: env.mist, mistC: k.mistC, haze: env.haze, softEdge: 1 / (0.006 - 0.0045 * farKeep()),
    moon: k.moon, moonAx: k.moonAx, moonC: k.moonC, moonG: k.moonG, moonPh: k.moonPh, moonQ: k.moonQ, starK: k.stars, eqX: k.eq[0], eqY: k.eq[1], eqZ: k.eq[2] };
}
function waterNumbers(env, P, time){
  const bu = P.foamBreakup, ripR = rippleRest(P), glD = world.drift.map(x => x / GLINT_CELL_JS), glDi = glD.map(Math.floor), glT = time * GLINT_HZ_JS, glTi = Math.floor(glT), pairs = [...plk.W];
  return { waterA: env.waterA, waterBp: env.waterBp, waterBw: env.waterBw, edSky: env.edSky, edUp: env.edUp, kdT: env.kdT, lsea: env.lsea, scatK: env.scatK, surfLoss: env.surfLoss, massOn: Math.max(...env.waterBp) > 0 || (env.floor.map && siltAt(env.siltWaves, env.floorDepth + env.floorDrop) > 0) ? 1 : 0, driftPos: world.drift,
    plkA: env.plkA, plkBp: env.plkBp, plkBb: env.plkBb, plkCh: env.plkCh, plkQ: env.plkQ, plkRow: world.plkRow, plkG: plk.G, plkW: [0, 1, 2, 3, 4, 5].flatMap(i => [pairs[2 * i], pairs[2 * i + 1], 0, 0]), plkH: plk.H, siltW: env.siltWaves.waves, siltK: [env.siltWaves.speed, env.siltWaves.amount, env.silt],
    bio: env.bio, bioC: env.bioC, bioD: env.bioD, bioS: [env.bioS, 2.5 * env.bioK, env.bioBig],
    bioT: [Math.min(Math.max(2 / P.foamDecay, 1), 8), Math.min(Math.max((1.5 + 2.5 * (1 - Math.exp(-hsWind / 18))) / (1.5 * P.foamDecay), 1), 6), 1 / Math.max(1, P.brk * Math.pow(2, 2 - 2 * bu))],
    foamK: P.foam > 0 && foamLive ? 1 : 0, foamAmt, tex: P.ftex, ageK: Math.pow(2, 2 * bu - 1), laceK: Math.pow(2, 1.2 * (bu - 0.5)), holeOn: smooth(0, 0.5, bu), patPos: world.pat, brkLow: breakLow(),
    bub: [0.15 * hsWind * hsWind / (hsWind * hsWind + 30) * Math.min(foamAmt, 1.5), Math.min(0.9 + 0.15 * hsWind, 3), 1 + 0.25 * Math.min(P.U / 60, 1), 0.6 + 0.8 * bu],
    glow: [3 * P.glow, P.glowFrom], glint: P.glint, glintDi: glDi, glintDf: glD.map((x, i) => x - glDi[i]), glintTi: glTi, glintTf: glT - glTi, over: [1 / (0.5 * hs + 0.3), 1 / (0.25 * hsWind + 0.2), 1 / (0.96 * RAD_RMAX), 1 / (2 - P.glowFrom)],
    ripR, ripAmp: Math.sqrt(ripSum(P.U, P.F) / 8), ripGrain: 0.2 * (1 - smooth(11, 20, P.U)), ripFar: [ripR - ripSum(P.U, P.F) - ripFine(P.U), ripFine(P.U)], shape: [rippleRide(P.U), 0.8 / Math.max(cascades[2].sigma, 1e-4)], gust: [...world.gust, 2.8 - 1.2 * smooth(4, 14, P.U)],
    farWave: farWave(P), hue: env.hue };
}
/* How far the floor is noticed in the water of the frame (js/scene/sight.js), and what is needed to look into it: scene/floorseen.wgsl carries it to the nodes of the mesh */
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
  gpuBegin();
  if (!noiseDone){ whole('noise', gpuView(noiseTex, 0, 0), progNoise); gpuMipsDrawn(noiseTex); noiseDone = true; }
  floorTextures(env.bottom > 0, P.floor);
  if (!still || step.spectrum || simFresh) simulateRun(step);
  if (env.storm > 0) whole('clouds', T.cloudT, progClouds);
  whole('sky map', T.skyMapT, progSkyMap);
  rippleRun(rip);
  gpuRun('camera', [{ prog: progCamera, bind: { made: camNumbers, state: camState, args: drawArgs }, size: [1, 1, 1] }]);
  bodiesRun(P);
  camTell.ask({ ox: world.ox, oz: world.oz });
  probesAsk(P, time, ftKind);
  const looks_ = bottom && mayDry;   /* the water looks for the floor */
  if (looks_ || things || (lit && mayDry)) gpuPass('water in the frame', { targets: WATER_MAP.map(n => ({ to: T[n], clear: none })), draws: [{ prog: progWaterMap }] });
  gpuRun('mesh of the water', [{ prog: progNodes, bind: { nodesOut: T.nodes }, size: CALL.nodes }, ...(looks_ ? [{ prog: progSeen, bind: { nodesOut: T.nodes }, size: CALL.nodes }] : []), ...(mayWet ? [{ prog: progLine, bind: { lineOut: T.waterlineT }, size: CALL.line }] : [])]);
  if (things) thingFind(dt, 2.4 * th / room.pic[1]);
  if (looks_ || things){   /* the things first: what they hide of the floor costs nothing */
    pictureRoom();
    if (looks_) floorFind(env, 1, FL_RANGE);
    gpuPass('floor for the water', { targets: [{ to: gpuView(T.picAT, 0, 0), clear: none }], depth: { to: picDepth, clear: true }, draws: [...(things ? thingDraws(1, lit) : []), ...(looks_ ? floorDraws(env, 1, progGround[light]) : [])] });
    gpuMips(T.picAT);
  }
  if (things){
    mirrorRoom();
    gpuPass('reflections', { targets: [{ to: gpuView(T.picBT, 0, 0), clear: none }], depth: { to: mirrorDepth, clear: true }, draws: thingDraws(2, lit) });
    gpuMips(T.picBT);
    thingMark(room.marks);
  }
  gpuRun('cells of the water', [...(lit && mayDry ? [{ prog: progLampMark, bind: { lampMarksOut: T.lampMarks }, size: CALL.nodes }] : []), { prog: progCells, bind: { cellsOut: T.cells }, size: CALL.cells }]);   /* after the things: they are marked in it */
  if (bottom && mayWet) floorFind(env, 0, underRange(env));
  if (mayWet){ underRoom(W, H); underLight(P, CALL.water); underGlow(rays, P, CALL.water); }
  if (spray){ fogRoom(); whole('spray', T.fogT, progFog, CALL.air); }
  gpuPass('water, place', { targets: [{ to: T.placeT, clear: none }], depth: { to: T.depthT, clear: true }, draws: [{ prog: progPlace, from: CALL.mesh }, ...(things ? thingDraws(0, false, 'place') : []), ...(bottom && mayWet ? floorDraws(env, 0, progFloorPlace) : [])] });
  gpuPass('water, slow', { targets: [0, 1, 2, 3].map(k => ({ to: gpuView(T.slowT, 0, k), clear: k < 3 ? none : [-100, 0, 0, 0] })), draws: [{ prog: progSlow }] });
  if (P.foam > 0 && foamLive && mayDry){
    gpuPass('water, foam', { targets: [T.foamDrawnT], viewport: [0, 0, W, H], draws: [{ prog: progFoamDraw, from: CALL.air }] });
    if (hsWind > 0) gpuPass('water, bubbles', { targets: [T.foamDrawnT], viewport: [0, H, T.foamDrawnT.w, T.foamDrawnT.h - H], draws: [{ prog: progBubbles, from: CALL.air }] });
  }
  const water = env.bio > 0 ? progWaterGlow : progWater, kinds = mayDry && (looks_ || things || lit) ? ['plain', ...(P.foam > 0 && foamLive ? ['foam'] : []), 'floor', ...(things ? ['things'] : []), ...(lit ? ['lit'] : [])] : null;
  if (kinds){
    room.kinds = room.kinds || gpuTexture('water, kinds', 'depth16unorm', { size: [W, H], use: 'target' });
    gpuPass('water, kinds', { depth: { to: room.kinds, clear: true }, draws: [{ prog: progKinds, from: CALL.air }] });
    gpuPass('water', { targets: [{ to: T.frameT, clear: [0, 0, 0, 1] }], depth: room.kinds, draws: kinds.map(n => ({ prog: water[n], from: CALL.air })) });
  }
  gpuPass('frame', { targets: [kinds ? T.frameT : { to: T.frameT, clear: [0, 0, 0, 1] }], depth: T.depthT, draws: [...(mayDry && !kinds ? [{ prog: water.alone, from: CALL.air }] : []), ...(mayWet ? [{ prog: progBelow[lit ? 'lit' : things ? 'things' : 'plain'], from: CALL.water }, ...(bottom ? floorDraws(env, 0, progFloor[light]) : [])] : []), ...(things ? thingDraws(0, lit) : []), { prog: progSky }] });
  if (mayWet) underSoft(CALL.water);
  if (spray && mayWet) gpuPass('spray, laid', { targets: [T.frameT], draws: [{ prog: progFogComp, from: CALL.air }] });
  if (mayWet && (P.snow > 0 || env.bio > 0)) gpuPass('particles', { targets: [T.frameT], depth: T.depthT, draws: [{ prog: progSnow[light], from: CALL.specks }] });
  if (mayWet) underGlowLaid(rays, CALL.water, things ? thingDraws(0, false, 'mask') : []);
  gpuPass('edges', { targets: [{ to: gpuOutside(target), clear: [0, 0, 0, 1] }], draws: [{ prog: progEdges[spray && !mayWet ? 1 : 0], bind: { fogT: T.fogT || blank } }] });
  gpuEnd();
}
