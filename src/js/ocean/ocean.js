/* The ocean layer for the rest of the code: everything the scene and the app take from the simulation goes through this object only.
   The simulation's internal state (targets.js, simulate.js, spectrum.js, boat.js) is not read from outside.
   Input — frame parameters and time; output — wave, foam and spray textures and numbers for the shaders. */
const ocean = {
  /* Frame step: simulation and surface probe. probeCam — the camera above which the probe looks for the water height
     (the previous frame's camera: this one's is not known yet). */
  update(time, dt, P, probeCam){
    simulate(time, dt, P);
    probeSurface(probeCam, time, P.wind, P.brk);
  },
  /* Fresh sample under the boat, if one arrived since the previous call: point (x, y, z), slopes (sx, sz) and the
     sample request time, s; null otherwise. */
  takeSample(){
    if (!probeFresh) return null;
    probeFresh = false;
    return { x: probeOut[0], y: probeOut[1], z: probeOut[2], sx: probeOut[4], sz: probeOut[5], time: probeTime };
  },
  get camSurfY(){ return camSurfY; },   /* surface height above the probe camera, m */

  /* Textures: displacement and normals of the two cascades (with mip levels), components of the smoothed Jacobian,
     accumulated foam (R16F, mip), sea spray plumes. */
  get disp1(){ return cascades[0].disp; },
  get disp2(){ return cascades[1].disp; },
  get nrm1(){ return cascades[0].nrm; },
  get nrm2(){ return cascades[1].nrm; },
  get jac(){ return jacTex; },
  get breakMask(){ return breakTex; },   /* breaking mask with mip levels: the smooth breaking field (common/breakfield.glsl) */
  get foam(){ return foamTex[foamCur]; },
  get plume(){ return plumeTex[plumeCur]; },

  /* Wave field and foam numbers */
  get hs(){ return hs; },                     /* significant wave height, m */
  get jT(){ return jFoam; },                  /* Jacobian threshold of foam birth and breaking */
  get foamAmt(){ return foamAmt; },           /* gain on the displayed foam density */
  get drift(){ return [driftPosX, driftPosZ]; },     /* accumulated current drift D, m */
  get windTime(){ return [windTimeX, windTimeZ]; },  /* accumulated wind time W, s */
  get slopeVar(){ return slopeVarFFT; },     /* slope variance of FFT waves */
  get rippleVar(){ return slopeVarRip; },    /* slope variance of the spectrum in the ripple band: lower bound of the ripple share */
  lostVar: lostVarTab,                        /* slope variance of waves finer than a pixel, by pixel size */

  /* Constants: tile sizes of the cascades, FFT and foam grids; plume filter path */
  L1, L2, N, foamN: FOAM_N,
  plumeManual: plumeManualU, plumeEnc: plumeEncU,
};
