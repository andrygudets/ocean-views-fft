/* The scene per frame, in three steps. scenePrepare — everything that does not land in the frame itself: clouds, sky map, ripples, waterline, light under
   water, spray fog; it returns the frame F. sceneParts — the parts of the frame as descriptions (program, textures, uniforms, mesh, state), nothing is drawn.
   sceneDraw — draws them into a target of our own and smooths the edges. A host with an engine takes the first two and draws the parts itself.
   Input — view (camera), environment (sceneEnv), frame parameters and simulation (ocean); drawing — only through the GPU backend. */

/* Margin for the lag of the height-above-camera probe, m, by Hs: the measurement is from the previous frame and
   previous camera, read 1–3 frames later. Measured (30 frames/s, breaking 1, boat and low camera): the height
   above the camera changes up to 0.07·Hs in 3 frames, on a lip fold at 100 m/s — by a jump of up to 0.14·Hs;
   the margin is twice that. */
const WL_MARGIN = h => 0.3 + 0.25 * h;

/* Maps of the frame that go by the window: each is made anew when the window has another mesh of the water (radGrid, js/scene/radial.js), and no oftener.
   Waterline on the near plane (scene/waterline.frag): height of near-plane points above water, a cell for 2.5 columns and 2.8 rows of the mesh, 64 × 64 at 2880×1620, WL_LEAST a side at least: the line has to bend smoothly in a small window too.
   Foam format (R16F, 8 KiB), unfiltered: read with texelFetch with float weights (common/waterline.glsl).
   Clouds (scene/clouds.frag): R8, fbm on the cloud plane around the wind shift, once per frame under cloud cover. Sky for the reflections in the water (scene/skymap.frag): RGBA16F, once per frame. Both show directions
   and not places of the frame, so they go by the angle of a pixel, by the height of the window: SKY_LEAST a side up to 1620 pixels, 0.5 MB for the sky, and larger above that */
const WL_LEAST = 48, SKY_LEAST = 256;
let wlTex = null, wlFB = null, cloudTex = null, cloudFB = null, skyMapTex = null, skyMapFB = null, mapsOf = null;
function frameMaps(){
  if (mapsOf === radNow) return;
  mapsOf = radNow;
  waterMapSize(radNow);
  const w = Math.max(Math.round(0.4 * radNow.cols), WL_LEAST), h = Math.max(Math.round(0.355 * radNow.rows), WL_LEAST);
  if (!wlFB || wlFB.w !== w || wlFB.h !== h){
    if (wlFB) gpuFree(wlFB);
    wlTex = gpuTex(pickFmt(['r16f', 'rgba16f', 'rgba32f'], true, true), { filter: 'nearest', size: [w, h] }); wlFB = gpuTarget([wlTex], w, h);
  }
  const n = Math.max(32 * Math.round(SKY_LEAST / 180 * radNow.rows / 32), SKY_LEAST);
  if (!skyMapFB || skyMapFB.w !== n){
    if (skyMapFB){ gpuFree(skyMapFB); gpuFree(cloudFB); }
    cloudTex = gpuTex('r8', { size: n, clamp: true }); cloudFB = gpuTarget([cloudTex], n, n);
    skyMapTex = gpuTex(mipRGBAKey, { size: n, clamp: true }); skyMapFB = gpuTarget([skyMapTex], n, n);
  }
}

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
  if (frameFB){ softDrop(); gpuFree(frameFB); }
  frameFB = gpuTargetDepth(gpuTex('rgba8', { size: [W, H], clamp: true }), W, H);
}

let sceneFrameNo = 0;   /* frame number: step jitter in spray fog; 1 — the first frame, it has the warm-up */

const progClouds = program('clouds', FS_VS, CLOUDS_FS), progSkyMap = program('skymap', FS_VS, SKYMAP_FS);

const GLINT_CELL_JS = 0.005, GLINT_HZ_JS = 6;   /* same as GLINT_CELL and GLINT_HZ in watersurface.glsl */

/* View by the matrices of the host, column-major, as in WebGL, three.js: projection — symmetric perspective; view — from local coordinates (js/scene/world.js)
   to the camera, which looks along −z; W, H — frame size, pixels; sway — shift of the water by the waves at the camera, m; water — what it consists of: { long, short — [x, y, z], m,
   shift at the surface by the waves longer and shorter than 25 m; pull — 0…1, share of it that sway has }, so that every particle goes as the water at its own depth does; null — all go as at the camera. Result: eye — the eye; Fw, Rt, Ut —
   unit vectors forward, right, up; th — tangent of half the vertical angle; near — the near plane, from which the view ray starts (waterline.glsl). */
function sceneView(projection, view, W, H, sway = [0, 0, 0], water = null){
  const p = projection, m = view, Rt = [m[0], m[4], m[8]], Ut = [m[1], m[5], m[9]], Bk = [m[2], m[6], m[10]];
  return { projection, view, W, H, sway, water, Rt, Ut, Fw: Bk.map(a => -a),
           eye: [0, 1, 2].map(i => -(Rt[i] * m[12] + Ut[i] * m[13] + Bk[i] * m[14])),
           th: 1 / p[5], asp: p[5] / p[0], near: p[14] / (p[10] - 1), VP: mul(p, m) };
}
/* The same projection with another far plane */
function withFar(p, near, far){
  const q = [...p];
  q[10] = (far + near) / (near - far); q[14] = 2 * far * near / (near - far);
  return q;
}

/* Is the floor as a whole lost for an eye in the air? Its highest places, the relief 2 m above the mean level, lie under the lowest troughs deeper than it is noticed at all (deep, m, js/scene/sight.js), and no lamp of sources reaches them.
   Over a map of heights the silt that the waves raise follows the ground and is seen in the water: while there is any, the ground is needed */
