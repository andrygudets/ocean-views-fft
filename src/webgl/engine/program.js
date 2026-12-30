/* Shader compilation and program linking. program() caches uniform locations in p.u(name). */
function compile(type, src, name){
  const s = gpuNew('Shader', type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
    fail(L('Shader error "', 'Ошибка шейдера «') + name + L('":\n', '»:\n') + gl.getShaderInfoLog(s));
  return s;
}
function program(name, vs, fs, varyings){
  const p = gpuNew('Program');
  gl.attachShader(p, compile(gl.VERTEX_SHADER, vs, name + ' (vertex)'));
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs, name + ' (fragment)'));
  if (varyings) gl.transformFeedbackVaryings(p, varyings, gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) fail(L('Link error "', 'Ошибка линковки «') + name + L('":\n', '»:\n') + gl.getProgramInfoLog(p));
  p.loc = {};
  p.label = name;
  p.src = { vs, fs };   /* for a host that draws the part itself (webgl/scene/render.js, sceneParts) */
  p.u = n => (n in p.loc) ? p.loc[n] : (p.loc[n] = gl.getUniformLocation(p, n));
  return p;
}
