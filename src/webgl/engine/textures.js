/* What the engine makes on the graphics card, known by kind, so that all of it can be taken away at once: gpuNew alone makes, gpuDrop alone deletes. Only probe.js goes past them, it deletes what it has
   made itself. kind — as in the functions of WebGL, create… and delete…; 'Sync' — a fence after the commands already submitted; type — of a shader. The sets stand above the first file that makes something at load (draw.js) */
const gpuMade = Object.fromEntries(['Texture', 'Framebuffer', 'Buffer', 'VertexArray', 'Program', 'Shader', 'Query', 'Sync'].map(kind => [kind, new Set()]));
function gpuNew(kind, type){
  const o = kind === 'Sync' ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : gl['create' + kind](type);
  gpuMade[kind].add(o);
  return o;
}
function gpuDrop(kind, o){
  gl['delete' + kind](o);
  gpuMade[kind].delete(o);
}
/* All that is left, at the end of the ocean: none of its functions may be called after that. A program in use would stay on the card, so none is */
function gpuFreeAll(){
  gl.useProgram(null);
  for (const kind in gpuMade) for (const o of gpuMade[kind]) gpuDrop(kind, o);
}

/* Floating-point textures and a framebuffer with several targets. */
const texInfo = new WeakMap();   /* mips: whether this texture has mip levels (by the probe result) */

function texCapOf(ifmt){
  if (typeof GPU_FORMAT_DEFS === 'undefined' || typeof gpu === 'undefined') return null;
  for (const k in GPU_FORMAT_DEFS) if (GPU_FORMAT_DEFS[k].ifmt === ifmt) return gpu.formats[k];
  return null;
}

/* fmt — pixel format for texImage2D (gl.RGBA by default; gl.RED for single-channel R16F and R8).
   size — square side (N by default) or [width, height].
   Operations unsupported by the probes are replaced: without linear filtering — NEAREST, without mip levels —
   level 0 only, and anisotropy is enabled only for a format that passed the strict check. */
function makeTex(ifmt, type, filter, mips, size, fmt){
  const t = gpuNew('Texture');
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
/* Regenerate mip levels, but only if this texture has them (otherwise generation is skipped). */
function genMips(tex){
  const info = texInfo.get(tex);
  if (info && !info.mips) return;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.generateMipmap(gl.TEXTURE_2D);
}

function makeFB(texs){
  const fb = gpuNew('Framebuffer');
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  const bufs = texs.map((t, i) => {
    if (t.array) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, t.array, 0, t.layer);   /* gpuLayer */
    else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    return gl.COLOR_ATTACHMENT0 + i;
  });
  gl.drawBuffers(bufs);
  const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (st !== gl.FRAMEBUFFER_COMPLETE) fail(L('Framebuffer incomplete: 0x', 'Framebuffer неполный: 0x') + st.toString(16));
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return fb;
}