function floorLost(env, deep, sources){
  const level = floorSpan(env)[1], top = level + 2;
  return -top - troughs() > deep && !sources.some(q => q.at[1] - q.range < top) && !(env.floor.map && siltAt(env.siltWaves, Math.max(env.floorDepth + env.floorDrop, 2 - level)) > 0);
}

/* The largest sine of the angle to the plane of the sea among the rays of the frame, k — 1: upwards, −1: downwards. By the symmetry of the frame it lies in one quarter of it: at the vertical itself, on one of the two edges or in the corner */
function steepest({ Fw, Rt, Ut, th, asp }, k){
  const f = k * Fw[1], r = Math.abs(Rt[1]), u = Math.abs(Ut[1]), X = th * asp, Y = th;
  if (f > 0 && r <= f * X && u <= f * Y) return 1;
  const at = (x, y) => (f + r * x + u * y) / Math.hypot(1, x, y), a = f + r * X, b = f + u * Y;
  return Math.max(at(X, Y), a > 0 ? at(X, Math.min(u * (1 + X * X) / a, Y)) : -1, b > 0 ? at(Math.min(r * (1 + Y * Y) / b, X), Y) : -1);
}
/* May the surface of the water be in the frame? If not, nothing is counted that only it shows: the ripples, the nodes and the pixels of its mesh, the foam of the frame, what is seen in it and through it. What gathers with the time or is
   read elsewhere goes on: the waves, the foam and the spray of the sea. From the air — a ray goes below the horizon, or a crest may stand higher than the eye; from the water — a ray meets the lowest troughs within the range of sight.
   SEES_AHEAD — sine of the angle by which it is told before: the answers of the card about the objects come some frames late */
const SEES_AHEAD = 0.05;
function waterSeen(v, under, nearSurf, range){
  if (nearSurf || sceneFrameNo === 1) return true;   /* the first frame builds the pipelines */
  const y = v.eye[1], deep = -y - troughs();
  return under ? deep <= 0 || (steepest(v, 1) + SEES_AHEAD) * range > deep : y < 1.5 * ocean.hs + 0.5 || steepest(v, -1) + SEES_AHEAD > 0;
}

