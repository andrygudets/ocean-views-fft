/* A frame: the numbers of the light, of the water and of the view, and the passes from the camera to the canvas. What a number means and where it comes from is written in js/scene/render.js, the frame of the WebGL page.
   All that depends on the height of the waves under the camera is counted on the card: the camera (camera.wgsl) comes after the waves of this frame, and the nodes of the mesh, the foam and the water after it.
   The floor, the view from the water, the flying spray, lamps and objects are not in it yet: their numbers stand at "none" */
const LOST_K = 0.5, GLINT_CELL_JS = 0.005, GLINT_HZ_JS = 6, RIP_CM = 16, SKY_LEAST = 256;
const rippleRest = P => Math.max(0.003 + 0.00512 * Math.min(P.U, RIP_CM) - slopeVarFFT, ripSum(P.U, P.F) + ripFine(P.U));
const floorHere = ({ floorDepth, floorDrop }) => floorDepth + floorDrop;   /* asked by js/scene/env.js: how deep the ground lies about the camera, m */
const farKeep = () => smooth(2.5, 6, hs);
const farWave = P => { const w = P.swell > hsWind ? 2 * Math.PI / P.swellT : peakOmega(P.U, P.F); return [2 * Math.PI * G / (w * w), farKeep()]; };
const breakLow = () => { const a = 1 - smooth(0, 1, (1 - jFoam + 0.15) / 0.17); return Math.min(1.6 * a, 0.025); };

const NOTHING = [...Array(12)].map((_, i) => i < 4 ? [1e4, 0, 1, 0][i] : 0);
seaNumbers.set({ bottom: 0, floorLook: [0, 0, 0, 0], floorMap: [0, 0, 0, 0], floorMapH: [0, 0, 0, 0], floorAt: Array(32).fill(0), floorPlaces: 0, ground: 0, shaftOn: 0, shaftP: 0, objOn: 0, objP: [1, 1, 1], seen: NOTHING, bendH: 1,
  vPa: Array(16).fill(0), vPb: Array(16).fill(0), eyeB: [0, 0, 0], marks: 0, all: 0, lostK: LOST_K, aniso: 8, fanR: RAD_RMAX });
/* In place of the textures that are not made yet */
const blank = gpuTexture('blank', 'rgba8unorm', { size: 1 });
Object.assign(gpuThings, { floorAT: gpuTexture('blank, layers', 'rgba8unorm', { size: 1, layers: 2 }), floorBT: blank, shaftT: blank, picAT: blank, picBT: blank, waterlineT: blank });

const noiseTex = gpuTexture('noise', 'rgb10a2unorm', { size: 512, mips: true });
gpuThings.noiseT = noiseTex;
const progNoise = gpuRender('noise', NUMBERS + NOISE + FULL_VS + NOISETILE_FS, { targets: [noiseTex.format] }), progHalf = gpuRender('mips, drawn', FULL_VS + MIPS_FS, { targets: [noiseTex.format] });
const progClouds = gpuRender('clouds', NUMBERS + NOISE + FULL_VS + CLOUDS_FS, { targets: ['r8unorm'] }), SKY = NUMBERS + NOISE + SCENE + TONE + LIGHTING;
const progSkyMap = gpuRender('sky map', SKY + FULL_VS + SKYMAP_FS, { targets: ['rgba16float'] });
yield;
const progCamera = gpuCompute('camera', NUMBERS + SPECTRUM + CUBIC + BREAKFIELD + WATERHEIGHT + FAN + CAMERA_CS), progNodes = gpuCompute('nodes', NUMBERS + NOISE + SCENE + CUBIC + BREAKFIELD + SKYAT + NODELOOK + PLANKTON + FAN + FANREST + NODES_CS);
const progCells = gpuCompute('cells', NUMBERS + CELLS_CS), progPlace = gpuRender('water, place', NUMBERS + PLACE, { targets: ['rg16uint'], depth: { compare: 'less' } });
const WATER = SKY + PLANKTON + WATERMASS + UNDERWATER + WATERLINE + CUBIC + BREAKFIELD + SKYAT + BEND + WATERSURFACE + WATERMESH, FRAME_FORMAT = 'rgba8unorm';
yield;
const progFoamDraw = gpuRender('water, foam', WATER + FULL_VS + WATERFOAM_FS, { targets: ['r32uint'] }), progBubbles = gpuRender('water, bubbles', WATER + FULL_VS + WATERBUBBLES_FS, { targets: ['r32uint'] });
yield;
const progWater = gpuRender('water', WATER + FARTHEST_VS + WATER_FS, { targets: [FRAME_FORMAT], depth: { write: false, compare: 'greater' } });   /* only where the place pass has left something nearer than the far end */
const progSky = gpuRender('sky', SKY + UNDERWATER + WATERLINE + FARTHEST_VS + SKY_FS, { targets: [FRAME_FORMAT], depth: { write: false, compare: 'equal' } });
const progEdges = gpuRender('edges', NUMBERS + TONE + FULL_VS + AA_FS, { targets: [host.format] });

