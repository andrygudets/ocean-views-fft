/* What only a camera under water sees: focusing of the light by the waves (scene/sunmap.frag), shafts of light and plankton along the rays
   (scene/undershaft.frag, half the frame), particles in the water (scene/snow.vert). None of it runs while the camera is in the air. */
const SUNMAP_N = 256, SUNMAP_R = 40;   /* texels; half of the window, m: a texel is 0.31 m, as in the finest cascade */
const progSunMap = program('sunmap', FS_VS, SUNMAP_FS);
const progShaft = program('undershaft', SKY_VS, UNDERSHAFT_FS);
const progSnow = program('snow', SNOW_VS, SNOW_FS);
const sunMapTex = gpuTexTile('rgba8', SUNMAP_N), sunMapFB = gpuTarget([sunMapTex], SUNMAP_N, SUNMAP_N);
const snowPoints = gpuPoints();
const SNOW_BOX_JS = 6, BIO_BOX_JS = 26;   /* same as SNOW_BOX and BIO_BOX in snow.vert */

/* Half the frame, two numbers per pixel: RG16F, 4.7 MB at 2880×1620; recreated on resize */
let shaftFB = null;
const shaftFmt = pickFmt(['rg16f', 'rgba16f', 'rgba32f'], true, true);
function shaftTarget(W, H){
  const w = Math.max(1, W >> 1), h = Math.max(1, H >> 1);
  if (shaftFB && w === shaftFB.w && h === shaftFB.h) return;
  if (shaftFB) gpuFree(shaftFB);
  shaftFB = gpuTarget([gpuTex(shaftFmt, { size: [w, h], clamp: true })], w, h);
}

/* Range of sight under water, m: farther than this a thousandth of the light of any object is left in the clearest channel. Nothing is drawn there.
   Between the clouds of plankton the water is far clearer than on the mean: counted by the mean, the edge of what is drawn was seen as a line */
function underRange(env){
  const thin = env.plkQ[0] > 0 ? 0.1 : 1, c = env.waterA.map((a, i) => a + thin * env.plkA[i] + WATER_BW[i] + (env.waterBp[i] + thin * env.plkBp[i]) * (1 - 0.924));
  return Math.min(6.9 / Math.min(...c), 400);
}

/* The passes before the scene. o: eye, depth, W, H, uni — scene uniforms, frame — camera frame, sky — uniforms of the fullscreen ray. */
function underLight(o, env, P){
  const mu = -env.sunTr[1], cell = 2 * SUNMAP_R / SUNMAP_N;
  /* the window follows the beams that reach the camera, by whole texels: the pattern does not shimmer */
  const at = [0, 2].map(i => Math.round((o.eye[i] - o.depth * env.sunTr[i] / mu) / cell) * cell), win = [at[0], at[1], SUNMAP_R, 1 / SUNMAP_N];
  if (P.rays > 0){
    gpuPass({ prog: progSunMap, target: sunMapFB, tex: { uNrm2: ocean.nrm2, uNrm3: ocean.nrm3, uFoamTex: ocean.foam },
      uni: Object.assign({}, o.uni, { uSunWin: win, uFoamAmt: ocean.foamAmt }) });
    gpuMips(sunMapTex);
  }
  shaftTarget(o.W, o.H);
  gpuPass({ prog: progShaft, target: shaftFB, state: { depthMask: false }, tex: { uSunT: sunMapTex, uNoiseT: noiseTex, uWaterline: wlTex },
    uni: Object.assign({}, o.uni, o.sky, { uSunWin: win, uRays: P.rays, uRange: o.range }) });
}

/* Points that flash around the camera. Each stands for a flash every 4–10 s, 7 on the mean, each time of another organism. An organism in the open water flashes about once in an hour and a half
   in a storm and 25 times less often in calm water, where the shear is far below the threshold (by eye); the wind makes the difference from 3 m/s on, as it does the whitecaps */
function bioPoints(env, U){
  const often = 2e-4 * (0.04 + 0.96 * smooth(3, 14, U));
  return Math.min(Math.ceil(env.bioN * Math.pow(BIO_BOX_JS, 3) * often * 7), 40000);
}
/* Particles, after the whole scene: a part of the frame (sceneParts, js/scene/render.js). sway — orbital shift of the water by the waves at the camera, m */
function underSnow(o, env, P){
  const nSnow = Math.min(Math.round(60000 * P.snow * (1 + 0.1 * P.plk)), 100000), nBio = env.bio > 0 ? bioPoints(env, P.U) : 0;
  if (nSnow + nBio === 0) return null;
  const dr = plk.slow, off = B => [dr[0] - world.ox, 0, dr[1] - world.oz].map((v, i) => { const x = (v + o.sway[i] - o.eye[i]) / B; return x - Math.floor(x); });
  return { name: 'snow', prog: progSnow, state: { blend: 'premul', depth: true, depthMask: false },
    tex: { uShaft: shaftFB.tex[0], uWaterline: wlTex },
    uni: Object.assign({}, o.uni, { uVP: GPU.m4(o.VP), uCam: o.eye, uSnowO: off(SNOW_BOX_JS), uBioO: off(BIO_BOX_JS), uPixAng: o.pix, uSnowN: nSnow, uBio: env.bioK, uBioC: env.bioP, uBioH: 0.5 + 0.5 * ocean.hsWind }),
    mesh: snowPoints.of(nSnow + nBio) };
}
