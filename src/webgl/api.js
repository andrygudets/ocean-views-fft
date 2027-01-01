/* What createOcean returns: the whole of the ocean for a host. Nothing else of the core is seen from outside. */
const API = {
  /* scene(d) — complete description of a scene, new and free to edit: d — its name or a description of the host's own, { from: 'carib', air: { wind: 20 }, floor: null } (common/ocean/scenes.js),
     null — the scene has none of it: there stand the values that switch it off, and lacks(D, part, field) says true, for the field and for every field of an absent part.
     params(D, view) — frame parameters P of a description D, view — { wire, debug, debugBig } (common/ocean/settings.js). P goes to every call below */
  scene: sceneOf, lacks: sceneLacks, most: seaMost, params: frameParams,
  scenes: sceneList(),   /* the scenes to choose from, in the order of the list: [{ name, title: [en, ru] }]; those that only serve as a base for others are not here */
  places: placesOf,      /* (D) — the named places of its floor, worth a visit: [{ at: [x, z], m, title: [en, ru] }] */
  floors: Object.keys(FLOORS),   /* names of the floors in the page, for floor.kind of a description of the host's own: those that its scenes name (src/floors) */
  /* Sun and moon of a description D: unit directions, lit — lit share of the moon */
  sky(D){
    const c = placeMoon(celestial(D.place.lat, D.place.doy, D.time.day, D.time.hour), { mode: D.sky.moon, h: D.sky.moonH, lit: D.sky.moonPh });
    return { sun: c.sun, moon: c.moon, lit: moonLit(c) };
  },

  /* Place in the world (common/scene/world.js): the point the camera is tied to, m, and its velocity, m/s. Local coordinates, in which the camera and everything
     drawn stand, are world minus origin; the origin moves by whole kilometres */
  place: worldPlace,
  origin: world,   /* ox, oz */

  /* One step: time, s, dt, s, at — rest point of the boat [x, z], cam — the camera [x, y, z], both local; still — the world stands, only the probes go on; dtCam — s, time of the camera, that goes on
     while the world stands: the eyes get used to the light in it */
  update(time, dt, P, at, cam, still, dtCam = dt){
    gpuClock.start(!!P.debug);
    gpuReadsNext();
    env = sceneEnv(P, time, ocean.camSurfY - cam[1], dtCam);   /* before the simulation step: the floor drop uses the Hs of the previous frame */
    ocean.update(time, dt, P, at, cam, still);
    probesAsk(P, time);
    groundStep(P, time);
  },
  /* Another scene begins as if the ocean had just been made: no foam, bubbles, spray or its plumes are left, nothing has drifted yet, the eyes are used to the light at once. Between two frames */
  restart(){ simRestart(); worldRestart(); planktonRestart(); eyes.k = 0; },
  takeSample: ocean.takeSample,
  get eyesHue(){ return eyes.hue; },   /* and by how much more of each channel: they get used to the colour of the water too */
  get eyes(){ return eyes.k; },   /* how much brighter than in the air by day the eyes see now (common/scene/env.js) */
  get hs(){ return ocean.hs; },   /* significant wave height, m */
  /* The lowest height a camera may have at the local point (x, z), m */
  floorLimit: (P, x, z) => P.bottom ? -P.depth + floorUnder(x, z, P.floor) + FLOOR_CLEAR : -Infinity,

  /* The medium: what surrounds a body, for the physics of the objects of a host (common/ocean/medium.js, heights.js). The density of the water, kg/m³, is P.rho.
     water(n), floor(n) — a probe for up to n points, the heights there: at(points) — [[x, z], …], world, m, where to ask from now on, [] — nowhere; read() — the newest answer
     { time, points, y, sx, sz } or null: heights, m, and slopes at the points of the very list that was given to at(), so a new question takes a new list;
     clear() — forget everything, an answer on its way too, and ask nowhere until the next at(); free() — not needed any more.
     A probe makes no calls to the graphics card: update asks for all of them at once and hands out the answers, 1–3 frames old. The water is asked about in every frame; the floor answers
     at the next read(), while it is on. There may be any number of probes.
     point() — the water at one moving body between those answers, for anything that floats: height, slopes and velocity of the water now (common/ocean/waterpoint.js).
     current(P, depth) — [vx, vz], m/s, at depth m under the surface: the drift by the wind and the own current of the sea together;
     orbits(P) — how the motion of the water by the waves falls with the depth, for the long and for the short ones (common/ocean/medium.js);
     wind(P) — [vx, vz], m/s; airRho — density of the air, kg/m³; gravity — m/s² */
  medium: { water: waterProbe, floor: floorProbe, point: () => new WaterPoint(), current: currentAt, orbits: orbitsAt, wind: windAt, airRho: AIR_RHO, gravity: G },

  /* The frame. view — the camera by the matrices of the host. draw — all by our own means. Or: prepare returns the frame F, parts(F) — descriptions of its parts
     (webgl/scene/render.js), which the host draws itself. lamps — sources of light of the host besides the sun and the moon: [{ at, color, power, peak, reach, of }], at — [x, y, z], world, m;
     color — [r, g, b], linear; power — the irradiance at 1 m, in the units of light() below: at d metres it is power/d²; peak — its power at full brightness, power when not given: a lamp that flashes
     gives it and stays in the list while it is dark, with power 0, so that a flash does not switch on and off what is seen in its light; reach — 0…1, 1 when not given: how far its light goes. The rule: 1 — to the
     distance where it adds 2/255 to the colour on the screen of a white matte surface facing it, 0 — it lights nothing around it and costs nothing; of — the object a lamp is known by from frame to
     frame, the lamp itself when not given. F.lamps — those of them that light something in this frame, with their range (common/scene/lamps.js): by it the host lights its own objects, and the core
     the surface of the sea, seen from above and from below. F.sources — the same lamps at full brightness, those that are dark now too: only for the question whether something is seen */
  view: sceneView,
  lampsMax: LAMPS_MAX,   /* how many lamps at most stand in F.lamps */
  prepare: (view, P, time, lamps = []) => scenePrepare(view, env, P, time, lamps),
  /* Deeper than this under the water nothing on the floor is seen from where the eye is, m: the host makes nothing there */
  get seenDeep(){ return thingsDeep; },
  pictureEnd: RAD_RMAX,   /* so far from the eye the picture ends, m: nothing is drawn beyond */
  parts: sceneParts,      /* (F, objects) — what is laid over the solid things: the water, the sky, the spray. objects — { color, depth }: what the host has drawn itself of its own objects, as the camera sees them; null — nothing */
  /* The things of the sea and the floor, which the ocean draws itself (webgl/scene/things.js, ground.js), in this order, after prepare: planSolids(F, own) — what of them is seen, own — the objects that the host draws with its own materials (planObjects
     in webgl/scene/objects.js tells what an item is), first in F.solids.plan; drawPictures(F, { a, b }) — the pictures that the water looks into, F.pics; drawSolids(F, target) — into the frame, before all parts. The targets of the host are bound(w, h), asked for while they are bound */
  planSolids: solidsPrepare, drawPictures: picturesDraw, drawSolids: solidsDraw, bound: gpuTargetBound,
  things: thingsApi,      /* the forms and the things of the sea, for common/objects/ */
  set feet(list){ floorFeet = list; },   /* places on the floor with dead coral around them, up to 24: [{ at — [x, z], axis — [cos, −sin] of the turn, half — [a, b], k — 0…1, how much of it }], world, m (common/objects/stage.js) */
  /* The sides of the pictures of what lies in the water and is mirrored in it (webgl/scene/ground.js) */
  pictureSize,
  /* webgl/scene/objects.js. nearObject(F, box, keep, size) — may anything in the box { lo, hi }, local coordinates, be seen and noticed; keep — it holds something that gives light: only the camera is asked about; size — when it is a group of separate
     things: the square of the greatest extent of the largest one, m² */
  /* reach(size) — so far from the eye a thing of size m in the water takes a pixel, m: farther it need not be made */
  nearObject: objectNear, reach: objectsReach, objectRests,
  tile: gpuTile, dropTile: t => gpuDrop('Texture', t),   /* (data, n, layers, grazing) — a texture that never changes, compressed (webgl/engine/pack.js): a sampler2DArray of two channels */
  bend: BEND,             /* GLSL: vec3 oceanBend(vec3 v, float h), where the objects of the picture for the refracted rays are drawn (common/bend.glsl) */
  /* The outlines of far things seen from the water (webgl/scene/soften.js), for a host that draws itself: on(F); late — names of the parts that are drawn after it; steps — in this order; size(step, W, H); part(F, step, textures) */
  objectsPart,   /* (F, { plan: { rect }, color, depth }) — the solid objects of the host as a part of the frame: for its first use, before the first dive */
  soft: { get rate(){ return softRate; }, most: SOFT_COARSE, get through(){ return throughCoarse; },   /* fine detail of a thing s metres away keeps exp(−rate·s) of its contrast: a texture of it may be read so many times coarser, up to most; for an eye in the air, that sees it through the waves, — through times coarser */
    on: softOn, late: SOFT_LATE, steps: SOFT_STEPS, size: softSize, part: softPart },
  mist: { tex: mistTex, n: MIST_N, cells: mistCells },   /* the noise in space, a texture in space of n³ bytes, and what lies in it: for an engine that cannot take such a texture from outside */
  edges: progAA.src,   /* shaders of the last pass, which smooths the edges of the finished frame (scene/aa.frag) */
  draw(view, P, time, lamps = [], target = null){ return sceneDraw(scenePrepare(view, env, P, time, lamps), target); },   /* returns F; F.names — names of the pictures of the debug view (P.debug) */
  debug: debugPart,       /* (F, objects) — the same for a host that draws itself: { part, names } (webgl/scene/debug.js) */
  clock: gpuClock,        /* time of the passes: a host that draws itself puts its drawing between begin(name) and end() (webgl/engine/gpu.js) */

  /* Light on the objects of a host for the frame, in the units of the shaders (irradiance, a matte surface gives albedo·E/π): dir — unit direction to the sun or the moon,
     direct — its beam; sky, water — irradiance from above and from below */
  light(){
    return lightOf(env);
  },

  get triangles(){ return { floor: floorViews.map(m => m.n) }; },   /* of the floor itself and of its picture for the water, as they last were */

  /* What the graphics card can do and what was picked */
  gpu: { ...gpu, used: { disp: dispKey, norm: mipRGBAKey, foam: foamKey, spray: sprayKey, plume: plumeKey, plumeEnc, plumeManual } },

  /* The ocean is not needed any more: all that it has made on the graphics card is deleted (webgl/engine/textures.js). After that none of its functions may be called. The context stays, its state is the
     business of the host */
  free: gpuFreeAll,
};
let env = null;   /* environment of the frame (common/scene/env.js) */