const boatState = gpuBuffer('boat', 64, 'storage'), drawArgs = gpuBuffer('args', 40, 'storage indirect');
/* What goes by the window */
const room = { grid: null, w: 0, h: 0, n: 0 };
function roomFor(W, H){
  const g = radGrid(W, H);
  if (room.grid !== g){
    if (room.grid){ gpuDrop(gpuThings.nodes); gpuDrop(gpuThings.cells); }
    room.grid = g;
    gpuThings.nodes = gpuBuffer('nodes', (g.most + 1) * (g.rows + 1) * 5 * 16, 'storage'); gpuThings.cells = gpuBuffer('cells', g.most * g.rows * 4, 'storage');
    const n = Math.max(32 * Math.round(SKY_LEAST / 180 * g.rows / 32), SKY_LEAST);
    if (n !== room.n){
      if (room.n){ gpuDrop(gpuThings.cloudT); gpuDrop(gpuThings.skyMapT); }
      room.n = n;
      gpuThings.cloudT = gpuTexture('clouds', 'r8unorm', { size: n }); gpuThings.skyMapT = gpuTexture('sky map', 'rgba16float', { size: n });
    }
  }
  if (room.w === W && room.h === H) return;
  if (room.w) for (const n of ['placeT', 'depthT', 'foamDrawnT', 'frameT']) gpuDrop(gpuThings[n]);
  room.w = W; room.h = H;
  const bw = W + 3 >> 2, bh = H + 3 >> 2;   /* the bubbles, a point for 4 × 4 pixels, four rows of them side by side, over the foam of the frame */
  gpuThings.placeT = gpuTexture('water, place', 'rg16uint', { size: [W, H] }); gpuThings.depthT = gpuTexture('depth', 'depth32float', { size: [W, H] });
  gpuThings.foamDrawnT = gpuTexture('water, foam', 'r32uint', { size: [4 * bw, H + (bh + 3 >> 2)] }); gpuThings.frameT = gpuTexture('frame', FRAME_FORMAT, { size: [W, H] });
}

