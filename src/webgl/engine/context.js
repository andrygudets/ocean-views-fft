/* What the ocean gets from its host, and the extensions it needs. The core (this file to webgl/api.js) is the body of the function
   createOcean(gl, host): it knows neither the page nor the canvas. gl — a WebGL2 context, its own or one shared with an engine;
   host.fail, host.L — common/host.js;
   host.engine — true: an engine draws the frame, with the parts of the ocean in it (webgl/three/adapter.js); host.things — true: there may be things in the water, which the ocean draws itself (webgl/scene/things.js), and lamps; an engine has them always;
   host.reflected — true or false: reflection of the objects of the host in the water (common/config.js). */
if (!gl.getExtension('EXT_color_buffer_float'))
  fail(L('No EXT_color_buffer_float extension: the GPU or driver cannot render to float textures, the FFT ocean cannot run.',
         'Нет расширения EXT_color_buffer_float: видеокарта или драйвер не рендерят во float-текстуры, FFT-океан не запустится.'));
const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
/* linear filtering and mip levels of 32-bit float textures: without it, displacement is stored in 16 bits */
const floatLinear = gl.getExtension('OES_texture_float_linear');
