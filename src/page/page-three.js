/* The same demo drawn by three.js: renderer, scene, and the ocean in it (webgl/three/adapter.js). The panel and the frame loop are shared with the other
   page: here ocean has the same functions as there, only draw gives the frame to three.js. */
I18N.title = ['Ocean — three.js demo', 'Океан — демо на three.js'];
applyLang();

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false }); }
catch (e){ showError(L('WebGL2 is not available in this browser.', 'WebGL2 недоступен в этом браузере.')); throw e; }
renderer.debug.onShaderError = (gl, program, vs, fs) => showError([program, vs, fs].map((x, i) => i ? gl.getShaderInfoLog(x) : gl.getProgramInfoLog(x)).join('\n'));
const gl = renderer.getContext();
loading.work = stepsOf(createThreeOceanSteps(THREE, renderer, { fail: showError, L }), createOceanSteps.count);
