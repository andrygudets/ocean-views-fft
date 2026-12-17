/* Холст, сообщение об ошибке, контекст WebGL2 и нужные расширения. */
const canvas = document.getElementById('c');
const errBox = document.getElementById('err');
function fail(msg){ errBox.style.display = 'flex'; errBox.textContent = msg; throw new Error(msg); }

const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
if (!gl) fail('WebGL2 недоступен в этом браузере.');
if (!gl.getExtension('EXT_color_buffer_float'))
  fail('Нет расширения EXT_color_buffer_float: видеокарта или драйвер не рендерят во float-текстуры, FFT-океан не запустится.');
const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
/* линейная фильтрация и mip-уровни 32-битных float-текстур: без него смещение хранится в 16 битах */
const floatLinear = gl.getExtension('OES_texture_float_linear');
const POINT_MAX = Math.min(512, gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1]);   /* предел размера точки у драйвера */
