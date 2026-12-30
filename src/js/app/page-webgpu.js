/* The page of the demo on WebGPU: canvas, error box, the device, and the ocean in it. The page never goes over to WebGL by itself: ocean-webgl.html is a page of its own */
const canvas = document.getElementById('c');
const errBox = document.getElementById('err');
function showError(msg){ errBox.style.display = 'flex'; errBox.textContent = msg; }
I18N.title = ['Ocean — WebGPU FFT demo', 'Океан — WebGPU FFT демо'];
document.title = L(...I18N.title);

/* What the ocean asks of the graphics card. FEATURES — taken where they are; LIMITS — more than WebGPU promises everywhere */
const FEATURES = ['float32-filterable', 'texture-formats-tier1', 'shader-f16', 'indirect-first-instance', 'texture-compression-bc', 'timestamp-query'];
const LIMITS = {};   /* what the ocean needs beyond what every card gives */
async function askDevice(){
  const no = (en, ru) => { showError(L(en, ru)); throw new Error('WebGPU'); };
  const other = ['The page ocean-webgl.html does without it.', 'Страница ocean-webgl.html обходится без него.'];
  if (!navigator.gpu) no('WebGPU is not available in this browser. ' + other[0], 'WebGPU недоступен в этом браузере. ' + other[1]);
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) no('The browser gives no graphics card to WebGPU. In Chrome on Linux switch on chrome://flags/#enable-vulkan. ' + other[0],
                   'Браузер не даёт WebGPU видеокарту. В Chrome на Linux включите chrome://flags/#enable-vulkan. ' + other[1]);
  for (const n in LIMITS) if (adapter.limits[n] < LIMITS[n]) no(`The graphics card gives too little: ${n} ${adapter.limits[n]}, ${LIMITS[n]} needed. ` + other[0], `Видеокарта даёт слишком мало: ${n} ${adapter.limits[n]}, нужно ${LIMITS[n]}. ` + other[1]);
  const device = await adapter.requestDevice({ requiredFeatures: FEATURES.filter(f => adapter.features.has(f)), requiredLimits: LIMITS });
  device.lost.then(({ reason, message }) => { if (reason !== 'destroyed') showError(L('The graphics card is lost, load the page anew. ', 'Связь с видеокартой потеряна, загрузите страницу заново. ') + message); });
  return device;
}

/* No depth and no multisampling in the canvas: the scene is drawn into targets of its own */
const context = canvas.getContext('webgpu'), format = navigator.gpu ? navigator.gpu.getPreferredCanvasFormat() : '';
/* As stepsOf (loading.js), for steps that wait for the card: the loader of this page waits for each (LOADER, build.py) */
function stepsWaited(gen, count){
  const w = { done: false, value: undefined, n: 0, get share(){ return Math.min(w.n / count, 1); },
              async step(){ const r = await gen.next(); w.n++; if (r.done){ w.done = true; w.value = r.value; } },
              ready: () => w.value };
  return w;
}
loading.work = stepsWaited((async function*(){
  const device = await askDevice();
  context.configure({ device, format, alphaMode: 'opaque' });
  return yield* createOceanSteps(device, { fail: showError, L, format });
})(), createOceanSteps.count);