/* v — view (sceneView), env — environment (sceneEnv), P — frame parameters, time, s, lamps — lamps of a host, world coordinates (js/api.js, prepare) */
function scenePrepare(v, env, P, time, lamps = []){
  sceneFrameNo++;
  const own = ocean.ownDrift;   /* path of the own current of the sea; the rest of the drift is by the wind */
  worldShift(P.wind, ocean.drift, own, ocean.gustPos);
  const { eye, Fw, Rt, Ut, near, asp, th, W, H } = v;
  const wire = P.wire;   /* wire mode */
  const hs = ocean.hs;

  /* camera underwater: a wave covered it or it is below the surface (surface height — from the probe) */
  const camSurfY = ocean.camSurfY;
  const under = eye[1] < camSurfY;
  const camDepth = Math.max(0, camSurfY - eye[1]);
  planktonStep(time, ocean.drift.map((v, i) => v - own[i]), own, P.U, camDepth);

  /* water mesh: laid by the frame (js/scene/radial.js).
     Underwater — for the camera reflected in the plane y = 0: a camera below the plane looking up
     covers the same area of the plane as its reflection looking down. */
  const mir = a => [a[0], -a[1], a[2]];
  /* The near plane may touch the water: each pixel decides the water side (common/waterline.glsl),
     and the mesh covers both the downward and the upward view — the union of the normal and mirrored fits.
     Water height above the camera — from the probe (with the lip, as drawn), but from the previous frame and
     previous camera: WL_MARGIN is the margin for that lag; nearY — how far the near plane departs from the eye in height. */
  const nearY = near * (Math.abs(Fw[1]) + th * asp * Math.abs(Rt[1]) + th * Math.abs(Ut[1]));
  const nearSurf = Math.abs(eye[1] - camSurfY) < nearY + WL_MARGIN(hs) + 0.02 * Math.hypot(world.vx, world.vz);   /* a moving camera is over other water by then */
  const down = [Fw, Rt, Ut], up = down.map(mir);
  const radFp = radFootprint(eye, nearSurf ? Math.abs(eye[1]) : under ? -eye[1] : eye[1], nearSurf ? (Fw[1] <= 0 ? [down, up] : [up, down]) : [under ? up : down], th, asp, [W, H], hs, Math.abs(eye[1] - camSurfY));
  nodeSize(radFp.most, radFp.grid[1]);
  frameMaps();

  /* Under water nothing is seen beyond the range of sight: the far plane stands there, and the water and the floor behind it are not drawn (the sky pass
     paints the body of the water in their place). Not while a wave may cross the lens: half of the frame looks through air. */
  const range = underRange(env), sees = waterSeen(v, under, nearSurf, range);
  /* An engine draws its own objects with the depth of its camera: there the far plane stays, the water beyond the range is only the colour of its body. */
  const VP = under && !nearSurf && !host.engine ? mul(withFar(v.projection, near, range), v.view) : v.VP;

  /* camera frame: view direction and half-sizes of the frame at distance 1 */
  const camR = Rt.map(a => a * th * asp), camU = Ut.map(a => a * th);
  const camFrame = { uCamF: Fw, uCamR: camR, uCamU: camU };
  /* shared uniforms of the scene passes (SCENE, LIGHTING, WATERLINE) */
  const sceneUni = Object.assign({
    uTime: time, uWindAng: P.wind, uStorm: env.storm, uMist: env.mist, uHaze: env.haze, uBottom: env.bottom,
    uFloorDrop: env.floorDrop, uFloorDepth: env.floorDepth, ...floorUni(env.floor), uFloorHere: floorHere(env), uFloorGround: env.floor.look.ground, uFloorMean: env.floorMean,
    uWaterA: env.waterA, uWaterBp: env.waterBp, uWaterBw: env.waterBw, uSiltW: env.siltWaves.waves, uSiltK: [env.siltWaves.speed, env.siltWaves.amount, env.silt], uPlkA: env.plkA, uPlkBp: env.plkBp, uPlkBb: env.plkBb, uPlkCh: env.plkCh, uPlkQ: env.plkQ, uDriftPos: world.drift, uPlkRow: world.plkRow,
    uPlkG: GPU.v4a(plk.G), uPlkW: GPU.v2a(plk.W), uPlkH: plk.H, uPlkSway: [v.sway[0], v.sway[2]], uPlkSlow: [plk.slow[0] - world.ox, plk.slow[1] - world.oz],
    uOrg: [world.ox, world.oz], uSurfLoss: env.surfLoss, uScatK: env.scatK,
    uSun: env.sun, uUnder: under ? 1 : 0, uCamDepth: camDepth, uSunTr: env.sunTr, uBeam: env.beam, uShaftOn: 0, uShaftP: 0, uShaftK: [1 / W, 1 / H],
    uEdSky: env.edSky, uKdT: env.kdT, uEdUp: env.edUp,   /* per-frame constants (scene/env.js) */
    uSunE: env.sky.sunE, uDiscC: env.sky.disc, uDiscQ: env.sky.discQ, uGlareC: env.sky.glare, uWarmC: env.sky.warmC, uHaloC: env.sky.halo, uSkyHor: env.sky.hor, uSkyZen: env.sky.zen,   /* light (celestial.js) */
    uTwiC: env.sky.twiC, uTwiD: env.sky.twiD, uCloudC: env.sky.cloudC, uMistC: env.sky.mistC,
    uL1: ocean.L1,   /* side of the coarse tile (LIGHTING): set for all passes */
    uNearSurf: nearSurf ? 1 : 0,
  }, camFrame);
  /* floor tile: drawn once when the floor is enabled (scene/floortex.js); floor off — stubs */
  const [ftA, ftB] = env.bottom ? floorTexUpdate(env.floor) : floorTexDrop();
  if (env.bottom) floorKit(env.floor.look);   /* its mesh is built now, not at the first dive */

  if (env.storm > 0){   /* cloud shift by wind: time × (0.01 + 0.02·cloud cover), for cloudA */
    const ct = time * (0.01 + 0.02 * env.storm);
    gpuPass({ prog: progClouds, target: cloudFB, uni: { uCloudT: [ct, ct], uCloudN: cloudFB.w } });
  }

  gpuPass({ prog: progSkyMap, target: skyMapFB, tex: { uCloudTex: cloudTex }, uni: Object.assign({}, sceneUni, { uSkyN: skyMapFB.w }) });

  /* The map of the water of the frame, if somebody reads it, then the map of the nodes: before everything that asks what is seen in the water. By the light of the lamps and through the flying spray too.
     spray — by the "Spray" slider; none for a camera under water */
  const sprayAt = P.sprayAmt > 0 && ocean.foams && (!under || nearSurf) ? ocean.sprayRect({ eye, VP }, P.U) : null, spray = !!sprayAt, shine = lampsOf(lamps, env, P, { v, range, under, nearSurf });   /* lamps, sources: js/scene/lamps.js */
  /* how far the floor is seen in the water by its mean light (js/scene/sight.js); null — there is no floor. For an eye in the air that cannot notice it anywhere the passes of this frame look for no floor, as if there were none */
  const rip = rippleRest(P), sight = sightFrame(env, P, { rip, lost: sightLost }, time);
  objectsDeep(sight, camDepth);
  if (sight && !under && !nearSurf && floorLost(env, sight.deep, shine.sources)) sceneUni.uBottom = 0;
  const fan = radUniforms(radFp);
  const waterMap = { on: false, draw(){
    if (this.on) return;
    this.on = true;
    gpuPass({ prog: progWaterMap, target: wmFB, mesh: wmRows, tex: { uDisp1: ocean.disp1, uDisp2: ocean.disp2, uJac: ocean.jac, uNoiseT: noiseTex, uFoamTex: ocean.foam, uCloudTex: cloudTex, uFloorA: ftA },
      uni: Object.assign({}, sceneUni, fan, { uWmN: [wmFB.w, wmFB.h], uBreak: P.brk, uHs: hs, uHsW: ocean.hsWind, uFoamAmt: P.foam > 0 ? ocean.foamAmt : 0, uFoamN: ocean.foamN, uMassOn: massOn(env), uBub: bubbles(P), uLow: env.bottom ? Math.max(P.depth - 1, 2) : 20 }) });
  } };
  /* Who reads it: the nodes, for the floor; the objects of a host (js/scene/objects.js), known here by the last frame, a new one asks for the map itself; the marks of the lamps (scene/lampmark.frag). In the first frame it builds the pipeline */
  if ((sees && (sceneUni.uBottom || shine.lamps.length)) || ((sees || under) && objectsLately()) || sceneFrameNo === 1) waterMap.draw();
  if (sees) gpuPass({ prog: progNodes, target: nodeFB, mesh: nodeRows, viewport: [0, 0, fan.uGrid[0] + 1, fan.uGrid[1] + 1],
    tex: { uDisp1: ocean.disp1, uDisp2: ocean.disp2, uDisp3: ocean.disp3, uWaves: ocean.waves, uHeights: ocean.heights, uJac: ocean.jac,
           uFloorA: ftA, uFloorB: ftB, uSkyMap: skyMapTex, ...wmRead, uPlume: ocean.plume },
    uni: Object.assign({}, sceneUni, fan, { uFarWave: under && !nearSurf ? [1e4, 0] : farWave(P), uTexN: ocean.N, uHs: hs, uHsW: ocean.hsWind, uJT: ocean.jT, uBreak: P.brk, uCam: eye,
      uSprayOn: spray ? 1 : 0, uPlumeManual: ocean.plumeManual, uPlumeEnc: ocean.plumeEnc, ...(waterLit ? lampUni({ env }, shine.sources) : {}),
      ...(sceneUni.uBottom ? { uSeePattern: sightUni(sight.mean.pattern), uSeeTone: sightUni(sight.mean.even), uSeeMean: sightMean(env, P), uSeeTint: sightUni(sight.mean.tint), uTintBy: sight.mean.tint.by, uTintMean: sightTone(env, P, sight.mean.tint.by) } : {}), uSunB: env.sky.sunB, uPixAng: 2 * th / H,
      uFloorC: env.floorMean, uRipR: rip, uLostK: LOST_K, uLostVar: GPU.fv(ocean.lostVar) }) });

  /* ripples of the frame (js/scene/ripples.js), with the capillaries only when some water may be near enough: they are seen while a pixel is finer than 3 mm of the water (capillaries, watersurface.glsl). The nearest water is no nearer than
     the height over it less that of a crest beside; where a wave stretches the surface, twice as far */
  if (sees) rippleFrame(P.wind, world.drift, P.U, time, P.F, (2 * th / H) * (Math.abs(eye[1] - camSurfY) - hs) < 0.006);

  /* Warm-up: the first frame also draws the passes absent in the normal view — the whole waterline (small, cheap),
     the floor in a separate one-pixel pass. The driver builds their pipelines at start, not at the moment the camera
     first approaches the water or goes under it. */
  const warm = sceneFrameNo === 1;

  /* 0. waterline on the near plane: once per frame if the near plane may touch the water */
  if (nearSurf || warm){
    gpuPass({ prog: progWaterline, target: wlFB,
      tex: { uDisp1: ocean.disp1, uDisp2: ocean.disp2, uDisp3: ocean.disp3, uJac: ocean.jac },
      uni: Object.assign({ uCam: eye, uNear: near, uWd: [Math.cos(P.wind), Math.sin(P.wind)], uGridN: [wlFB.w, wlFB.h],
                           uL1: ocean.L1, uHs: hs, uHsW: ocean.hsWind, uJT: ocean.jT, uBreak: P.brk }, camFrame) });
  }

  /* 0a. light and plankton along the rays under water (js/scene/underwater.js) */
  const wet = !wire && (under || nearSurf);
  softStep(env, wet);
  const rays = raysOf({ v, env, P, wet, camSurfY, lamps: shine.lamps });   /* the lamps in whose light the water glows (js/scene/lamps.js) */
  const uw = { eye, depth: camDepth, W, H, VP, range, sway: v.sway, water: v.water, pix: 2 * th / H, uni: sceneUni, sky: { uF: Fw, uR: camR, uU: camU, uCam: eye }, rays, warm };
  if ((wet && (P.rays > 0 || env.plkQ[2] > 0 || rays.length)) || warm){
    underLight(uw, env, P);
    if (wet) sceneUni.uShaftOn = 1;
  }
  if (wet && !shaftFB) shaftTarget(W, H);   /* the particles name it even when it is not read */
  const shaftTex = shaftFB ? shaftFB.tex[0] : noiseTex;

  /* 0b. spray fog: volumetric plumes, a ray at half resolution; laid over the frame by the part «spray» */
  if (spray){
    fogTarget(W, H);
    /* only where a plume may stand; the rest of the target is empty */
    const { w, h } = fogFB, x0 = Math.max(Math.floor((sprayAt[0] * 0.5 + 0.5) * w) - 1, 0), y0 = Math.max(Math.floor((sprayAt[1] * 0.5 + 0.5) * h) - 1, 0), x1 = Math.min(Math.ceil((sprayAt[2] * 0.5 + 0.5) * w) + 1, w), y1 = Math.min(Math.ceil((sprayAt[3] * 0.5 + 0.5) * h) + 1, h);
    gpuClear(fogFB, [0, 0, 0, 0]);
    gpuPass({ prog: progFog, target: fogFB, scissor: [x0, y0, x1 - x0, y1 - y0], state: { depthMask: false },
      tex: { uHeights: ocean.heights, uPlume: ocean.plume, uWaterline: wlTex, uCloudTex: cloudTex },
      uni: Object.assign({}, sceneUni, { uF: Fw, uR: camR, uU: camU, uCam: eye,
        uPlumeManual: ocean.plumeManual, uPlumeEnc: ocean.plumeEnc, uHs: hs,
        uJit: sceneFrameNo % 4096, uWindSpd: P.U, uRare: P.U < 15 ? 1 : 0 }) });   /* from ~18 m/s on most rays meet a plume, and to look for them first would cost more (numpy) */
  }
  const F0 = { v, env, P, time, wire, warm, under, nearSurf, sees, wet, spray, sprayAt, camSurfY, range, VP, camR, camU, radFp, uw, uni: sceneUni, floorTex: [ftA, ftB], shaftTex, fan, lamps: shine.lamps, sources: shine.sources, lampsHeld: shine.some, rays, sight, waterMap };
  F0.views = objectViews(F0);   /* cameras of the pictures of what lies in the water and is mirrored in it */
  return F0;
}