function lightNumbers(env, P, time){
  const k = env.sky, ct = time * (0.01 + 0.02 * env.storm);
  return { sun: env.sun, sunW: k.lightW, sunE: k.sunE, sunB: k.sunB, sunTr: env.sunTr, beam: env.beam, discC: k.disc, discQ: k.discQ, glareC: k.glare, warmC: k.warmC, haloC: k.halo, skyHor: k.hor, skyZen: k.zen, skyAnti: k.hor, twiC: k.twiC, twiD: k.twiD,
    cloudC: k.cloudC, storm: env.storm, cloudT: [ct, ct], cloudN: room.n, skyN: room.n, mist: env.mist, mistC: k.mistC, haze: env.haze, softEdge: 1 / (0.006 - 0.0045 * farKeep()),
    moon: k.moon, moonAx: k.moonAx, moonC: k.moonC, moonG: k.moonG, moonPh: k.moonPh, moonQ: k.moonQ, starK: k.stars, eqX: k.eq[0], eqY: k.eq[1], eqZ: k.eq[2] };
}
function waterNumbers(env, P, time){
  const bu = P.foamBreakup, ripR = rippleRest(P), glD = world.drift.map(x => x / GLINT_CELL_JS), glDi = glD.map(Math.floor), glT = time * GLINT_HZ_JS, glTi = Math.floor(glT), pairs = [...plk.W];
  return { waterA: env.waterA, waterBp: env.waterBp, waterBw: env.waterBw, edSky: env.edSky, edUp: env.edUp, kdT: env.kdT, lsea: env.lsea, scatK: env.scatK, surfLoss: env.surfLoss, massOn: Math.max(...env.waterBp) > 0 ? 1 : 0, driftPos: world.drift,
    plkA: env.plkA, plkBp: env.plkBp, plkBb: env.plkBb, plkCh: env.plkCh, plkQ: env.plkQ, plkRow: world.plkRow, plkG: plk.G, plkW: [0, 1, 2, 3, 4, 5].flatMap(i => [pairs[2 * i], pairs[2 * i + 1], 0, 0]), plkH: plk.H, siltW: env.siltWaves.waves, siltK: [env.siltWaves.speed, env.siltWaves.amount, env.silt],
    bio: env.bio, bioC: env.bioC, bioD: env.bioD, bioS: [env.bioS, 2.5 * env.bioK, env.bioBig],
    bioT: [Math.min(Math.max(2 / P.foamDecay, 1), 8), Math.min(Math.max((1.5 + 2.5 * (1 - Math.exp(-hsWind / 18))) / (1.5 * P.foamDecay), 1), 6), 1 / Math.max(1, P.brk * Math.pow(2, 2 - 2 * bu))],
    foamK: P.foam > 0 && foamLive ? 1 : 0, foamAmt, tex: P.ftex, ageK: Math.pow(2, 2 * bu - 1), laceK: Math.pow(2, 1.2 * (bu - 0.5)), holeOn: smooth(0, 0.5, bu), patPos: world.pat, brkLow: breakLow(),
    bub: [0.15 * hsWind * hsWind / (hsWind * hsWind + 30) * Math.min(foamAmt, 1.5), Math.min(0.9 + 0.15 * hsWind, 3), 1 + 0.25 * Math.min(P.U / 60, 1), 0.6 + 0.8 * bu],
    glow: [3 * P.glow, P.glowFrom], glint: P.glint, glintDi: glDi, glintDf: glD.map((x, i) => x - glDi[i]), glintTi: glTi, glintTf: glT - glTi, over: [1 / (0.5 * hs + 0.3), 1 / (0.25 * hsWind + 0.2), 1 / (0.96 * RAD_RMAX), 1 / (2 - P.glowFrom)],
    ripR, ripAmp: Math.sqrt(ripSum(P.U, P.F) / 8), ripGrain: 0.2 * (1 - smooth(11, 20, P.U)), ripFar: [ripR - ripSum(P.U, P.F) - ripFine(P.U), ripFine(P.U)], shape: [rippleRide(P.U), 0.8 / Math.max(cascades[2].sigma, 1e-4)], gust: [...world.gust, 2.8 - 1.2 * smooth(4, 14, P.U)],
    farWave: farWave(P), floorDepth: env.floorDepth, floorDrop: env.floorDrop, floorHere: floorHere(env), floorGround: env.floor.look.ground, floorMean: env.floorMean, hue: env.hue };
}
/* view — { W, H, fov, near, far, eye: [x, y, z] in the world, without the waves, look: [x, y, z], boat: null or { at: [x, z], mast, fresh } }. dt — the step of the world, 0 — it stands; dtCam — of the camera */
let noiseDone = false;
function frameDraw(target, view, P, time, dt, dtCam, still){
  const { W, H, boat } = view, th = Math.tan(0.5 * view.fov), { eye } = view, step = simulateNumbers(time, dt, P);
  worldShift(P.wind, [driftPosX, driftPosZ], [ownPosX, ownPosZ], gustPos);
  planktonStep(time, [driftPosX - ownPosX, driftPosZ - ownPosZ], [ownPosX, ownPosZ], P.U, 0);
  const env = sceneEnv(P, time, -1, dtCam);
  roomFor(W, H);
  foamLive = foamLive || step.foams;
  const near = 2 * th / H * ((boat ? boat.mast : eye[1]) - 2 * hs) < 0.006, rip = rippleNumbers(P.wind, world.drift, P.U, time, P.F, near), { grid } = room;
  seaNumbers.set({ time, pxS: [2 / W, 2 / H], pixAng: 2 * th / H, org: [world.ox, world.oz], shaftK: [1 / W, 1 / H], ...step.numbers, ...rip.numbers, ...lightNumbers(env, P, time), ...waterNumbers(env, P, time),
    eye: [eye[0] - world.ox, eye[1], eye[2] - world.oz], look: view.look, th, asp: W / H, nearZ: view.near, farZ: view.far, onBoat: boat ? 1 : 0, boatAt: boat ? [boat.at[0] - world.ox, boat.at[1] - world.oz] : [0, 0], mast: boat ? boat.mast : 0,
    boatNew: !boat || boat.fresh ? 1 : 0, dtBoat: dtCam, across: grid.cols, lines: grid.rows, most: grid.most });
  const T = gpuThings, night = env.bio > 0;
  gpuBegin();
  if (!noiseDone){
    gpuPass('noise', { targets: [{ to: gpuView(noiseTex, 0, 0), clear: [0, 0, 0, 0] }], draws: [{ prog: progNoise }] });
    for (let l = 1; l < noiseTex.levels; l++) gpuPass('noise, level', { targets: [{ to: gpuView(noiseTex, l, 0), clear: [0, 0, 0, 0] }], draws: [{ prog: progHalf, bind: { above: gpuView(noiseTex, l - 1, 0) } }] });
    noiseDone = true;
  }
  if (!still || step.spectrum || simFresh) simulateRun(step);
  if (env.storm > 0) gpuPass('clouds', { targets: [T.cloudT], draws: [{ prog: progClouds }] });
  gpuPass('sky map', { targets: [T.skyMapT], draws: [{ prog: progSkyMap }] });
  rippleRun(rip);
  gpuRun('mesh of the water', [{ prog: progCamera, bind: { made: camNumbers, boat: boatState, args: drawArgs }, size: [1, 1, 1] },
    { prog: progNodes, bind: { nodesOut: T.nodes }, size: { buffer: drawArgs, at: 16 } }, { prog: progCells, bind: { cellsOut: T.cells }, size: { buffer: drawArgs, at: 28 } }]);
  gpuPass('water, place', { targets: [{ to: T.placeT, clear: [0, 0, 0, 0] }], depth: { to: T.depthT, clear: true }, draws: [{ prog: progPlace, from: { buffer: drawArgs } }] });
  if (P.foam > 0 && foamLive){
    const { h } = T.foamDrawnT, draws = [{ prog: progFoamDraw }];
    gpuPass('water, foam', { targets: [T.foamDrawnT], viewport: [0, 0, W, H], draws });
    if (hsWind > 0) gpuPass('water, bubbles', { targets: [T.foamDrawnT], viewport: [0, H, T.foamDrawnT.w, h - H], draws: [{ prog: progBubbles }] });
  }
  gpuPass('frame', { targets: [{ to: T.frameT, clear: [0, 0, 0, 1] }], depth: T.depthT, draws: [{ prog: progWater }, { prog: progSky }] });
  gpuPass('edges', { targets: [{ to: gpuOutside(target), clear: [0, 0, 0, 1] }], draws: [{ prog: progEdges }] });
  gpuEnd();
}
