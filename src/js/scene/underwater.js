/* What only a camera under water sees: focusing of the light by the waves (scene/sunmap.frag), shafts of light and plankton along the rays
   (scene/undershaft.frag, a third of the width and height of the frame), particles in the water (scene/snow.vert). None of it runs while the camera is in the air. */
const SUNMAP_N = 256, SUNMAP_R = 40;   /* texels; half of the window, m: a texel is 0.31 m, as in the finest cascade */
const progSunMap = program('sunmap', FS_VS, SUNMAP_FS);
const progShaft = program('undershaft', SKY_VS, UNDERSHAFT_FS);
const progSnow = program('snow', SNOW_VS, SNOW_FS);
/* The same with the light of the lamps of a host (waterLit, js/scene/programs.js): it is counted at the vertices */
const SNOW_LAMPS = '#define SNOW_LAMPS 0', SNOW_LAMPS_ON = SNOW_LAMPS.replace('0', '1');
if (!SNOW_VS.includes(SNOW_LAMPS) || !SNOW_FS.includes(SNOW_LAMPS)) fail('snow.vert, snow.frag: SNOW_LAMPS');
if (waterLit) waterLit.set(progSnow, program('snow, lamps', SNOW_VS.replace(SNOW_LAMPS, SNOW_LAMPS_ON + '\n' + BEND + LAMPS_COMMON), SNOW_FS.replace(SNOW_LAMPS, SNOW_LAMPS_ON)));
const sunMapTex = gpuTexTile('rgba8', SUNMAP_N), sunMapFB = gpuTarget([sunMapTex], SUNMAP_N, SUNMAP_N);
const snowPoints = gpuPoints();
const SNOW_BOX_JS = 6, BIO_BOX_JS = 26;   /* same as SNOW_BOX and BIO_BOX in snow.vert */

/* A third of the width and height of the frame, two numbers per pixel: RG16F, 2.1 MB at 2880×1620; recreated on resize */
const SHAFT_PART = 3;
let shaftFB = null;
/* For the glow of the water around the lamps of a host (F.rays, js/scene/lamps.js), made when a lamp first needs them: a target of the texture of shaftFB with a second one, the light of the glow (progShaftLit,
   js/scene/programs.js), RGBA16F, 4.1 MB at 2880×1620, and for a lamp over the water a map of what the waves gather of its light, as sunMapTex. raysFree — no lamp needs them */
let lampMapFB = null, raysFB = null;
function raysFree(){
  if (raysFB){ gpuFree({ fb: raysFB.fb, tex: raysFB.tex.slice(1) }); raysFB = null; }   /* the first texture is that of shaftFB */
  if (lampMapFB){ gpuFree(lampMapFB); lampMapFB = null; }
}
const raysTarget = shaft => gpuTarget([shaft.tex[0], gpuTex(mipRGBAKey, { size: [shaft.w, shaft.h], clamp: true })], shaft.w, shaft.h);
const shaftFmt = pickFmt(['rg16f', 'rgba16f', 'rgba32f'], true, true);
function shaftTarget(W, H){
  const w = Math.max(1, Math.round(W / SHAFT_PART)), h = Math.max(1, Math.round(H / SHAFT_PART));
  if (shaftFB && w === shaftFB.w && h === shaftFB.h) return;
  if (shaftFB) gpuFree(shaftFB);
  if (raysFB){ gpuFree(raysFB); raysFB = null; }
  shaftFB = gpuTarget([gpuTex(shaftFmt, { size: [w, h], clamp: true })], w, h);
}

/* Range of sight under water, m: farther than this a thousandth of the light of any object is left in the clearest channel. Nothing is drawn there.
   Between the clouds of plankton the water is far clearer than on the mean: counted by the mean, the edge of what is drawn was seen as a line */
function underRange(env){
  const thin = env.plkQ[0] > 0 ? 0.1 : 1, c = env.waterA.map((a, i) => a + thin * env.plkA[i] + WATER_BW[i] + (env.waterBp[i] + thin * env.plkBp[i]) * (1 - 0.924));
  return Math.min(6.9 / Math.min(...c), 400);
}