/* Parts of the frame F in the order of drawing: { name, prog, tex, uni, mesh or draws, state, wire, scissor, rects } as gpuPass takes them, without the target.
   prog.src holds the shaders. A part that has nothing to draw is absent. scissor of one pixel — only a warm-up of the pipeline in the first frame.
   rects — a pass over the screen draws only these 1–4 rectangles of the frame, [x0, y0, x1, y1] from −1 to 1, not the whole of it; only a host with an engine is given them. */
const WARM = [0, 0, 1, 1];
/* objects — solid objects of a host (js/scene/objects.js); ground — { picA, panel }, the picture of what lies in the water (js/scene/ground.js), null — there is none */
function sceneParts(F, objects, ground = null){
  F.ground = ground;
  return [...(F.warm && !ground ? lampParts(F, groundPart(F)) : []), ...lampParts(F, floorPart(F)), ...lampParts(F, objects && objects.plan.rect ? objectsPart(F, objects) : null), ...waterParts(F, objects), skyPart(F), sprayPart(F), ...lampParts(F, snowPart(F)), underRays(F, objects)].filter(Boolean);
}
/* Part p by the program with the light of the lamps (waterLit, js/scene/programs.js) */
const litPart = (F, p) => ({ ...p, prog: waterLit.get(p.prog), uni: { ...p.uni, ...lampUni(F) } });
/* What stands in the water, the floor, the objects of the host or the particles, part p: with the light of the lamps while some lamp can be seen there at all (js/scene/lamps.js). The wire mode has no light. In the first frame the pipeline of the other program of the two is built too */
function lampParts(F, p){
  if (!p || !waterLit) return [p];
  const lit = !p.scissor && !F.wire && lampsNear(F);
  if (!F.warm) return [lit ? litPart(F, p) : p];
  const both = [p, litPart(F, p)];
  return [both[lit ? 1 : 0], { ...both[lit ? 0 : 1], scissor: WARM }];
}

