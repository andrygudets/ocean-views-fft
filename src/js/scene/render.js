/* Scene passes per frame: waterline on the near plane, floor, water, sky, spray fog. Input — view (camera),
   environment (sceneEnv), frame parameters and simulation (ocean); drawing — only through the GPU backend. */

const CAM_NEAR = 0.1;   /* near projection plane, m: the view ray starts from it (water.frag) */
/* Margin for the lag of the height-above-camera probe, m, by Hs: the measurement is from the previous frame and
   previous camera, read 1–3 frames later. Measured (30 frames/s, breaking 1, boat and low camera): the height
   above the camera changes up to 0.07·Hs in 3 frames, on a lip fold at 100 m/s — by a jump of up to 0.14·Hs;
   the margin is twice that. */
const WL_MARGIN = h => 0.3 + 0.25 * h;

/* Waterline on the near plane: height of near-plane points above water on a WL_N x WL_N grid (scene/waterline.frag),
   foam format (R16F, 8 KiB), unfiltered: read with texelFetch with float weights (common/waterline.glsl). */
const WL_N = 64;
const wlTex = gpuTex(pickFmt(['r16f', 'rgba16f', 'rgba32f'], true, true), { filter: 'nearest', size: WL_N });
const wlFB = gpuTarget([wlTex], WL_N, WL_N);

/* Spray fog target: half the canvas size, RGBA8 with premultiplied alpha; recreated on resize.
   Memory: (W/2)*(H/2)*4 bytes. */
let fogFB = null;
function fogTarget(W, H){
  const w = Math.max(1, W >> 1), h = Math.max(1, H >> 1);
  if (fogFB && w === fogFB.w && h === fogFB.h) return;
  if (fogFB) gpuFree(fogFB);
  fogFB = gpuTarget([gpuTex('rgba8', { size: [w, h], clamp: true })], w, h);   /* frame edges do not wrap */
}

/* Scene target: the whole frame is drawn here (RGBA8 after tone mapping, depth 24 bits), then edge smoothing (scene/aa.frag)
   writes it to the canvas. Recreated on resize. */
let frameFB = null;
function frameTarget(W, H){
  if (frameFB && W === frameFB.w && H === frameFB.h) return;
  if (frameFB) gpuFree(frameFB);
  frameFB = gpuTargetDepth(gpuTex('rgba8', { size: [W, H], clamp: true }), W, H);
}

let sceneFrameNo = 0;   /* frame number: step jitter in spray fog; 1 — the first frame, it has the warm-up */

/* Cloud texture (scene/clouds.frag): R8 256², fbm on the cloud plane around the wind shift; once per frame under cloud cover */
const CLOUD_N = 256;
const progClouds = program('clouds', FS_VS, CLOUDS_FS);
const cloudTex = gpuTex('r8', { size: CLOUD_N, clamp: true });
const cloudFB = gpuTarget([cloudTex], CLOUD_N, CLOUD_N);

/* Map of the sky for reflections in the water (scene/skymap.frag): RGBA16F 256², 0.5 MB; once per frame */
const SKYMAP_N = 256;
const progSkyMap = program('skymap', FS_VS, SKYMAP_FS);
const skyMapTex = gpuTex(mipRGBAKey, { size: SKYMAP_N, clamp: true });
const skyMapFB = gpuTarget([skyMapTex], SKYMAP_N, SKYMAP_N);

/* Ripple constants (water.frag, rippleG) in double. A level is two noise fields running at ±RIP_DIR to the wind: they cross, and the pattern
   changes all the time and does not slide as one film. The noise lattice of field n at point p — x = A·p + f + I, A = s·Rot·Mq (own rotation
   of the lattice, stretch 1.6 along the direction of travel, s — 1/length), shift −A·(D + c·W') + offset: D — current drift, W' — wind time turned to the
   direction of the field, c — capillary-gravity phase speed. The integer part of the shift goes into the lattice as an integer, the fractional
   part — as float: the pattern does not age in a long session. */