/* The passes before the scene. o: eye, depth, W, H, uni — scene uniforms, frame — camera frame, sky — uniforms of the fullscreen ray, rays — F.rays, warm — the first frame. */
function underLight(o, env, P){
  const mu = -env.sunTr[1], lit = o.rays.length > 0, waves = P.rays > 0 && o.rays.some(q => !q.wet);   /* waves — some lamp gives shafts: only one over the water, and with their slider above −1 */
  /* a window of the map around the point x, z, half of its side R, m: it moves by whole texels, so the pattern does not shimmer */
  const windowAt = (x, z, R) => { const cell = 2 * R / SUNMAP_N; return [Math.round(x / cell) * cell, Math.round(z / cell) * cell, R, 1 / SUNMAP_N]; };
  const map = (target, win) => {
    gpuPass({ prog: progSunMap, target, tex: { uWaves: ocean.waves, uFoamTex: ocean.foam },
      uni: Object.assign({}, o.uni, { uSunWin: win, uFoamAmt: ocean.foamAmt }) });
    gpuMips(target.tex[0]);
  };
  /* the window follows the beams that reach the camera */
  const win = windowAt(o.eye[0] - o.depth * env.sunTr[0] / mu, o.eye[2] - o.depth * env.sunTr[2] / mu, SUNMAP_R);
  if (P.rays > 0) map(sunMapFB, win);
  shaftTarget(o.W, o.H);
  const shafts = (prog, target, tex, uni) => gpuPass({ prog, target, state: { depthMask: false }, tex: { uSunT: sunMapTex, uNoiseT: noiseTex, uWaterline: wlTex, ...tex },
    uni: Object.assign({}, o.uni, o.sky, { uSunWin: win, uRays: P.rays, uRange: o.range }, uni) });
  if (!lit || o.warm) shafts(progShaft, shaftFB);
  if (lit){
    /* the beams of a lamp enter the water between it and the eye; nothing farther than the range of sight is asked */
    const w = windowAt(o.eye[0], o.eye[2], Math.min(SUNMAP_R, o.range));
    if (waves){
      if (!lampMapFB) lampMapFB = gpuTarget([gpuTexTile('rgba8', SUNMAP_N)], SUNMAP_N, SUNMAP_N);
      map(lampMapFB, w);
    }
    if (!raysFB) raysFB = raysTarget(shaftFB);
    shafts(progShaftLit, raysFB, { uLampT: waves ? lampMapFB.tex[0] : sunMapTex }, { ...lampUni({ env }, o.rays), uLampWin: w });   /* without the waves the map is not read */
  } else if (o.warm && progShaftLit){   /* its pipeline, on one pixel */
    const t = raysTarget({ tex: [gpuTex(shaftFmt, { size: [1, 1], clamp: true })], w: 1, h: 1 });
    shafts(progShaftLit, t, { uLampT: sunMapTex }, { ...lampUni({ env }, []), uLampWin: win });
    gpuFree(t);
  }
}
/* The glow of the water around the lamps over the frame: a part of it (sceneParts, js/scene/render.js). objects — of the host, as there: what stands nearer hides a part of the light. In the first frame without them — only the pipeline.
   It is asked for in every frame, in the air too: here their targets are freed when the host has no lamp at all (F.lampsHeld); one that is dark between two flashes or out of the frame keeps them */
function underRays(F, objects){
  if (!F.lampsHeld) raysFree();
  const lit = F.rays.length > 0, near = lit && objects && objects.plan.rect;
  if (!progShaftComp || !(lit || F.warm)) return null;
  return { name: 'rays', prog: progShaftComp, scissor: lit ? null : WARM, state: { blend: 'premul', depthMask: false },
    tex: { uRayT: lit ? raysFB.tex[1] : noiseTex, uObjD: near ? objects.depth : noiseTex, uWaterline: wlTex, uFloorA: F.floorTex[0], uFloorB: F.floorTex[1] },
    uni: { ...objectsUni(F), ...lampUni(F, F.rays), uObjR: near ? objects.plan.rect : [2, 2, -2, -2] } };
}

/* Points that flash around the camera. Each stands for a flash every 4–10 s, 7 on the mean, each time of another organism. An organism in the open water flashes about once in an hour and a half
   in a storm and 25 times less often in calm water, where the shear is far below the threshold (by eye); the wind makes the difference from 3 m/s on, as it does the whitecaps */
function bioPoints(env, U){
  const often = 2e-4 * (0.04 + 0.96 * smooth(3, 14, U));
  return Math.min(Math.ceil(env.bioN * Math.pow(BIO_BOX_JS, 3) * often * 7), 40000);
}
/* Particles, after the whole scene: a part of the frame (sceneParts, js/scene/render.js). sway — orbital shift of the water by the waves at the camera, m; water — its parts (sceneView) */
function underSnow(o, env, P){
  const nSnow = Math.min(Math.round(60000 * P.snow * (1 + 0.1 * P.plk)), 100000), nBio = env.bio > 0 ? bioPoints(env, P.U) : 0;
  if (nSnow + nBio === 0) return null;
  const dr = plk.slow, off = B => [dr[0] - world.ox, 0, dr[1] - world.oz].map((v, i) => { const x = (v + o.sway[i] - o.eye[i]) / B; return x - Math.floor(x); });
  /* the shift at the surface by the long and by the short waves, xyz, over 1 − exp(−2kh), and k: from them the particle takes the shift at its own depth in place of that at the camera */
  const w = o.water, orb = orbitsAt(P).map(({ k }, n) => { const g = w ? w.pull / (1 - Math.exp(-2 * k * P.depth)) : 0, s = w ? (n ? w.short : w.long) : [0, 0, 0]; return [g * s[0] / P.chop, g * s[1], g * s[2] / P.chop, k]; });
  return { name: 'snow', prog: progSnow, state: { blend: 'premul', depth: true, depthMask: false },
    tex: { uShaft: shaftFB.tex[0], uWaterline: wlTex },
    uni: Object.assign({}, o.uni, { uVP: GPU.m4(o.VP), uCam: o.eye, uOrb1: orb[0], uOrb2: orb[1], uOrbC: w ? o.sway : [0, 0, 0], uOrbH: 2 * P.depth, uSnowO: off(SNOW_BOX_JS), uBioO: off(BIO_BOX_JS), uPixAng: o.pix, uSnowN: nSnow, uBio: env.bioK, uBioC: env.bioP, uBioH: 0.5 + 0.5 * ocean.hsWind }),
    mesh: snowPoints.of(nSnow + nBio) };
}
