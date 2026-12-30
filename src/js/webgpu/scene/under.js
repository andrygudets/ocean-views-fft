/* What only an eye in the water sees: the shafts of light, the particles, the soft outlines of what is far. Whether it is there the card knows (cam, wgsl/scene/camera.wgsl): it writes 0 into the calls of these passes while the eye is in the air.
   Here they are left out only when it is so high that no wave reaches it */
const SUN_N = 256, SUN_R = 40, SHAFT_PART = 3;   /* the map of the light under the waves: its side, texels, half of its side, m; the shafts are counted on so many times fewer pixels each way */
const sunTex = gpuTexture('light under the waves', 'rgba8unorm', { size: SUN_N, mips: true, use: 'sample target store' });
gpuThings.sunT = sunTex;
const WET = NUMBERS + NOISE + SCENE + TONE + LIGHTING, progSunMap = gpuRender('light under the waves', WET + FULL_VS + SUNMAP_FS, { targets: ['rgba8unorm'] }), shaftFormat = STORES.FOAM_STORE;
const SHAFTS = WET + PLANKTON + UNDERWATER + WATERLINE + BEND + LAMPS_NOW + LAMPS_COMMON + FULL_VS + UNDERSHAFT_FS, progShaft = gpuRender('shafts', SHAFTS, { targets: [shaftFormat] });
/* The glow of the water around the lamps, and the map of the waves for it, around the eye */
const progGlow = gpuRender('glow of the lamps', SHAFTS, { targets: ['rgba16float'], fs: 'fsGlow' }), progGlowMap = gpuRender('light under the waves, lamps', (WET + FULL_VS + SUNMAP_FS).replaceAll('cam.sunWin', 'cam.lampWin'), { targets: ['rgba8unorm'] });
const progGlowLaid = gpuRender('glow of the lamps, laid', WET + UNDERWATER + WATERLINE + BEND + LAMPS_NOW + LAMPS_COMMON + FULL_VS + SHAFTCOMP_FS, { targets: [{ format: FRAME_FORMAT, blend: 'premul' }] });
const progSnow = gpuRenderBoth('particles', WET + UNDERWATER + WATERLINE + BEND + LAMPS_NOW + LAMPS_COMMON + SNOW_VS + SNOW_FS, { targets: [{ format: FRAME_FORMAT, blend: 'premul' }], depth: { write: false } });
const SOFTEN = WET + UNDERWATER + WATERLINE + SOFT_COMMON + FULL_VS;
const progSoft = { share: gpuRender('soft: share', SOFTEN + SOFTSHARE_FS, { targets: ['r8unorm'] }), small: gpuRender('soft: small', SOFTEN + SOFTSMALL_FS, { targets: ['rgba16float'] }), wide: gpuRender('soft: wide', SOFTEN + SOFTWIDE_FS, { targets: ['rgba16float'] }),
  lay: gpuRender('soft: lay', NUMBERS + NOISE + TONE + FULL_VS + SOFTLAY_FS, { targets: [{ format: FRAME_FORMAT, blend: 'premul' }] }) };
