/* Canvas, error box, WebGL2 context and the required extensions. */
const canvas = document.getElementById('c');
const errBox = document.getElementById('err');
function fail(msg){ errBox.style.display = 'flex'; errBox.textContent = msg; throw new Error(msg); }

/* No multisampling and no depth in the canvas: the scene is drawn into its own target (js/scene/render.js) and edges are
   smoothed by one pass over the finished frame (scene/aa.frag). 4× multisampling took ~58 MB at 1920×1000 and 1–2 ms. */
const gl = canvas.getContext('webgl2', { antialias: false, depth: false, alpha: false });
if (!gl) fail(L('WebGL2 is not available in this browser.', 'WebGL2 недоступен в этом браузере.'));
if (!gl.getExtension('EXT_color_buffer_float'))
  fail(L('No EXT_color_buffer_float extension: the GPU or driver cannot render to float textures, the FFT ocean cannot run.',
         'Нет расширения EXT_color_buffer_float: видеокарта или драйвер не рендерят во float-текстуры, FFT-океан не запустится.'));
const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
/* linear filtering and mip levels of 32-bit float textures: without it, displacement is stored in 16 bits */
const floatLinear = gl.getExtension('OES_texture_float_linear');
