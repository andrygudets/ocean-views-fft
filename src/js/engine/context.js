/* What the ocean gets from its host, and the extensions it needs. The core (this file to js/api.js) is the body of the function
   createOcean(gl, host): it knows neither the page nor the canvas. gl — a WebGL2 context, its own or one shared with an engine;
   host.fail(text) — shows an error (the ocean throws right after it), host.L(en, ru) — picks the language of the messages;
   host.reflected — true or false: reflection of the objects of the host in the water (js/config.js). */
const L = host.L || (en => en);
function fail(msg){ if (host.fail) host.fail(msg); throw new Error(msg); }

if (!gl.getExtension('EXT_color_buffer_float'))
  fail(L('No EXT_color_buffer_float extension: the GPU or driver cannot render to float textures, the FFT ocean cannot run.',
         'Нет расширения EXT_color_buffer_float: видеокарта или драйвер не рендерят во float-текстуры, FFT-океан не запустится.'));
const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
/* linear filtering and mip levels of 32-bit float textures: without it, displacement is stored in 16 bits */
const floatLinear = gl.getExtension('OES_texture_float_linear');
