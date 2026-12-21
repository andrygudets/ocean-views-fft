/* Canvas, error box, WebGL2 context and the required extensions. */
const canvas = document.getElementById('c');
const errBox = document.getElementById('err');
function fail(msg){ errBox.style.display = 'flex'; errBox.textContent = msg; throw new Error(msg); }

const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
if (!gl) fail(L('WebGL2 is not available in this browser.', 'WebGL2 недоступен в этом браузере.'));
if (!gl.getExtension('EXT_color_buffer_float'))
  fail(L('No EXT_color_buffer_float extension: the GPU or driver cannot render to float textures, the FFT ocean cannot run.',
         'Нет расширения EXT_color_buffer_float: видеокарта или драйвер не рендерят во float-текстуры, FFT-океан не запустится.'));
const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
/* linear filtering and mip levels of 32-bit float textures: without it, displacement is stored in 16 bits */
const floatLinear = gl.getExtension('OES_texture_float_linear');