const RIP_N = 16, RIP_DIR = 35 * Math.PI / 180;
const ripA = new Float32Array(4 * RIP_N), ripF = new Float32Array(2 * RIP_N), ripI = new Int32Array(2 * RIP_N);
function rippleLevels(wind, D, W){
  for (let n = 0; n < RIP_N; n++){
    const lv = n >> 1, turn = n & 1 ? RIP_DIR : -RIP_DIR, s = 2.5 * Math.pow(1.6, lv);   /* 1/length, m⁻¹; first length 40 cm */
    const wx = Math.cos(wind + turn), wz = Math.sin(wind + turn), r = -0.6435 - 0.9 * lv - 0.45 * (n & 1);
    const R = [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r)];   /* rotation of the lattice, its own for every field */
    const Mq = [1.6 * wx, 1.6 * wz, -wz, wx];             /* by rows: shorter along the travel — crests across it */
    const kw = 2 * Math.PI * s, c = Math.sqrt(9.81 / kw + 7.4e-5 * kw);
    const a00 = s * (R[0] * Mq[0] + R[1] * Mq[2]), a01 = s * (R[0] * Mq[1] + R[1] * Mq[3]);
    const a10 = s * (R[2] * Mq[0] + R[3] * Mq[2]), a11 = s * (R[2] * Mq[1] + R[3] * Mq[3]);
    ripA[4 * n] = a00; ripA[4 * n + 1] = a10; ripA[4 * n + 2] = a01; ripA[4 * n + 3] = a11;   /* mat2 column-major */
    const ct = Math.cos(turn), st = Math.sin(turn);
    const ex = D[0] + c * (ct * W[0] - st * W[1]), ez = D[1] + c * (st * W[0] + ct * W[1]);
    const bx = -(a00 * ex + a01 * ez) + 11.3 * n, bz = -(a10 * ex + a11 * ez) + 5.7 * n;
    const ix = Math.floor(bx), iz = Math.floor(bz);
    ripI[2 * n] = ix; ripI[2 * n + 1] = iz; ripF[2 * n] = bx - ix; ripF[2 * n + 1] = bz - iz;
  }
}
const GLINT_CELL_JS = 0.005, GLINT_HZ_JS = 6;   /* same as GLINT_CELL and GLINT_HZ in water.frag */

/* View: eye — the eye; Fw, Rt, Ut — unit vectors forward, right, up; fov — vertical angle, rad;
   W, H — frame size; VP — view and projection matrix. */
function sceneView(eye, Fw, Up, fov, W, H){
  const asp = W / H;
  const Rt = norm(cross(Fw, Up)), Ut = cross(Rt, Fw);
  const VP = mul(perspective(fov, asp, CAM_NEAR, 4000),
                 lookAt(eye, [eye[0] + Fw[0], eye[1] + Fw[1], eye[2] + Fw[2]], Up));
  return { eye, Fw, Rt, Ut, fov, asp, th: Math.tan(fov / 2), W, H, VP };
}

