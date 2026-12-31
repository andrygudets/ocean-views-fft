/* The numbers of a frame for the shaders. sea — written here, once per frame; cam — counted on the card from them and from the water of this very frame (webgpu/shaders/scene/camera.wgsl). A pass takes from them what it needs, so nothing has to be
   handed to each one by itself. What the numbers mean in detail stands where they are used */
const SEA = gpuStruct('Sea', {
  /* time; the frame in pixels: 2 / its size, the angle of a pixel, rad; the origin of the local coordinates in the world, m (common/scene/world.js) */
  time: 'f32', dt: 'f32', timeQ: 'u32', pxS: 'vec2f', pixAng: 'f32', org: 'vec2f',
  /* what is asked of the camera: place of the eye without the waves, the way it looks; tangent of half the angle of view, width to height, the ends of the depth; the boat: whether the camera is on it, where it stands, height of the mast, m,
     1 — it has just been put there, its step of time; the mesh of the water: columns of the frame, rows, most columns; the far end, m */
  eye: 'vec3f', look: 'vec3f', th: 'f32', asp: 'f32', nearZ: 'f32', farZ: 'f32', onBoat: 'f32', boatAt: 'vec2f', mast: 'f32', boatNew: 'f32', dtBoat: 'f32', across: 'f32', lines: 'f32', most: 'f32', fanR: 'f32', lineN: 'vec2f',
  /* the waves: direction of the wind as an angle and as a vector, its speed, m/s, the fetch, m; depth, m; swell (swellOf, common/ocean/spectrum.js); the cascades: tile and the ends of the wave numbers; path of the current in shares of the tiles × 2^24 */
  windAng: 'f32', windD: 'vec2f', speed: 'f32', fetch: 'f32', depth: 'f32', swell: 'vec4f', tiles: 'vec4f[3]', driftQ: 'vec4u[3]', chop: 'f32', l1: 'f32', texN: 'f32',
  hs: 'f32', hsW: 'f32', brk: 'f32', lostVar: 'vec4f[4]', lostK: 'f32', farWave: 'vec2f',
  /* foam, bubbles, spray: thresholds of the Jacobian, decay, 1/s, the current, m/s; how they are drawn */
  jT: 'f32', jW: 'f32', jB: 'f32', decay: 'f32', bubK: 'f32', reserve: 'f32', crest: 'f32', drift: 'vec2f', foamN: 'f32', jacMip: 'f32', brkLow: 'f32',
  sprayOn: 'f32', sprayFade: 'f32', sprayIn: 'f32', plumeWind: 'vec2f', fogN: 'vec2f', jit: 'f32', rare: 'f32',
  foamK: 'f32', foamAmt: 'f32', tex: 'f32', ageK: 'f32', laceK: 'f32', holeOn: 'f32', patPos: 'vec2f', bub: 'vec4f',
  /* ripples (webgpu/scene/ripples.js) */
  ripT: 'vec3f', ripLo: 'vec3f', ripHi: 'vec3f', ripTurn: 'vec3f', ripStorm: 'f32', ripE: 'vec4f[3]', ripTail: 'vec2f', ripShape: 'vec4f[3]', ripW: 'vec2f', ripD: 'vec4f[3]', ripS: 'vec3f', ripC: 'vec3f',
  ripL: 'vec4f[4]', ripB: 'vec4f[3]', ripCap: 'f32', ripR: 'f32', ripAmp: 'f32', ripGrain: 'f32', ripFar: 'vec2f', shape: 'vec2f', gust: 'vec3f', aniso: 'f32',
  /* the light (common/scene/env.js, celestial.js): the sun or the moon, the sky, the clouds, the haze */
  sun: 'vec3f', sunW: 'f32', sunE: 'vec3f', sunB: 'vec3f', sunTr: 'vec3f', beam: 'f32', discC: 'vec3f', discQ: 'vec3f', glareC: 'vec3f', warmC: 'vec3f', haloC: 'vec3f', skyHor: 'vec3f', skyZen: 'vec3f', skyAnti: 'vec3f', twiC: 'vec3f', twiD: 'vec2f',
  cloudC: 'vec3f', storm: 'f32', cloudT: 'vec2f', cloudN: 'f32', skyN: 'f32', mist: 'f32', mistC: 'vec3f', haze: 'f32', softEdge: 'f32',
  moon: 'vec3f', moonAx: 'vec3f', moonC: 'vec3f', moonG: 'vec3f', moonPh: 'vec2f', moonQ: 'vec2f', starK: 'f32', eqX: 'vec3f', eqY: 'vec3f', eqZ: 'vec3f',
  /* the water: optical properties, 1/m, the light in it, its clouds of plankton and of silt, its glow at night */
  waterA: 'vec3f', waterBp: 'vec3f', waterBw: 'vec3f', edSky: 'vec3f', edUp: 'vec3f', kdT: 'vec3f', lsea: 'vec3f', scatK: 'f32', surfLoss: 'f32', massOn: 'f32', driftPos: 'vec2f',
  plkA: 'vec3f', plkBp: 'vec3f', plkBb: 'vec3f', plkCh: 'vec3f', plkQ: 'vec4f', plkRow: 'vec2f', plkG: 'vec4f[12]', plkW: 'vec4f[6]', plkH: 'f32', siltW: 'vec4f', siltK: 'vec3f', siltOn: 'f32',
  bio: 'f32', bioC: 'vec3f', bioD: 'vec3f', bioS: 'vec3f', bioT: 'vec3f',
  glow: 'vec2f', glint: 'f32', glintDi: 'vec2i', glintDf: 'vec2f', glintTi: 'i32', glintTf: 'f32', over: 'vec4f',
  /* the floor: what lies there and where (webgpu/scene/floor.js); how far it is seen in the mean water of the frame (common/scene/sight.js); the picture of it for the water, pixels; feet — two for each of the 24 places with dead coral around them (webgpu/scene/floor.js); the map of the water in the frame, texels */
  bottom: 'f32', floorDepth: 'f32', floorDrop: 'f32', floorLook: 'vec3f', floorMap: 'vec4f', floorMapH: 'vec4f', floorAt: 'vec4f[8]', floorPlaces: 'i32', floorGround: 'vec3f', floorMean: 'vec3f', ground: 'f32', rubble: 'f32', sandO: 'vec4f', feetN: 'i32', feet: 'vec4f[48]',
  seePattern: 'vec3f', seeTone: 'vec3f', seeTint: 'vec3f', seeMean: 'vec2f', tintBy: 'vec3f', tintMean: 'vec2f', picN: 'vec2f', wmN: 'vec2f', low: 'f32',
  /* in the water (webgpu/scene/under.js): how far one sees, m; the shafts and their picture; wave numbers of the long and of the short waves that carry all, 1/m; the particles; the soft outlines */
  range: 'f32', rays: 'f32', shaftOn: 'f32', shaftP: 'f32', shaftK: 'vec2f', shaftN: 'vec2f', sunR: 'f32', orbK: 'vec2f', orbW: 'vec2f', orbH: 'f32', plkSlow: 'vec2f', specks: 'u32', snowN: 'f32', bioH: 'f32', flash: 'f32', flashC: 'vec3f', texels: 'f32', softTop: 'f32',
  /* the objects */
  objOn: 'f32', seen: 'vec4f[3]', marks: 'f32',   /* marks: 1 — the cells of the water where the light of lamps may be seen are marked in this frame, + 2 — those that may mirror a thing (scene/cells.wgsl) */
  /* the light on them: of the sky from above, of the water from below; on each of the six sides; a white matte surface in the air and under the water; what the water takes at least, by colours and in the colour that goes farthest, 1/m; its brightness ahead to that down; height of the floor without its map; the sparkles */
  litSky: 'vec3f', litWater: 'vec3f', sideL: 'vec4f[6]', whiteA: 'vec3f', whiteW: 'vec3f', loss: 'vec3f', lossLeast: 'f32', ahead: 'vec3f', floorY: 'f32',
  /* the lamps (common/lamps.wgsl): how many shine now, how many flash at all, in whose light the water glows; the three lists, eight places each; lampQ — of a lamp on a body: its place in the axes of the pose and the number of that, from 1 on; 0 — it stands by itself */
  lampN: 'vec3i', lampP: 'vec4f[24]', lampC: 'vec4f[24]', lampG: 'vec4f[6]', lampQ: 'vec4f[24]',
  /* the last pass: all — 1: every edge of contrast is smoothed, 2: none (the wire mode) */
  all: 'f32', hue: 'f32',
  split: 'f32',   /* the surface of the water: how many pixels it may miss the waves by, from above (webgpu/shaders/scene/split.wgsl) */
});
const CAM = gpuStruct('Cam', {
  eye: 'vec3f', above: 'f32', fwd: 'vec3f', isUnder: 'f32', right: 'vec3f', nearSurf: 'f32', up: 'vec3f', depth: 'f32', vp: 'mat4x4f',
  eyeXZ: 'vec2f', fanF: 'vec2f', fan: 'vec4f', fanG: 'vec4f', fanS: 'vec3f', fanH: 'f32', fanW: 'f32', fanL: 'f32', grid: 'vec2f', shift: 'vec2f', nodesW: 'f32', nearZ: 'f32', farZ: 'f32', floorHere: 'f32', ground: 'f32',
  vPa: 'mat4x4f', objP: 'vec3f', bendH: 'f32', sway: 'vec3f', sunWin: 'vec4f', lampWin: 'vec4f', snowO: 'vec3f', bioO: 'vec3f', orb1: 'vec4f', orb2: 'vec4f', vPb: 'mat4x4f', eyeB: 'vec3f', swell1: 'vec4f', swell2: 'vec4f',
});
const seaNumbers = gpuParams(SEA, 'sea'), camNumbers = gpuBuffer('camera', CAM.bytes, 'storage uniform from');
/* What stands before every shader that reads them */
const NUMBERS = SEA.wgsl + CAM.wgsl + HEAD;
Object.assign(gpuThings, { sea: seaNumbers, cam: camNumbers, wrapS: gpuSampler(), clampS: gpuSampler({ wrap: false }), grazeS: gpuSampler({ grazing: 8 }) });
const FRAME_FORMAT = device.features.has('rg11b10ufloat-renderable') ? 'rg11b10ufloat' : 'rgba16float', blank = gpuTexture('blank', 'rgba8unorm', { size: 1 });   /* of the frame before its last pass: linear brightness, for the glow of a lamp is added to what stands there and must not be cut off at white; in place of a texture that is not made yet */
/* A program that draws, twice: dark — as it is, lit — with the light of the lamps (LAMPS, common/header.wgsl); the second one takes the place of the first while some lamp shines */
const gpuRenderBoth = (label, code, how) => ({ dark: gpuRender(label, code, how), lit: gpuRender(label + ', lamps', code, { ...how, constants: { ...how.constants, LAMPS: true } }) });
