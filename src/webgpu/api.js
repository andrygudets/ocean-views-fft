/* What createOceanSteps returns: the whole of the ocean for a host. Nothing else of the core is seen from outside. The parts that are the same as in the WebGL page are described in webgl/api.js */
await gpuBuilt();
const API = {
  scene: sceneOf, lacks: sceneLacks, most: seaMost, params: (D, view) => frameParams(D, view),   /* view — { wire, bare }: the wire mode; nothing that grows up from the floor is shown (common/ocean/settings.js) */
  scenes: sceneList(), places: placesOf,
  sky(D){
    const c = placeMoon(celestial(D.place.lat, D.place.doy, D.time.day, D.time.hour), { mode: D.sky.moon, h: D.sky.moonH, lit: D.sky.moonPh });
    return { sun: c.sun, moon: c.moon, lit: moonLit(c) };
  },
  place: worldPlace, origin: world,
  restart(){ simRestart(); worldRestart(); planktonRestart(); eyes.k = 0; },
  get hs(){ return hs; },
  told,   /* of the camera, some frames late (webgpu/scene/frame.js) */
  /* For the objects of a host (common/objects/). medium — what is around a body: heights of the water and of the floor at any points, some frames late, the current, the wind; reach(size) — how far a thing of so many metres may be seen at all; seenDeep — deeper than so many metres
     nothing on the floor is noticed; soft — by how much the water blurs what is far in it: rate, 1/m, most; through — the same for an eye in the air */
  medium: { water: waterProbe, floor: floorProbe, point: () => new WaterPoint(), current: currentAt, orbits: orbitsAt, wind: windAt, airRho: AIR_RHO, gravity: G },
  wakes: flowSet,   /* the waves of the bodies: on — all of them, show — lines where they are counted, now — the numbers of the one whose water is counted (webgpu/scene/flow.js); only this kind of the ocean has them */
  bodies: bodyNew,   /* a body that the card moves (webgpu/scene/bodies.js) */
  things: thingsApi, light: lightNow, pictureEnd: RAD_RMAX, lampsMax: LAMPS_MAX, tile: tileNew, dropTile: gpuDrop,
  reach: size => envNow ? Math.min(told.deep > 0 ? underRange(envNow) : Math.sqrt(size * Math.max(told.eye[1] + troughs(), 2) / pixelNow), RAD_RMAX) : 0,
  get seenDeep(){ return sightDeepest; },
  soft: { get rate(){ return envNow && told.deep > -0.5 ? 0.785 * (envNow.waterBp[1] + envNow.plkBp[1]) : 0; }, most: 6, through: 1 },
  set feet(list){ floorFeet = list; },   /* places on the floor with dead coral around them, up to 24: [{ at — [x, z], axis — [cos, −sin] of the turn, half — [a, b], k — 0…1, how much of it }], world, m (common/objects/stage.js) */
  set step(f){ hostStep = f; },   /* f(P, time) — before every frame: the host moves its objects and returns its lamps, { at, color, power, peak, reach, of } each (common/scene/lamps.js) */
  draw: frameDraw,
  get waits(){ return gpuWaits(); },   /* some program is still being built: what it draws comes in a later frame, on pause too */
  get triangles(){ return { ...splitTold, floor: floorViews.map(v => v.told) }; },   /* some frames late. Of the surface of the water: all that came up, those that stay; floor — of the floor itself and of its picture for the water, as they last were */
  free: gpuFreeAll,
};
