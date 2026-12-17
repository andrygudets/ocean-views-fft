/* Текстуры с плавающей точкой и framebuffer с несколькими целями. */
/* fmt — формат пикселей для texImage2D (по умолчанию gl.RGBA; для одноканальных R16F и R8 — gl.RED).
   size — сторона квадрата (по умолчанию N) или [ширина, высота]. */
function makeTex(ifmt, type, filter, mips, size, fmt){
  const t = gl.createTexture();
  const w = Array.isArray(size) ? size[0] : (size || N), h = Array.isArray(size) ? size[1] : (size || N);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt || gl.RGBA, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  if (mips){
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  return t;
}
const tex16 = () => makeTex(gl.RGBA16F, gl.HALF_FLOAT, gl.LINEAR, true);    /* результат: фильтрация + mip */

function makeFB(texs){
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  const bufs = texs.map((t, i) => {
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    return gl.COLOR_ATTACHMENT0 + i;
  });
  gl.drawBuffers(bufs);
  const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (st !== gl.FRAMEBUFFER_COMPLETE) fail('Framebuffer неполный: 0x' + st.toString(16));
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return fb;
}
