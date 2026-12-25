/* The page of the demo: canvas, error box, WebGL2 context, and the ocean in it. */
const canvas = document.getElementById('c');
const errBox = document.getElementById('err');
function showError(msg){ errBox.style.display = 'flex'; errBox.textContent = msg; }

/* No multisampling and no depth in the canvas: the scene is drawn into its own target (js/scene/render.js) and edges are
   smoothed by one pass over the finished frame (scene/aa.frag). 4× multisampling took ~58 MB at 1920×1000 and 1–2 ms. */
const gl = canvas.getContext('webgl2', { antialias: false, depth: false, alpha: false });
if (!gl){
  showError(L('WebGL2 is not available in this browser.', 'WebGL2 недоступен в этом браузере.'));
  throw new Error('WebGL2');
}
loading.work = stepsOf(createOceanSteps(gl, { fail: showError, L }), createOceanSteps.count);
