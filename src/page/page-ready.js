/* The ocean of the page is ready (page/page.js, loading.js). */
const core = loading.work.ready();
loading.show(0.9, 'loadFrame');
/* The objects of the scenes: the modules, the stage and the lines of the panel are the same as on the other pages. Of three.js only the geometry and the matrices are taken here (three.core.js); the ocean draws them itself (webgl/scene/things.js) */
const modules = seaModules(OBJECT_MODULES), sea = seaForObjects(THREE_CORE, core), stage = new SeaStage(THREE_CORE, sea, new THREE_CORE.Scene(), modules, { fail: showError, changed(){ still.view = 'changed'; } }), objectLines = objectsPanel(stage, modules);
const sceneObjects = { make: list => stage.make(list), choose: list => objectLines.choose(list), grown: () => stage.grown, ready: () => stage.ready(), walk: (a, b, r) => stage.walk(a, b, r) };
const eyeOfStage = { matrixWorld: { elements: Array(16).fill(0) } };
/* The ocean of the frame loop (main.js): the same, only before a frame is drawn the objects make their step */
const ocean = Object.create(core, Object.getOwnPropertyDescriptors({
  draw(v, P, time){
    const { ox, oz } = core.origin, [x, y, z] = v.eye;
    eyeOfStage.matrixWorld.elements.splice(12, 3, x + ox, y, z + oz);
    stage.set(P.objects);
    stage.update(P, time, eyeOfStage, v.water);
    objectLines.update();
    return core.draw(v, P, time, sea.step());
  },
}));
