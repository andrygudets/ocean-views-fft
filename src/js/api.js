/* What createOcean returns: the whole of the ocean for a host. Nothing else of the core is seen from outside. */
const API = {
  /* Settings (js/ocean/settings.js): the seas, the settings of a sea, and frame parameters P made of settings. P goes to every call below */
  seas: SEAS, settingsFor, params: frameParams, chlorophyll: chlOf,
  /* Sun and moon for settings S: unit directions, lit — lit share of the moon */
  sky(S){
    const s = SEAS[S.sea], c = placeMoon(celestial(s.lat, s.doy, S.day, S.hour), { mode: S.moon, h: S.moonH, lit: S.moonPh });
    return { sun: c.sun, moon: c.moon, lit: moonLit(c) };
  },

  /* Place in the world (js/scene/world.js): the point the camera is tied to, m, and its velocity, m/s. Local coordinates, in which the camera and everything
     drawn stand, are world minus origin; the origin moves by whole kilometres */
  place: worldPlace,
  origin: world,   /* ox, oz */

  /* One step: time, s, dt, s, at — rest point of the boat [x, z], cam — the camera [x, y, z], both local; still — the world stands, only the probes go on */
  update(time, dt, P, at, cam, still){
    gpuClock.start(!!P.debug);
    env = sceneEnv(P, time);   /* before the simulation step: the floor drop uses the Hs of the previous frame */
    ocean.update(time, dt, P, at, cam, still);
  },
  takeSample: ocean.takeSample,
  get hs(){ return ocean.hs; },   /* significant wave height, m */
  /* The lowest height a camera may have at the local point (x, z), m */
  floorLimit: (P, x, z) => P.bottom ? -P.depth + floorUnder(x, z, SEAS[P.sea].floor) + FLOOR_CLEAR : -Infinity,

  /* Height of the water, or of the floor while it is on, at any points of the world, up to 64 per query (js/ocean/heights.js) */
  heightQuery, floorQuery,

  /* The frame. view — the camera by the matrices of the host. draw — all by our own means. Or: prepare returns the frame F, parts(F) — descriptions of its parts
     (js/scene/render.js), which the host draws itself */
  view: sceneView,
  prepare: (view, P, time) => scenePrepare(view, env, P, time),
  parts: sceneParts,      /* (F, objects) — with solid objects of the host among them */
  nearObject: objectNear, planObjects: objectsPlan, tileObjects: objectsTile, packObjects: objectsPack,   /* js/scene/objects.js */
  bend: BEND,             /* GLSL: vec3 oceanBend(vec3 v, float h), where the objects of the picture for the refracted rays are drawn (common/bend.glsl) */
  edges: progAA.src,   /* shaders of the last pass, which smooths the edges of the finished frame (scene/aa.frag) */
  draw(view, P, time, target = null){ return sceneDraw(scenePrepare(view, env, P, time), target); },   /* returns F; F.names — names of the pictures of the debug view (P.debug) */
  debug: debugPart,       /* (F, objects) — the same for a host that draws itself: { part, names } (js/scene/debug.js) */
  clock: gpuClock,        /* time of the passes: a host that draws itself puts its drawing between begin(name) and end() (js/engine/gpu.js) */

  /* Light on the objects of a host for the frame, in the units of the shaders (irradiance, a matte surface gives albedo·E/π): dir — unit direction to the sun or the moon,
     direct — its beam; sky, water — irradiance from above and from below */
  light(){
    const k = env.sky, sy = Math.max(env.sun[1], 0), sky = env.edSky.map((v, i) => v + (k.sunE[i] - k.sunB[i]) * sy);
    return { dir: env.sun, direct: k.sunB, sky, water: env.lsea.map((v, i) => Math.PI * v + 0.05 * sky[i]
      + (env.bottom ? 0.7 * FLOOR_ALB[env.sea.floor][i] * env.edUp[i] * Math.exp(-2 * env.kdT[i] * (env.floorDepth + env.floorDrop)) : 0)) };   /* a shallow floor lights from below */
  },

  /* What the graphics card can do and what was picked */
  gpu: { ...gpu, used: { disp: dispKey, norm: mipRGBAKey, foam: foamKey, spray: sprayKey, plume: plumeKey, plumeEnc, plumeManual } },
};
let env = null;   /* environment of the frame (js/scene/env.js) */
