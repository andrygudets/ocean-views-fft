/* The ocean is made: what the panel and the camera ask for in js/app/controls.js and flight.js. */
const ocean = loading.work.ready();
loading.show(0.9, 'loadFrame');
/* The objects of the scenes: the modules, the stage and the lines of the panel are the same as in the page of three.js, of which only the geometry and the matrices are taken here (three.core.js); the ocean draws them itself */
SolidSet.core = ocean;
const modules = Object.fromEntries(Object.entries(OBJECT_MODULES).map(([name, module]) => [name, { ...module, make(kit){
  const create = module.make(kit);
  return (params, id) => { SolidSet.now = module.material; try { return create(params, id); } finally { SolidSet.now = ''; } };   /* the text of its material, for the sets it makes */
} }]));
const sea = seaForObjects(THREE_CORE, ocean), stage = new SeaStage(THREE_CORE, sea, new THREE_CORE.Scene(), modules, { fail: showError, changed(){ still.view = 'changed'; } }), objectLines = objectsPanel(stage, modules);
const sceneObjects = { make: list => stage.make(list), choose: list => objectLines.choose(list), ready: () => stage.ready() && ocean.things.ready, walk: (a, b, r) => stage.walk(a, b, r) };
const eyeOfStage = { matrixWorld: { elements: Array(16).fill(0) } };
ocean.step = (P, time) => {
  const [x, y, z] = ui.boat.checked ? ocean.told.eye : camEye();
  eyeOfStage.matrixWorld.elements.splice(12, 3, x, y, z);
  stage.set(P.objects);
  stage.update(P, time, eyeOfStage, { at: [trip.x, trip.z], long: [0, 0, 0], short: [0, 0, 0] });   /* how the water moves here the shaders know themselves (cam.swell1, cam.swell2) */
  objectLines.update();
  return sea.step();
};
document.getElementById('gpuinfo').remove();   /* the list of formats belongs to WebGL */
for (const id of ['wire', 'debug']) document.getElementById(id).closest('.row').style.display = 'none';
