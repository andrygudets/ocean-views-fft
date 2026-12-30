/* What createOceanSteps returns: the whole of the ocean for a host. Nothing else of the core is seen from outside. The parts that are the same as in the WebGL page are described in js/api.js */
await gpuBuilt();
const API = {
  scene: sceneOf, lacks: sceneLacks, params: D => frameParams(D),
  scenes: sceneList(), places: placesOf,
  sky(D){
    const c = placeMoon(celestial(D.place.lat, D.place.doy, D.time.day, D.time.hour), { mode: D.sky.moon, h: D.sky.moonH, lit: D.sky.moonPh });
    return { sun: c.sun, moon: c.moon, lit: moonLit(c) };
  },
  place: worldPlace, origin: world,
  restart(){ simRestart(); worldRestart(); planktonRestart(); eyes.k = 0; },
  get hs(){ return hs; },
  told,   /* of the camera, some frames late (js/webgpu/scene/frame.js) */
  draw: frameDraw,
  free: gpuFreeAll,
};