function renderScene(v, env, P, time){
  sceneFrameNo++;
  const { eye, Fw, Rt, Ut, fov, asp, th, W, H } = v;
  const wire = P.wire;   /* wire mode */
  const hs = ocean.hs, hsW = ocean.hsWind;

  /* camera underwater: a wave covered it or it is below the surface (surface height — from the probe) */
  const camSurfY = ocean.camSurfY;
  const under = eye[1] < camSurfY;
  const camDepth = Math.max(0, camSurfY - eye[1]);

  /* radial water and floor mesh: angle ranges for the view frustum; amp — margin for wave displacement.
     Underwater — for the camera reflected in the plane y = 0: a camera below the plane looking up
     covers the same area of the plane as its reflection looking down. */
  const amp = 1.2 * hs + 1.5;
  const mir = a => [a[0], -a[1], a[2]];
  /* The near plane may touch the water: each pixel decides the water side (common/waterline.glsl),
     and the mesh covers both the downward and the upward view — the union of the normal and mirrored fits.
     Water height above the camera — from the probe (with the lip, as drawn), but from the previous frame and
     previous camera: WL_MARGIN is the margin for that lag; nearY — how far the near plane departs from the eye in height. */
  const nearY = CAM_NEAR * (Math.abs(Fw[1]) + th * asp * Math.abs(Rt[1]) + th * Math.abs(Ut[1]));
  const nearSurf = Math.abs(eye[1] - camSurfY) < nearY + WL_MARGIN(hs);
  const fpUp = radFootprint(mir(eye), mir(Fw), mir(Rt), mir(Ut), fov, asp, amp);
  const fpDown = radFootprint(eye, Fw, Rt, Ut, fov, asp, amp);
  const radFp = nearSurf ? { ...fpDown, phi: Math.max(fpUp.phi, fpDown.phi),
                             psiLo: Math.min(fpUp.psiLo, fpDown.psiLo), psiHi: Math.max(fpUp.psiHi, fpDown.psiHi) }
                         : (under ? fpUp : fpDown);

  /* camera frame: view direction and half-sizes of the frame at distance 1 */
  const camR = Rt.map(a => a * th * asp), camU = Ut.map(a => a * th);
  const camFrame = { uCamF: Fw, uCamR: camR, uCamU: camU };
  /* shared uniforms of the scene passes (SCENE, LIGHTING, WATERLINE) */
  const sceneUni = Object.assign({
    uTime: time, uWindAng: P.wind, uStorm: env.storm, uFog: env.fog, uMist: env.mist, uBottom: env.bottom,
    uFloorDrop: env.floorDrop, uFloorDepth: env.floorDepth, uFloorType: env.sea.floor,
    uWaterA: env.waterA, uWaterBp: env.waterBp, uWaterBw: env.waterBw, uSurfLoss: env.surfLoss, uScatK: env.scatK,
    uSun: env.sun, uUnder: under ? 1 : 0, uCamDepth: camDepth,
    uEdSky: env.edSky, uKdT: env.kdT, uEdUp: env.edUp,   /* per-frame constants (scene/env.js) */
    uSunE: env.sky.sunE, uDiscC: env.sky.disc, uDiscQ: env.sky.discQ, uGlareC: env.sky.glare, uWarmC: env.sky.warmC, uHaloC: env.sky.halo, uSkyHor: env.sky.hor, uSkyZen: env.sky.zen,   /* light (celestial.js) */
    uTwiC: env.sky.twiC, uTwiD: env.sky.twiD, uCloudC: env.sky.cloudC, uFogC: env.sky.fogC, uMistC: env.sky.mistC,
    uL1: ocean.L1,   /* side of the coarse tile (LIGHTING): set for all passes */
    uNearSurf: nearSurf ? 1 : 0,
  }, camFrame);
  const screen = [0, 0, W, H];
  if (env.storm > 0){   /* cloud shift by wind: time × (0.01 + 0.02·cloud cover), for cloudA */
    const ct = time * (0.01 + 0.02 * env.storm);
    gpuPass({ prog: progClouds, target: cloudFB, uni: { uCloudT: [ct, ct], uCloudN: CLOUD_N } });
  }

  gpuPass({ prog: progSkyMap, target: skyMapFB, tex: { uCloudTex: cloudTex }, uni: Object.assign({}, sceneUni, { uSkyN: SKYMAP_N }) });

  /* floor tile: drawn once when the floor is enabled (scene/floortex.js); floor off — stubs */
  const [ftA, ftB] = env.bottom ? floorTexUpdate(env.sea.floor) : floorTexDrop();

  /* Warm-up: the first frame also draws the passes absent in the normal view — the whole waterline (64², cheap),
     the floor in a separate one-pixel pass. The driver builds their pipelines at start, not at the moment the camera
     first approaches the water or goes under it. */
  const warm = sceneFrameNo === 1;

  /* 0. waterline on the near plane: once per frame if the near plane may touch the water */
  if (nearSurf || warm){
    gpuPass({ prog: progWaterline, target: wlFB,
      tex: { uDisp1: ocean.disp1, uDisp2: ocean.disp2, uDisp3: ocean.disp3, uJac: ocean.jac, uBreakM: ocean.breakMask },
      uni: Object.assign({ uCam: eye, uNear: CAM_NEAR, uWd: [Math.cos(P.wind), Math.sin(P.wind)], uGridN: WL_N,
                           uL1: ocean.L1, uHs: hs, uHsW: ocean.hsWind, uJT: ocean.jT, uBreak: P.brk }, camFrame) });
  }

  frameTarget(W, H);
  gpuClear(frameFB, wire ? [0.02, 0.03, 0.05, 1] : [0, 0, 0, 1], true);

  /* 1. floor: above water — mesh only in wire mode (in normal mode the water shader computes the floor colour);
     underwater the floor is seen directly, drawn also in normal mode, with its own mesh fit: the camera at height
     above the floor plane (−floorDepth − floorDrop, ridges up to 5 m), not reflected */
  const floorOn = env.bottom && (wire || under || nearSurf);
  if (floorOn || warm){
    const floorFp = (under || nearSurf) ? radFootprint([eye[0], eye[1] + env.floorDepth + env.floorDrop - 5, eye[2]], Fw, Rt, Ut, fov, asp, 2) : radFp;
    gpuPass({ prog: progFloor, target: frameFB, viewport: screen, state: { depth: true },
      scissor: floorOn ? null : [0, 0, 1, 1],   /* warm-up — one pixel */
      tex: { uNrm1: ocean.nrm1, uNrm2: ocean.nrm2, uNrm3: ocean.nrm3, uWaterline: wlTex,   /* wave slopes: they are used to compute the light on the floor */
             uFloorA: ftA, uFloorB: ftB, uCloudTex: cloudTex },
      uni: Object.assign({}, sceneUni, { uVP: GPU.m4(v.VP), uCam: eye, uWire: wire ? 1 : 0 }, radUniforms(floorFp)),
      mesh: radMeshOf(floorFp), wire });
  }

  /* 2. water */
  /* Foam breakup b (0..1), smooth mappings; at b = 0.5 — the previous numbers exactly:
     age threshold x 2^(2b-1) (0.5 / 1 / 2): with larger b foam "ages" at higher density;
     lace gap threshold x 2^(1.2(b-0.5)) (0.66 / 1 / 1.52): with larger b holes grow faster;
     gaps (lace and burst bubbles) x smoothstep(0, 0.5, b): at b = 0 there are none at all, from 0.5 — full. */
  const bu = P.foamBreakup;
  /* The "Ripples" slider — share of the Cox–Munk slope variance residue (clear water, wind U) beyond the FFT waves:
     1 — sea as by Cox–Munk, 0 — no ripple slopes anywhere (neither in the normal nor in roughness), water reflects the sky
     like a mirror. The residue is carried by ripples, 8 levels equally (water.frag, rippleG); what is faded by pixel
     size goes into roughness. Never above 1: more slopes than in nature widened the glint lobe and killed the path.
     Wind — not above 14 m/s: the Cox–Munk (1954) data end at 14 m/s, extending the formula further gave
     at 100 m/s a variance of 0.5 — faces up to ±45°. The residue is not below the spectrum's own slope variance in the
     ripple band (ocean.rippleVar): with the floor on and the strongest wind the FFT waves alone exceed the total, and the
     ripples vanished with their slider. */
  const ripG = P.rip;
  rippleLevels(P.wind, ocean.drift, ocean.windTime);
  const glD = ocean.drift.map(x => x / GLINT_CELL_JS), glDi = glD.map(Math.floor), glDf = [glD[0] - glDi[0], glD[1] - glDi[1]];
  const glT = time * GLINT_HZ_JS, glTi = Math.floor(glT), glTf = glT - glTi;
  const ripR = Math.max(0.003 + 0.00512 * Math.min(P.U, 14) - ocean.slopeVar, ocean.rippleVar);
  gpuPass({ prog: progWater, target: frameFB, viewport: screen, state: { blend: 'alpha', depth: true },
    tex: { uDisp1: ocean.disp1, uNrm1: ocean.nrm1, uFoamTex: ocean.foam, uDisp2: ocean.disp2, uDisp3: ocean.disp3, uNrm2: ocean.nrm2, uNrm3: ocean.nrm3,
           uAux1: ocean.aux1, uAux2: ocean.aux2, uAux3: ocean.aux3, uSkyMap: skyMapTex,
           uJac: ocean.jac,   /* smoothed Jacobian: breaking (frame) and the direction of the breaking shift */
           uBreakM: ocean.breakMask,   /* breaking mask: the size of the breaking shift (common/breakfield.glsl) */
           uWaterline: wlTex, uFloorA: ftA, uFloorB: ftB, uNoiseT: noiseTex },
    uni: Object.assign({}, sceneUni, {
      uSunB: env.sky.sunB, uSunW: env.sky.lightW, uFarR: RAD_RMAX, uSkyAnti: env.sky.hor, uLsea: env.lsea,   /* per-frame constants (scene/env.js) */
      uVP: GPU.m4(v.VP), uTexN: ocean.N, uFoamN: ocean.foamN, uPixAng: 2 * th / H,
      uFoamK: P.foam > 0 ? 1 : 0,   /* 0 — no foam at all (including at the shore) */
      uHs: hs, uHsW: hsW,
      uJT: ocean.jT,   /* breaking threshold — the same as for foam birth */
      /* bubbles under a breaker: backscattering of a fresh cloud, 1/m (grows with Hs: 0.02 at 2 m, 0.05 at 4 m, up to 0.15 in
         a storm), depth of the lower layer, m, slight stretch along the wind, unevenness ("Foam breakup") */
      uBub: [0.15 * hsW * hsW / (hsW * hsW + 30) * Math.min(ocean.foamAmt, 1.5), Math.min(0.9 + 0.15 * hsW, 3),
             1 + 0.25 * Math.min(P.U / 60, 1), 0.6 + 0.8 * bu],
      uFoamAmt: ocean.foamAmt,   /* "Foam" slider: gain of the displayed density */
      uGlow: [3 * P.glow, P.glowFrom],   /* crest glow: strength (3 at the slider's 1 — by eye); height it starts from */
      uBreak: P.brk, uTex: P.ftex,
      uMassOn: Math.max(env.waterBp[0], env.waterBp[1], env.waterBp[2]) > 0 ? 1 : 0,   /* water mass patches — only for waters with particles */
      uAgeK: Math.pow(2, 2 * bu - 1), uLaceK: Math.pow(2, 1.2 * (bu - 0.5)), uHoleOn: smooth(0, 0.5, bu),
      uDriftPos: ocean.drift,   /* accumulated drift D, m: foam pattern */
      uRipA: GPU.m2a(ripA), uRipF: GPU.v2a(ripF), uRipI: GPU.iv2a(ripI),
      uGlintDi: GPU.iv2(glDi), uGlintDf: glDf, uGlintTi: GPU.i(glTi), uGlintTf: glTf,
      /* foam rocking on ripples — at the previous scale (0.6 — the previous slider default); in calm there are no ripples */
      uRipple: 0.6 * P.rip * smooth(1, 10, P.U),
      uRipR: ripR * ripG * ripG,
      uGust: [ocean.gustPos, 4.6 - 2.6 * smooth(4, 14, P.U)],   /* gusts: path, m; contrast — strongest in light wind (water.frag, gustK) */
      uGlint: P.glint,   /* "Sun glitter" slider: share of glints, 0 — none at all */
      uRipAmp: ripG * Math.sqrt(ripR / 8),
      uLostVar: GPU.fv(ocean.lostVar),
      uCam: eye, uWire: wire ? 1 : 0,
      uCamAbove: Math.max(eye[1] - camSurfY, 0),   /* camera height above the water under it (probe): near end of the haze layer */
    }, radUniforms(radFp)),
    mesh: radMeshOf(radFp), wire });

  /* 3. sky — after water and floor: drawn only where nothing is drawn (depth after clear is 1).
     The depth range [1, 1] puts every sky fragment on the far plane, LEQUAL passes it only over the cleared
     depth; depth writing is off. The sky is no longer painted over by water in vain. */
  if (!wire){
    gpuPass({ prog: progSky, target: frameFB, viewport: screen, state: { depth: true, depthMask: false, depthRange: [1, 1] },
      tex: { uWaterline: wlTex, uCloudTex: cloudTex },
      uni: Object.assign({}, sceneUni, { uF: Fw, uR: camR, uU: camU, uCam: eye, uPixAng: 2 * th / H,
        uMoon: env.sky.moon, uMoonAx: env.sky.moonAx, uMoonC: env.sky.moonC, uMoonPh: env.sky.moonPh, uMoonQ: env.sky.moonQ, uMoonG: env.sky.moonG,
        uStarK: env.sky.stars, uEqX: env.sky.eq[0], uEqY: env.sky.eq[1], uEqZ: env.sky.eq[2] }) });
  }

  /* 4. spray fog: volumetric plumes, ray at half resolution, then compositing over the frame.
     By the "Spray" slider; not drawn underwater. */
  if (P.sprayAmt > 0 && (!under || nearSurf)){
    fogTarget(W, H);
    gpuPass({ prog: progFog, target: fogFB, state: { depthMask: false },
      tex: { uAux1: ocean.aux1, uAux2: ocean.aux2, uPlume: ocean.plume, uWaterline: wlTex, uCloudTex: cloudTex },
      uni: Object.assign({}, sceneUni, { uF: Fw, uR: camR, uU: camU, uCam: eye,
        uPlumeManual: ocean.plumeManual, uPlumeEnc: ocean.plumeEnc, uHs: hs,
        uJit: sceneFrameNo % 4096, uWindSpd: P.U }) });
    gpuPass({ prog: progFogComp, target: frameFB, viewport: screen, state: { blend: 'premul', depthMask: false },   /* premultiplied alpha */
      tex: { uFog: fogFB.tex[0] } });
  }

  /* 5. edge smoothing of the finished frame, onto the canvas */
  gpuPass({ prog: progAA, target: null, viewport: screen, tex: { uFrame: frameFB.tex[0], uDepthT: frameFB.depth },
    uni: { uAll: wire ? 1 : 0 } });

  gpuEndFrame();
}
