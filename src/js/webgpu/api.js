/* What createOceanSteps returns: the whole of the ocean for a host. Nothing else of the core is seen from outside. The parts that are the same as in the WebGL page are described in js/api.js */
await gpuBuilt();
/* What this page does not draw yet: the panel hides its lines */
const NOT_YET = ['floor', 'water.rays', 'foam.spray'];
const API = {
  scene: sceneOf, lacks: (D, part, field) => NOT_YET.includes(part) || NOT_YET.includes(part + '.' + field) || sceneLacks(D, part, field),
  params: D => frameParams({ ...D, floor: { ...D.floor, on: false }, foam: { ...D.foam, spray: 0 } }),
  scenes: sceneList(), places: () => [],
  sky(D){
    const c = placeMoon(celestial(D.place.lat, D.place.doy, D.time.day, D.time.hour), { mode: D.sky.moon, h: D.sky.moonH, lit: D.sky.moonPh });
    return { sun: c.sun, moon: c.moon, lit: moonLit(c) };
  },
  place: worldPlace, origin: world,
  restart(){ simRestart(); worldRestart(); planktonRestart(); eyes.k = 0; },
  get hs(){ return hs; },
  draw: frameDraw,
  free: gpuFreeAll,
};