/* Range of sight in the water, m: a thousandth of the light is left there, in the colour that is seen farthest and in the clearest gaps between the clouds of plankton (js/scene/underwater.js) */
function underRange(env){
  const thin = env.plkQ[0] > 0 ? 0.1 : 1, c = env.waterA.map((a, i) => a + thin * env.plkA[i] + WATER_BW[i] + (env.waterBp[i] + thin * env.plkBp[i]) * (1 - 0.924));
  return Math.min(6.9 / Math.min(...c), 400);
}
const troughs = () => 0.75 * hs + 0.3;   /* how far under the mean level the surface goes, m */
const BIO_BOX = 26;
function underNumbers(env, P, W, H, th){
  const snowN = Math.min(Math.round(60000 * P.snow * (1 + 0.1 * P.plk)), 100000), bio = env.bio > 0 ? Math.min(Math.ceil(env.bioN * Math.pow(BIO_BOX, 3) * 2e-4 * (0.04 + 0.96 * smooth(3, 14, P.U)) * 7), 40000) : 0;
  return { range: underRange(env), rays: P.rays, shaftK: [1 / W, 1 / H], shaftN: shaftSize(W, H), sunR: SUN_R, orbK: [0, 1].map(i => cascades[i].orbit.k), orbW: [0, 1].map(i => cascades[i].orbit.w), orbH: 2 * P.depth, plkSlow: [plk.slow[0] - world.ox, plk.slow[1] - world.oz],
    snowN, specks: snowN + bio, bioH: 0.5 + 0.5 * hsWind, flash: env.bioK, flashC: env.bioP, texels: H / (8 * th), softTop: -troughs() };
}
const shaftSize = (W, H) => [W, H].map(n => Math.max(1, Math.round(n / SHAFT_PART)));
/* The textures of these passes are made when the eye first comes to the water and go with the window */
const WET_THINGS = ['shaftT', 'shareT', 'smallT', 'wideT'];
let wetRoom = '';
function underRoom(W, H){
  const key = W + 'x' + H, T = gpuThings;
  if (wetRoom === key) return;
  underDrop();
  wetRoom = key;
  const size = [Math.ceil(W / 4), Math.ceil(H / 4)];
  T.shaftT = gpuTexture('shafts', shaftFormat, { size: shaftSize(W, H) }); T.shareT = gpuTexture('soft: share', 'r8unorm', { size: [W, H] });
  T.smallT = gpuTexture('soft: small', 'rgba16float', { size, mips: true, use: 'sample target store' }); T.wideT = gpuTexture('soft: wide', 'rgba16float', { size });
}
function underDrop(){ if (wetRoom) for (const n of WET_THINGS){ gpuDrop(gpuThings[n]); gpuThings[n] = blank; } wetRoom = ''; }
/* wet — where in drawArgs the call for a frame from the water stands. Before the picture: the light; after it: what blurs it; at last the particles */
function underLight(P, wet){
  if (P.rays > 0){ gpuPass('light under the waves', { targets: [{ to: gpuView(sunTex, 0, 0), clear: [0, 0, 0, 0] }], draws: [{ prog: progSunMap, from: wet }] }); gpuMips(sunTex); }
  gpuPass('shafts', { targets: [{ to: gpuThings.shaftT, clear: [1, 1, 0, 0] }], draws: [{ prog: progShaft, from: wet }] });
}
function underSoft(wet){
  const T = gpuThings, none = [0, 0, 0, 0];
  gpuPass('soft: share', { targets: [{ to: T.shareT, clear: none }], draws: [{ prog: progSoft.share, from: wet }] });
  gpuPass('soft: small', { targets: [{ to: gpuView(T.smallT, 0, 0), clear: none }], draws: [{ prog: progSoft.small, from: wet }] });
  gpuMips(T.smallT);
  gpuPass('soft: wide', { targets: [{ to: T.wideT, clear: none }], draws: [{ prog: progSoft.wide, from: wet }] });
  gpuPass('soft: lay', { targets: [T.frameT], draws: [{ prog: progSoft.lay, from: wet }] });
}
/* The glow of the lamps rays: counted before the picture, laid on it after the particles. Its textures are there while some lamp has it */
let glowTex = null, glowMap = null, solidTex = null;
function underGlow(rays, P, wet){
  if (!rays.length) return;
  const [w, h] = [gpuThings.shaftT.w, gpuThings.shaftT.h], waves = P.rays > 0 && rays.some(q => !q.wet);
  if (glowTex && (glowTex.w !== w || glowTex.h !== h)){ gpuDrop(glowTex); glowTex = null; }
  glowTex = glowTex || gpuTexture('glow of the lamps', 'rgba16float', { size: [w, h] });
  if (waves){
    glowMap = glowMap || gpuTexture('light under the waves, lamps', 'rgba8unorm', { size: SUN_N, mips: true, use: 'sample target store' });
    gpuPass('light under the waves, lamps', { targets: [{ to: gpuView(glowMap, 0, 0), clear: [0, 0, 0, 0] }], draws: [{ prog: progGlowMap, from: wet }] });
    gpuMips(glowMap);
  }
  gpuPass('glow of the lamps', { targets: [{ to: glowTex, clear: [0, 0, 0, 0] }], draws: [{ prog: progGlow, from: wet, bind: { lampT: glowMap || sunTex } }] });
}
/* solids — the calls that mark the things in the frame: before them a part of the glow is hidden */
function underGlowLaid(rays, wet, solids){
  if (!rays.length) return;
  const { w, h } = gpuThings.frameT;
  if (solidTex && (solidTex.w !== w || solidTex.h !== h)){ gpuDrop(solidTex); solidTex = null; }
  solidTex = solidTex || gpuTexture('things in the frame', 'r8unorm', { size: [w, h] });
  gpuPass('things in the frame', { targets: [{ to: solidTex, clear: [0, 0, 0, 0] }], depth: gpuThings.depthT, draws: solids });
  gpuPass('glow of the lamps, laid', { targets: [gpuThings.frameT], draws: [{ prog: progGlowLaid, from: wet, bind: { glowT: glowTex, solidT: solidTex } }] });
}