/* Floor: above water — mesh only in wire mode (in normal mode the water shader computes the floor colour), and only when the frame looks for the floor at all (floorLost);
   underwater the floor is seen directly, drawn also in normal mode, from pieces that stand still in the world (js/scene/floormesh.js) */
function floorPart(F){
  const { v, env, wire, warm, under, nearSurf } = F, eye = v.eye;
  const floorOn = F.uni.uBottom && (wire || under || nearSurf);
  const sand = floorSand(F.uni.uBottom && env.floor.look);   /* made with the floor, in the air too: at the first dive it would be a hitch */
  if (!floorOn && !warm) return null;
  const draws = floorOn ? floorPieces(v, env.floor.look, floorSpan(env), under || nearSurf ? F.range : FL_RANGE_DRY)
                        : [{ mesh: floorKit({ heads: false })[0][0], uni: { uPiece: [eye[0], eye[2]] } }];
  return { name: 'floor', prog: progFloor, state: { depth: true }, scissor: floorOn ? null : WARM, wire, draws,
    tex: { uWaves: ocean.waves, uWaterline: wlTex,   /* wave slopes: they are used to compute the light on the floor */
           uFloorA: F.floorTex[0], uFloorB: F.floorTex[1], uCloudTex: cloudTex, uShaft: F.shaftTex, uNoiseT: noiseTex, ...sand.tex },
    uni: { ...F.uni, ...sand.uni, uVP: GPU.m4(F.VP), uCam: eye, uWire: wire ? 1 : 0 } };
}

/* Water */
/* Slope variance beyond the waves of the FFT (waterParts, below); what a pixel or a cell does not show of the waves is asked at LOST_K of its long side */
/* The sum of the slopes is measured (Cox and Munk 1954: 0.003 + 0.00512·U; the photographs of the ripples bear it out to 16 m/s, RIP_CM). What the FFT waves and the ripples have less than that belongs mostly
   to waves of 1–5 m: it stays in the roughness, so the path of the sun has its width. With the FFT waves steep enough by themselves the ripples stay whole */
const RIP_CM = 16;
function rippleRest(P){ return Math.max(0.003 + 0.00512 * Math.min(P.U, RIP_CM) - ocean.slopeVar, ripSum(P.U, P.F) + ripFine(P.U)); }
const LOST_K = gpu.formats[mipRGBAKey].aniso ? 0.5 : 1;
/* Brightness of a white matte object in the light of the frame: just under the surface, and in the air turned to the sun or the moon */
function whites(env){
  const k = env.sky, sy = Math.max(env.sun[1], 0);
  return { uWhiteW: env.edUp.map(v => v / Math.PI), uWhiteA: env.edSky.map((v, i) => (v + (k.sunE[i] - k.sunB[i]) * sy + k.sunB[i]) / Math.PI) };
}
/* Water patches are only in waters with particles; over a map of heights there may be silt also where the camera has none. Bubbles under a breaker: backscattering of a fresh cloud, 1/m (grows with Hs: 0.02 at 2 m, 0.05 at 4 m, up to 0.15 in a storm), depth of the lower
   layer, m, slight stretch along the wind, unevenness ("Foam breakup") */
