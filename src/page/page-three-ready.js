/* The ocean inside three.js is ready (page/page-three.js, loading.js): the scene, what stands in it, and the frame. */
const sea = loading.work.ready(), modules = seaModules(OBJECT_MODULES);
loading.show(0.9, 'loadFrame');
const scene = new THREE.Scene(), camera3 = new THREE.PerspectiveCamera();
scene.add(sea.object, sea.lights);
/* What the scene lists in its objects (common/objects/stage.js): the ocean draws it itself, three.js only holds the geometry and counts the matrices (common/objects/sea.js). Its lines in the panel (page/objectspanel.js). changed: on pause the frame is drawn anew (page/main.js) */
const things = seaForObjects(THREE, sea.core), stage = new SeaStage(THREE, things, new THREE.Scene(), modules, { fail: showError, changed(){ still.view = 'changed'; } }), objectLines = objectsPanel(stage, modules);
/* The same as in page-ready.js: make(list) — by steps what the objects of a scene need; choose(list) — they are those of the scene now; ready() — they stand where they should; walk(a, b, r) — the way of the camera among them */
const sceneObjects = { *make(list){ const g = stage.make(list); for (let r; !(r = sea.ours(() => g.next())).done;) yield r.value; }, choose: list => sea.ours(() => objectLines.choose(list)), grown: () => stage.grown, ready: () => stage.ready(), walk: (a, b, r) => stage.walk(a, b, r) };
camera3.matrixAutoUpdate = false;

/* The frame: linear brightness, 11, 11 and 10 bits, and depth. The tone mapping is our own curve, so that both pages show the same colours (toneCurve, webgl/shaders/common/tone.glsl);
   any other of three.js will do. three.js adds the sRGB transfer itself, and our curve ends with a plain power of 1/2.2: the difference is taken out here */
const frameRT = new THREE.WebGLRenderTarget(1, 1, { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type, depthTexture: new THREE.DepthTexture(1, 1) });
const CURVE_AT = 'vec3 CustomToneMapping( vec3 color ) { return color; }', CURVE = `vec3 CustomToneMapping(vec3 x){
  x = min(x * toneMappingExposure, vec3(64.0));
  x = pow(clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0), vec3(1.0 / 2.2));
  return mix(pow((x + 0.055) / 1.055, vec3(2.4)), x / 12.92, vec3(lessThanEqual(x, vec3(0.04045))));
}`;
if (!THREE.ShaderChunk.tonemapping_pars_fragment.includes(CURVE_AT)) showError('three.js: CustomToneMapping');
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(CURVE_AT, CURVE);
renderer.toneMapping = THREE.CustomToneMapping;
const WIRE_BACK = new THREE.Color().setRGB(0.0008, 0.0018, 0.0047), BLACK = new THREE.Color(0);   /* behind the wire mesh, linear */

const ocean = Object.create(sea.core, Object.getOwnPropertyDescriptors({
  update: sea.update, floorLimit: sea.floorLimit,
  view: (projection, view, W, H, sway, water) => ({ projection, view, W, H, sway, water }),   /* water — for the objects (stage.js) and the particles */
  draw(v, P, time){
    renderer.getDrawingBufferSize(draw.size);
    if (draw.size.x !== v.W || draw.size.y !== v.H) renderer.setSize(v.W, v.H, false);
    /* a camera of three.js at its true place in the world */
    camera3.projectionMatrix.fromArray(v.projection);
    camera3.projectionMatrixInverse.copy(camera3.projectionMatrix).invert();
    camera3.matrix.fromArray(v.view).invert();
    camera3.matrix.elements[12] += sea.core.origin.ox; camera3.matrix.elements[14] += sea.core.origin.oz;
    camera3.updateMatrixWorld(true);
    const lamps = sea.ours(() => { stage.set(P.objects); stage.update(P, time, camera3, v.water); objectLines.update(); return things.step(); });
    sea.prepare(camera3, P, time, { sway: v.sway, water: v.water, lamps });
    if (frameRT.width !== v.W || frameRT.height !== v.H) frameRT.setSize(v.W, v.H);
    renderer.setClearColor(P.wire ? WIRE_BACK : BLACK, 1);
    sea.render(scene, camera3, frameRT);
    renderer.setRenderTarget(null);
    sea.smoothEdges(frameRT);
    return { names: P.debug ? sea.debug() : null };
  },
}));
const draw = { size: new THREE.Vector2() };
