/* The same demo drawn by three.js: canvas, renderer, scene, and the ocean in it (js/three/adapter.js). The panel and the frame loop are shared with the other
   page: here ocean has the same functions as there, only draw gives the frame to three.js. */
const canvas = document.getElementById('c');
const errBox = document.getElementById('err');
function showError(msg){ errBox.style.display = 'flex'; errBox.textContent = msg; }
I18N.title = ['Ocean — three.js demo', 'Океан — демо на three.js'];
applyLang();

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false }); }
catch (e){ showError(L('WebGL2 is not available in this browser.', 'WebGL2 недоступен в этом браузере.')); throw e; }
renderer.debug.onShaderError = (gl, program, vs, fs) => showError([program, vs, fs].map((x, i) => i ? gl.getShaderInfoLog(x) : gl.getProgramInfoLog(x)).join('\n'));
const gl = renderer.getContext();
const sea = createThreeOcean(THREE, renderer, { fail: showError, L });
const scene = new THREE.Scene(), camera3 = new THREE.PerspectiveCamera();
scene.add(sea.object, sea.lights);
/* What the scene lists in its objects (js/three/stage.js), its lines in the panel (js/app/objectspanel.js). changed: on pause the frame is drawn anew (js/app/main.js) */
const stage = new SeaStage(THREE, sea, scene, OBJECT_MODULES, { fail: showError, changed(){ still.view = 'changed'; } }), objectLines = objectsPanel(stage, OBJECT_MODULES);
camera3.matrixAutoUpdate = false;

/* The frame: linear brightness and depth. The tone mapping is our own curve, so that both pages show the same colours (toneCurve, shaders/common/tone.glsl);
   any other of three.js will do. three.js adds the sRGB transfer itself, and our curve ends with a plain power of 1/2.2: the difference is taken out here */
const frameRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1) });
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
  view: (projection, view, W, H, sway) => ({ projection, view, W, H, sway }),
  draw(v, P, time){
    renderer.getDrawingBufferSize(draw.size);
    if (draw.size.x !== v.W || draw.size.y !== v.H) renderer.setSize(v.W, v.H, false);
    /* a camera of three.js at its true place in the world */
    camera3.projectionMatrix.fromArray(v.projection);
    camera3.projectionMatrixInverse.copy(camera3.projectionMatrix).invert();
    camera3.matrix.fromArray(v.view).invert();
    camera3.matrix.elements[12] += sea.core.origin.ox; camera3.matrix.elements[14] += sea.core.origin.oz;
    camera3.updateMatrixWorld(true);
    stage.set(P.objects);
    stage.update(P, time, camera3);
    objectLines.update();
    sea.prepare(camera3, P, time, { sway: v.sway });
    if (frameRT.width !== v.W || frameRT.height !== v.H) frameRT.setSize(v.W, v.H);
    renderer.setClearColor(P.wire ? WIRE_BACK : BLACK, 1);
    sea.render(scene, camera3, frameRT);
    renderer.setRenderTarget(null);
    sea.smoothEdges(frameRT);
    return { names: P.debug ? sea.debug() : null };
  },
}));
const draw = { size: new THREE.Vector2() };