const massOn = env => Math.max(...env.waterBp) > 0 || (env.floor.map && siltAt(env.siltWaves, env.floorDepth + env.floorDrop) > 0) ? 1 : 0;   /* over a map: silt over the highest ground that the water counts it for */
const bubbles = P => [0.15 * ocean.hsWind * ocean.hsWind / (ocean.hsWind * ocean.hsWind + 30) * Math.min(ocean.foamAmt, 1.5), Math.min(0.9 + 0.15 * ocean.hsWind, 3), 1 + 0.25 * Math.min(P.U / 60, 1), 0.6 + 0.8 * P.foamBreakup];
/* The large waves far away (scene/nodes.frag): length of the main ones, m; how much of their height is kept, by the height of the sea (by eye) */
const farKeep = () => smooth(2.5, 6, ocean.hs);
const farWave = P => { const w = P.swell > ocean.hsWind ? 2 * Math.PI / P.swellT : peakOmega(P.U, P.F); return [2 * Math.PI * G / (w * w), farKeep()]; };
function waterParts(F, objects){
  if (!F.sees) return [];   /* waterSeen */
  const through = !!objects && objects.plan.water, mirrored = through && objects.plan.looks.some(l => l.reflected > 0), pic = F.ground || (through ? objects : null);   /* mirrored — some object may be seen in the surface */
  const { v, env, P, time, wire, radFp, camSurfY } = F, { eye, th, H } = v, hs = ocean.hs, hsW = ocean.hsWind;
  /* Foam breakup b (0..1), smooth mappings; at b = 0.5 — the previous numbers exactly:
     age threshold x 2^(2b-1) (0.5 / 1 / 2): with larger b foam "ages" at higher density;
     lace gap threshold x 2^(1.2(b-0.5)) (0.66 / 1 / 1.52): with larger b holes grow faster;
     gaps (lace and burst bubbles) x smoothstep(0, 0.5, b): at b = 0 there are none at all, from 0.5 — full. */
  const bu = P.foamBreakup;
  const glD = world.drift.map(x => x / GLINT_CELL_JS), glDi = glD.map(Math.floor), glDf = [glD[0] - glDi[0], glD[1] - glDi[1]];
  const glT = time * GLINT_HZ_JS, glTi = Math.floor(glT), glTf = glT - glTi;
  const ripR = rippleRest(P);
  const part = (prog, scissor) => ({ name: 'water', prog, scissor, state: { blend: 'alpha', depth: true },
    tex: { uNodeP: nodeTex[0], uNodeR: nodeTex[1], uNodeT: nodeTex[2], uNodeO: through ? mirrorFB.tex[0] : nodeTex[2], 
           uWaves: ocean.waves, uHeights: ocean.heights, uFoamTex: ocean.foam,
           uSkyMap: skyMapTex,
           uJac: ocean.jac,   /* smoothed Jacobian: breaking (frame) and the direction of the breaking shift; 4th channel — the breaking mask */
           uWaterline: wlTex, uFloorA: F.floorTex[0], uFloorB: F.floorTex[1], uNoiseT: noiseTex, uRipM: ripTex, uShaft: F.shaftTex, uPicA: pic ? pic.picA : cloudTex, uPicB: through && objects.picB || cloudTex },
    uni: Object.assign({}, F.uni, {
      uObjOn: through ? 1 : 0, uShaftP: 0, uSeen: sightRays(env, P, time),
      uGround: F.ground ? 1 : 0, uObjP: pic ? [...pic.panel, 2 * F.views.wide[1] / pic.panel[1]] : [1, 1, 1], uBendH: F.views.refracted.bend,
      /* always, also without objects: an engine takes the list of the uniforms from the first frame of a material */
      uVPa: GPU.m4(F.views.refracted.VP), uVPb: GPU.m4(F.views.reflected.VP), uEyeB: F.views.reflected.eye,
      uSunB: env.sky.sunB, uSunW: env.sky.lightW, uSkyAnti: env.sky.hor, uLsea: env.lsea,   /* per-frame constants (scene/env.js) */
      uVP: GPU.m4(F.VP), uTexN: ocean.N, uFoamN: ocean.foamN, uPixAng: 2 * th / H,
      uFoamK: P.foam > 0 && ocean.foams ? 1 : 0,   /* 0 — no foam at all (including at the shore) */
      uHs: hs, uHsW: hsW, uWindD: [Math.cos(P.wind), Math.sin(P.wind)], uOver: [1 / (0.5 * hs + 0.3), 1 / (0.25 * hsW + 0.2), 1 / (0.96 * RAD_RMAX), 1 / (2 - P.glowFrom)],
      uJT: ocean.jT,   /* breaking threshold — the same as for foam birth */
      uBub: bubbles(P),
      uFoamAmt: ocean.foamAmt,   /* "Foam" slider: gain of the displayed density */
      uGlow: [3 * P.glow, P.glowFrom],   /* crest glow: strength (3 at the slider's 1 — by eye); height it starts from */
      uBreak: P.brk, uTex: P.ftex,
      uMassOn: massOn(env),
      uAgeK: Math.pow(2, 2 * bu - 1), uLaceK: Math.pow(2, 1.2 * (bu - 0.5)), uHoleOn: smooth(0, 0.5, bu),
      uBio: env.bio, uBioC: env.bioC, uBioD: env.bioD, uBioS: [env.bioS, 2.5 * env.bioK, env.bioBig],
      /* The flash fades in ~0.5 s and the trail in ~1.5 s, whatever the life of the foam: powers of the fields of the foam and of the bubbles (uDecay, uBubK, ocean/simulate.js); 1 / foam of a fresh breaker */
      uBioT: [Math.min(Math.max(2 / P.foamDecay, 1), 8), Math.min(Math.max((1.5 + 2.5 * (1 - Math.exp(-hsW / 18))) / (1.5 * P.foamDecay), 1), 6), 1 / Math.max(1, P.brk * Math.pow(2, 2 - 2 * P.foamBreakup))],
      uRipCap: ripCap ? ripFineK : 0, uRipL: GPU.v4a(ripL), uRipB: GPU.v4a(ripB),
      uGlintDi: GPU.iv2(glDi), uGlintDf: glDf, uGlintTi: GPU.i(glTi), uGlintTf: glTf,
      uAniso: GPU_ANISO, uSoftEdge: 1 / (0.006 - 0.0045 * farKeep()), uRipGrain: 0.2 * (1 - smooth(11, 20, P.U)),
      /* a pixel seen at a grazing angle is long in depth. The anisotropic filter keeps the waves that run across the view: for a spectrum equal per octave and in
         direction that is exactly one octave more than its long side allows */
      uLostK: LOST_K,
      uRipR: ripR,
      uPatPos: world.pat,
      uGust: [...world.gust, 2.8 - 1.2 * smooth(4, 14, P.U)],   /* gusts: shift, m; contrast — strongest in light wind (watersurface.glsl, gustK) */
      uGlint: P.glint,   /* "Sun glitter" slider: share of glints, 0 — none at all */
      uRipAmp: Math.sqrt(ripSum(P.U, P.F) / 8), uShape: [rippleRide(P.U), 0.8 / Math.max(ocean.crest3, 1e-4)], uRipFar: [ripR - ripSum(P.U, P.F) - ripFine(P.U), ripFine(P.U)],
      uLostVar: GPU.fv(ocean.lostVar),
      uCam: eye, uPxS: [2 / v.W, 2 / v.H],
      uCamAbove: Math.max(eye[1] - camSurfY, 0),   /* camera height above the water under it (probe): near end of the haze layer */
    }, radUniforms(radFp)),
    mesh: radMeshOf(radFp.grid), wire });

  if (wire) return [part(progWaterWire, null)];
  /* From the water by the triangles, from the air over the screen; with the lens in the surface both, each its own side. The program with the light of the lamps (js/scene/programs.js) takes the whole of its side in place of
     the usual one while some lamp may be seen there; at the surface itself the water seen from the air counts too, where the sight goes farther */
  const lit = p => litPart(F, p), shines = !!waterLit && F.lamps.length > 0, night = env.bio > 0;
  const full = night ? progWaterGlow : progWater, bare = !waterLit ? full : night ? progWaterGlowBare : progWaterBare, fromUnder = waterLit && !through ? progWaterBelowBare : progWaterBelow;   /* full — with the search for objects */
  if (F.under || F.nearSurf){
    const sides = [part(fromUnder, null), ...(F.nearSurf ? [waterOnScreen(F, part(mirrored ? full : bare, null), false, false)] : [])];
    return shines && (lampsNear(F, lampFar) || (F.nearSurf && lampsInFrame(F))) ? sides.map(lit) : sides;
  }
  const below = part(progWaterBelow, F.warm ? WARM : null), marks = shines && lampsInFrame(F), usual = waterOnScreen(F, part(bare, null), marks, mirrored);
  /* the pipelines of the view from below, of the night and of the lamps are built at load, not at the first dive, the first dusk or the first flash */
  const both = [progWater, progWaterGlow].map(prog => ({ ...usual, prog, scissor: WARM })), light = waterLit ? [progWaterBare, progWaterGlowBare].map(prog => ({ ...usual, prog, scissor: WARM })) : [];
  const warm = !F.warm ? [] : [below, ...(waterLit ? [part(progWaterBelowBare, WARM)] : []), ...[...both, ...light].filter(q => q.prog !== bare), ...(waterLit ? [below, ...both].map(lit) : [])];
  /* all over the whole screen: each leaves the cells of the others at once (fromMesh, scene/water.frag) */
  return [...warm, ...(marks ? [lit(usual)] : []), ...(mirrored ? [{ ...usual, prog: full }] : []), usual];
}
/* The water as one pass over the screen. Before it: the mesh into waterPlace, by the light shaders of water.vert — column, row and triangle of the pixel, 4 bytes; the nodes in one texture of five panels, for the
   water shader has no free samplers: place, rest point, metres between which an object may be met, haze and floor, plankton. marks — some lamp may be seen in the frame: the nodes where its light is get marks (scene/lampmark.frag), and
   by them the pixels are shared between the two programs of the water. A page without lamps knows nothing of them */
