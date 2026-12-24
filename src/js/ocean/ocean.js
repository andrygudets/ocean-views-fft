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
  /* Fresh sample under the boat, if one arrived since the previous call: point (x, y, z), slopes (sx, sz) and the
     sample request time, s; null otherwise. */
  takeSample(){
    if (!probeFresh) return null;
    probeFresh = false;
    return { x: probeOut[0], y: probeOut[1], z: probeOut[2], sx: probeOut[4], sz: probeOut[5], time: probeTime };
  },
  get camSurfY(){ return camSurfY; },   /* surface height above the probe camera, m */

  /* Textures: displacement and normals of the three cascades (with mip levels), components of the smoothed Jacobian,
     accumulated foam (R16F, mip), sea spray plumes. */
  get disp1(){ return cascades[0].disp; },
  get disp2(){ return cascades[1].disp; },
  get disp3(){ return cascades[2].disp; },
  get nrm1(){ return cascades[0].nrm; },
  get nrm2(){ return cascades[1].nrm; },
  get nrm3(){ return cascades[2].nrm; },
  /* λJxz (R) and height (G) of the cascades in 16 bits, for the water and the spray fog */
  get aux1(){ return cascades[0].aux; },
  get aux2(){ return cascades[1].aux; },
  get aux3(){ return cascades[2].aux; },
  get jac(){ return jacTex; },
  get foam(){ return foamTex[foamCur]; },
  get plume(){ return plumeTex[plumeCur]; },

  /* Wave field and foam numbers */
  get hs(){ return hs; },                     /* significant wave height, m */
  get hsWind(){ return hsWind; },             /* the same without the swell: size of the breakers and of the bubble clouds */
  get jT(){ return jFoam; },                  /* Jacobian threshold of foam birth and breaking */
  get foamAmt(){ return foamAmt; },           /* gain on the displayed foam density */
  get drift(){ return [driftPosX, driftPosZ]; },     /* accumulated current drift D, m: by the wind and by the own current of the sea */
  get ownDrift(){ return [ownPosX, ownPosZ]; },      /* the part of the own current in it, C, m */
  get windTime(){ return [windTimeX, windTimeZ]; },  /* accumulated wind time W, s */
  get gustPos(){ return gustPos; },           /* path of the gusts along the wind, m */
  get slopeVar(){ return slopeVarFFT; },     /* slope variance of FFT waves */
  get rippleVar(){ return slopeVarRip; },    /* slope variance of the spectrum in the ripple band: lower bound of the ripple share */
  lostVar: lostVarTab,                        /* slope variance of waves finer than a pixel, by pixel size */

  /* Constants: side of the coarse tile, FFT and foam grids; plume filter path */
  L1, N, foamN: FOAM_N,
  plumeManual: plumeManualU, plumeEnc: plumeEncU,
};
