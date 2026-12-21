/* Текстуры с плавающей точкой и framebuffer с несколькими целями. */
const texInfo = new WeakMap();   /* mips: включены ли mip-уровни у этой текстуры (по результату пробы) */

function texCapOf(ifmt){
  if (typeof GPU_FORMAT_DEFS === 'undefined' || typeof gpu === 'undefined') return null;
  for (const k in GPU_FORMAT_DEFS) if (GPU_FORMAT_DEFS[k].ifmt === ifmt) return gpu.formats[k];
  return null;
}

/* fmt — формат пикселей для texImage2D (по умолчанию gl.RGBA; для одноканальных R16F и R8 — gl.RED).
   size — сторона квадрата (по умолчанию N) или [ширина, высота].
   Неподдерживаемые пробами операции заменяются: без линейной фильтрации — NEAREST, без mip-уровней —
   только уровень 0, анизотропия включается только для формата, прошедшего строгую проверку. */
function makeTex(ifmt, type, filter, mips, size, fmt){
  const t = gl.createTexture();
  const w = Array.isArray(size) ? size[0] : (size || N), h = Array.isArray(size) ? size[1] : (size || N);
  const cap = texCapOf(ifmt);
  const linear = !cap || cap.linear;
  const useMips = !!mips && (!cap || cap.mip);
  const filt = (filter === gl.LINEAR && !linear) ? gl.NEAREST : filter;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt || gl.RGBA, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER,
                   useMips ? (linear ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST_MIPMAP_NEAREST) : filt);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);
  if (useMips){
    if (aniso && cap && cap.aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  texInfo.set(t, { mips: useMips });
  return t;
}
function makeTexFmt(key, filter, mips, size){
  const d = GPU_FORMAT_DEFS[key];
  return makeTex(d.ifmt, d.type, filter, mips, size, d.fmt);
}
/* Пересчёт mip-уровней, только если они есть у этой текстуры (иначе генерация пропускается). */
function genMips(tex){
  const info = texInfo.get(tex);
  if (info && !info.mips) return;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.generateMipmap(gl.TEXTURE_2D);
}

function makeFB(texs){
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  const bufs = texs.map((t, i) => {
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    return gl.COLOR_ATTACHMENT0 + i;
  });
  gl.drawBuffers(bufs);
  const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (st !== gl.FRAMEBUFFER_COMPLETE) fail(L('Framebuffer incomplete: 0x', 'Framebuffer неполный: 0x') + st.toString(16));
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return fb;
}