/* The foam is drawn before the water too, over the screen: a pixel that has none leaves before anything of the waves is counted (scene/waterfoam.frag); 4 bytes a pixel. In the same texture, in a strip of
   a sixteenth over the frame, stand the bubbles under the water, a point for 4 × 4 pixels (scene/waterbubbles.frag) */
let waterPlace = null, waterNodes = null, waterFoam = null;
/* things — the cells that may mirror an object are marked too, for the program that looks for them (scene/mirror.frag) */
function waterOnScreen(F, p, marks, things){
  const { W, H } = F.v, { uGrid } = p.uni, t = p.tex, nW = uGrid[0] + 1, nH = uGrid[1] + 1;   /* only as large as the mesh is now */
  if (!waterPlace || waterPlace.w !== W || waterPlace.h !== H){
    if (waterPlace){ gpuFree(waterFoam); gpuFree(waterPlace); }
    waterPlace = gpuTargetWords(W, H);
    const bw = W + 3 >> 2, bh = H + 3 >> 2;
    waterFoam = gpuTargetBits(4 * bw, H + (bh + 3 >> 2));
  }
  if (!waterNodes || waterNodes.w !== 5 * nodeFB.w || waterNodes.h !== nodeFB.h){
    if (waterNodes) gpuFree(waterNodes);
    waterNodes = gpuTarget([gpuTex('rgba32f', { filter: 'nearest', size: [5 * nodeFB.w, nodeFB.h], clamp: true })], 5 * nodeFB.w, nodeFB.h);
  }
  gpuPass({ prog: progWaterNodes, target: waterNodes, viewport: [0, 0, (F.env.plkQ[2] > 0 ? 5 : 4) * nW, nH],
    tex: { uNodeP: t.uNodeP, uNodeR: t.uNodeR, uNodeT: t.uNodeT, uNodeO: t.uNodeO, uSkyMap: t.uSkyMap, uNoiseT: noiseTex }, uni: { ...F.uni, uNodesW: nW, uGrid, uCam: p.uni.uCam, uObjOn: p.uni.uObjOn, uBottom: p.uni.uBottom, uSun: p.uni.uSun } });
  const u = p.uni, uMarks = lampFB ? { uMarks: (marks ? 1 : 0) + (things ? 2 : 0) } : {};
  if (marks || (lampFB && F.warm)) gpuPass({ prog: progLampMark, target: lampFB, viewport: [0, 0, nW, nH], tex: { uNodeP: t.uNodeP, uNodeS: nodeTex[3], uNodeO: t.uNodeO, ...wmRead },
    uni: { ...lampUni(F), uCam: u.uCam, uGrid, uObjOn: u.uObjOn, uBottom: u.uBottom, uKdT: u.uKdT, uEdUp: u.uEdUp, uFloorC: F.env.floorMean, uFloorSpan: [...floorSpan(F.env), F.env.floor.map ? 1 : 0] } });
  gpuClear(waterPlace, [0, 0, 0, 0], true);
  gpuPass({ prog: F.nearSurf ? progWaterPlaceNear : progWaterPlace, target: waterPlace, mesh: p.mesh, state: { depth: true }, tex: { uNodeP: t.uNodeP, uNodeR: t.uNodeR, uFoamTex: t.uFoamTex, uJac: t.uJac, uNodeO: t.uNodeO, ...(lampFB ? { uMarkT: lampFB.tex[0] } : {}), ...(F.nearSurf ? { uWaterline: t.uWaterline } : {}) },
    uni: { uVP: u.uVP, uGrid, uSeek: [F.P.foam > 0 && ocean.foams ? u.uFoamAmt : 0, F.P.brk, ocean.foamN, ocean.breakLow], ...uMarks, ...(F.nearSurf ? { uCamF: u.uCamF, uCamR: u.uCamR, uCamU: u.uCamU, uNearSurf: 1, uPxS: u.uPxS } : {}) } });
  const tex = { ...t, uPlace: waterPlace.tex[0], uNodes: waterNodes.tex[0], uFoamDrawn: waterFoam.tex[0] };
  if ((F.P.foam > 0 && ocean.foams) || F.warm){
    const read = { uPlace: tex.uPlace, uNodes: tex.uNodes, uNoiseT: noiseTex, uRipM: t.uRipM, uWaves: t.uWaves, uHeights: t.uHeights, uJac: t.uJac, uFoamTex: t.uFoamTex };
    const uni = { ...u, uBrkLow: ocean.breakLow, uMarks: 0, uNodesW: nW, uJacMip: jacNrmU };
    gpuPass({ prog: progWaterFoam, target: waterFoam, viewport: [0, 0, W, H], tex: read, uni });
    if (u.uBub[0] > 0 || F.warm) gpuPass({ prog: progWaterBubbles, target: waterFoam, viewport: [0, H, waterFoam.w, waterFoam.h - H], tex: read, uni });
  }
  for (const n of ['uNodeP', 'uNodeR', 'uNodeT', 'uNodeO', 'uWaterline', 'uNoiseT']) delete tex[n];
  return { ...p, mesh: undefined, tex, uni: { ...p.uni, ...uMarks, uNodesW: nW } };
}

