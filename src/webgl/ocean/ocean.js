/* The ocean layer for the rest of the code: everything the scene and the app take from the simulation goes through this object only.
   The simulation's internal state (targets.js, simulate.js, spectrum.js, boat.js) is not read from outside.
   Input — frame parameters and time; output — wave, foam and spray textures and numbers for the shaders. */
const ocean = {
  /* Frame step: simulation and surface probe. at — rest point of the boat [x, z]; probeCam — the camera above which the probe looks for the water height
     (where it is expected to be when the answer comes). still — the world stands (pause): only the probe. */
  update(time, dt, P, at, probeCam, still){
    if (!still) simulate(time, dt, P);
    probeSurface(at, probeCam, time, P.wind, P.brk);
  },
  /* Fresh sample under the boat, if one arrived since the previous call: point (x, y, z), shift of the water by the waves longer than 25 m and by those of 25–7 m (long, short: [x, y, z]), slopes (sx, sz) and the
     sample request time, s; null otherwise. */
  takeSample(){
    if (!probeFresh) return null;
    probeFresh = false;
    return { x: probeOut[0], y: probeOut[1], z: probeOut[2], long: [probeOut[6], probeOut[3], probeOut[7]], short: [probeOut[9], probeOut[10], probeOut[11]], sx: probeOut[4], sz: probeOut[5], time: probeTime };
  },
  get camSurfY(){ return camSurfY; },   /* surface height above the probe camera, m */

  /* Textures: displacement and normals of the three cascades (with mip levels), components of the smoothed Jacobian,
     accumulated foam (R16F, mip), sea spray plumes. */
  get disp1(){ return cascades[0].disp; },
  get disp2(){ return cascades[1].disp; },
  get disp3(){ return cascades[2].disp; },
  /* the cascades by layers (webgl/ocean/targets.js): slopes with λJxx, λJzz; λJxz (R) with the height (G) */
  get waves(){ return waveTex; },
  get heights(){ return heightTex; },
  get jac(){ return jacTex; },
  get foam(){ return foamTex[foamCur]; },
  get plume(){ return plumeTex[plumeCur]; },

  /* Wave field and foam numbers */
  get hs(){ return hs; },                     /* significant wave height, m */
  get hsWind(){ return hsWind; },             /* the same without the swell: size of the breakers and of the bubble clouds */
  get jT(){ return jFoam; },                  /* Jacobian threshold of foam birth and breaking */
  sprayRect,                                  /* where in the frame the flying spray may be seen (webgl/ocean/sprayseek.js) */
  get foams(){ return foamLive; },             /* there is foam or spray, or crests may break: else nobody has to look for them */
  /* From what value of the mask of breaking (4th channel of jac) on a crest may break there: in light wind the soft edge of its threshold (simulation/jac.frag) reaches the even water, whose value is a */
  get breakLow(){ const t = Math.min(Math.max((1 - jFoam + 0.15) / 0.17, 0), 1), a = 1 - t * t * (3 - 2 * t); return Math.min(1.6 * a, 0.025); },
  get foamAmt(){ return foamAmt; },           /* gain on the displayed foam density */
  get drift(){ return [driftPosX, driftPosZ]; },     /* accumulated current drift D, m: by the wind and by the own current of the sea */
  get ownDrift(){ return [ownPosX, ownPosZ]; },      /* the part of the own current in it, C, m */
  get gustPos(){ return gustPos; },           /* path of the gusts along the wind, m */
  get crest3(){ return cascades[2].sigma; },  /* spread of the compression of the third cascade */
  get slopeVar(){ return slopeVarFFT; },     /* slope variance of FFT waves */
  lostVar: lostVarTab,                        /* slope variance of waves finer than a pixel, by pixel size */

  /* Constants: side of the coarse tile, FFT and foam grids; plume filter path */
  L1, N, foamN: FOAM_N,
  plumeManual: plumeManualU, plumeEnc: plumeEncU,
};
