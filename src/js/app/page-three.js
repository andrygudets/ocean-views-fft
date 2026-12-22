/* The same demo drawn by three.js: canvas, renderer, scene, and the ocean in it (js/three/adapter.js). The panel and the frame loop are shared with the other
   page: here ocean has the same functions as there, only draw gives the frame to three.js. */
const canvas = document.getElementById('c');
const errBox = document.getElementById('err');
function showError(msg){ errBox.style.display = 'flex'; errBox.textContent = msg; }
I18N.title = ['Ocean — three.js demo', 'Океан — демо на three.js'];
applyLang();

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false }); }
catch (e){ showError(L('WebGL2 is not available in this browser.', 'WebGL2 недоступен в этом браузере.')); throw e; }
renderer.debug.onShaderError = (gl, program, vs, fs) => showError([program, vs, fs].map((x, i) => i ? gl.getShaderInfoLog(x) : gl.getProgramInfoLog(x)).join('\n'));
const gl = renderer.getContext();
const sea = createThreeOcean(THREE, renderer, { fail: showError, L });
const scene = new THREE.Scene(), camera3 = new THREE.PerspectiveCamera();
scene.background = new THREE.Color(0x9fb6c9);
scene.add(sea.object);
camera3.matrixAutoUpdate = false;

const ocean = Object.create(sea.core, Object.getOwnPropertyDescriptors({
  update: sea.update, floorLimit: sea.floorLimit, heightQuery: sea.heightQuery,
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
    sea.prepare(camera3, P, time, { sway: v.sway });
    renderer.render(scene, camera3);
  },
}));
const draw = { size: new THREE.Vector2() };