/* Sky — after water and floor: drawn only where nothing is drawn (depth after clear is 1).
   The depth range [1, 1] puts every sky fragment on the far plane, LEQUAL passes it only over the cleared
   depth; depth writing is off. The sky is no longer painted over by water in vain. */
function skyPart(F){
  if (F.wire) return null;
  const { v, env } = F;
  return { name: 'sky', prog: progSky, state: { depth: true, depthMask: false, depthRange: [1, 1] },
    tex: { uWaterline: wlTex, uCloudTex: cloudTex, uShaft: F.shaftTex },
    uni: { ...F.uni, uF: v.Fw, uR: F.camR, uU: F.camU, uCam: v.eye, uPixAng: 2 * v.th / v.H,
      uMoon: env.sky.moon, uMoonAx: env.sky.moonAx, uMoonC: env.sky.moonC, uMoonPh: env.sky.moonPh, uMoonQ: env.sky.moonQ, uMoonG: env.sky.moonG,
      uStarK: env.sky.stars, uEqX: env.sky.eq[0], uEqY: env.sky.eq[1], uEqZ: env.sky.eq[2] } };
}
/* Spray fog over the frame, premultiplied alpha */
function sprayPart(F){
  return F.spray ? { name: 'spray', prog: progFogComp, state: { blend: 'premul', depthMask: false }, tex: { uFog: fogFB.tex[0] }, ...(host.engine ? { rects: [F.sprayAt] } : {}) } : null;
}
/* Particles in the water around the camera (js/scene/underwater.js) */
function snowPart(F){ return F.wet || F.warm ? underSnow(F.uw, F.env, F.P) : null; }

/* The whole frame by our own means: target null — the canvas */
function sceneDraw(F, target = null){
  const { W, H } = F.v, viewport = [0, 0, W, H];
  frameTarget(W, H);
  gpuClear(frameFB, F.wire ? [0.02, 0.03, 0.05, 1] : [0, 0, 0, 1], true);
  const parts = sceneParts(F, null, groundDraw(F)), soft = softOn(F), late = p => soft && SOFT_LATE.includes(p.name);
  for (const p of parts) if (!late(p)) gpuPass({ ...p, target: frameFB, viewport });
  if (soft) softDraw(F, frameFB);   /* the outlines of far things in the water (js/scene/soften.js) */
  if (!F.wet) softDrop();
  for (const p of parts) if (late(p)) gpuPass({ ...p, target: frameFB, viewport });
  /* edge smoothing of the finished frame, onto the canvas */
  gpuPass({ prog: progAA, target, viewport, tex: { uFrame: frameFB.tex[0], uDepthT: frameFB.depth }, uni: { uAll: F.wire ? 1 : 0, uHue: F.env.hue } });
  if (F.P.debug){ const d = debugPart(F); gpuDraw({ ...d.part, target, viewport }); F.names = d.names; }   /* js/scene/debug.js */
  gpuEndFrame();
  return F;
}
