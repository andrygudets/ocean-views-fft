/* What the ocean makes on the graphics card: textures, their views, buffers, samplers. All of it is known here, so that it can be taken away at once (gpuFreeAll). Everything has a number, id: by the numbers
   the groups of bindings are kept (programs.js) */
const gpuMade = new Set();
let gpuIds = 0;

/* use — words: 'sample' — read by shaders, 'target' — drawn into, 'store' — written by a compute shader, 'from', 'to' — copied from it, to it */
const TEXTURE_USE = { sample: GPUTextureUsage.TEXTURE_BINDING, target: GPUTextureUsage.RENDER_ATTACHMENT, store: GPUTextureUsage.STORAGE_BINDING, from: GPUTextureUsage.COPY_SRC, to: GPUTextureUsage.COPY_DST };
const BUFFER_USE = { uniform: GPUBufferUsage.UNIFORM, storage: GPUBufferUsage.STORAGE, indirect: GPUBufferUsage.INDIRECT, vertex: GPUBufferUsage.VERTEX, index: GPUBufferUsage.INDEX,
  from: GPUBufferUsage.COPY_SRC, to: GPUBufferUsage.COPY_DST, read: GPUBufferUsage.MAP_READ };
function gpuUse(words, known, label){
  let bits = 0;
  for (const w of words.split(' ')){ if (!(w in known)) fail(label + ': ' + L('unknown use ', 'неизвестное назначение ') + w); bits |= known[w]; }
  return bits;
}

/* A texture. size — side or [w, h]; layers — 0: a plain one, texture_2d, else an array of so many, texture_2d_array; deep — above 0: so many texels in depth, texture_3d; mips — with the full chain of levels, they are drawn by gpuMips (mips.js) */
function gpuTexture(label, format, { size, layers = 0, deep = 0, mips = false, use = 'sample target' }){
  const [w, h] = Array.isArray(size) ? size : [size, size], levels = mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1;
  const tex = device.createTexture({ label, format, size: [w, h, deep || layers || 1], dimension: deep ? '3d' : '2d', mipLevelCount: levels, usage: gpuUse(use, TEXTURE_USE, label) });
  const t = { id: ++gpuIds, label, format, w, h, layers, levels, tex, views: new Map(), view: tex.createView({ label, dimension: deep ? '3d' : layers ? '2d-array' : '2d' }) };
  gpuMade.add(t);
  return t;
}
/* One level of one layer of texture t as a plain texture: for a target, or for a pass that reads one level and writes another; layer −1 — of all its layers, as an array. The same question gives the same view */
function gpuView(t, level = 0, layer = 0){
  const key = level + ',' + layer;
  if (!t.views.has(key)) t.views.set(key, { id: ++gpuIds, label: t.label, format: t.format, w: Math.max(t.w >> level, 1), h: Math.max(t.h >> level, 1),
    view: t.tex.createView({ label: t.label + ' ' + key, baseMipLevel: level, mipLevelCount: 1, ...(layer < 0 ? { dimension: '2d-array' } : { dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1 }) }) });
  return t.views.get(key);
}
/* One layer of an array with all its levels, as a plain texture */
function gpuLayer(t, layer){
  const key = 'all,' + layer;
  if (!t.views.has(key)) t.views.set(key, { id: ++gpuIds, label: t.label, format: t.format, w: t.w, h: t.h, view: t.tex.createView({ label: t.label + ' ' + key, dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1 }) });
  return t.views.get(key);
}
/* A texture of the host, as that of its canvas: a target for one frame, nothing of it is kept */
const gpuOutside = tex => ({ id: 0, label: 'outside', format: tex.format, w: tex.width, h: tex.height, view: tex.createView() });

/* A buffer of so many bytes, or with the contents data, a typed array */
function gpuBuffer(label, what, use){
  const data = typeof what === 'number' ? null : what, bytes = data ? data.byteLength : what;
  const buffer = device.createBuffer({ label, size: Math.ceil(bytes / 4) * 4, usage: gpuUse(use, BUFFER_USE, label), mappedAtCreation: !!data });
  if (data){ new Uint8Array(buffer.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)); buffer.unmap(); }
  const b = { id: ++gpuIds, label, buffer, bytes };
  gpuMade.add(b);
  return b;
}

/* Samplers, one of a kind. wrap — the texture repeats, else its edge goes on; linear — between the texels and the levels; grazing — so strong an anisotropic filter, 1 — none */
const gpuSamplers = new Map();
function gpuSampler({ wrap = true, linear = true, grazing = 1 } = {}){
  const key = [wrap, linear, grazing].join();
  if (!gpuSamplers.has(key)){
    const a = wrap ? 'repeat' : 'clamp-to-edge', f = linear ? 'linear' : 'nearest';
    gpuSamplers.set(key, { id: ++gpuIds, label: key, sampler: device.createSampler({ addressModeU: a, addressModeV: a, addressModeW: a, magFilter: f, minFilter: f, mipmapFilter: f, maxAnisotropy: grazing }) });
  }
  return gpuSamplers.get(key);
}

/* A texture or a buffer is not needed any more; the groups of bindings that name it go too */
function gpuDrop(o){
  if (!gpuMade.delete(o)) return;
  const ids = new Set([o.id, ...(o.views ? [...o.views.values()].map(v => v.id) : [])]);
  for (const p of gpuPrograms) for (const key of p.groups.keys()) if (key.split(',').some(id => ids.has(+id))) p.groups.delete(key);
  (o.tex || o.buffer).destroy();
}
/* The end of the ocean: none of its functions may be called after that. The device is the business of the host */
function gpuFreeAll(){
  for (const o of [...gpuMade]) gpuDrop(o);
  gpuPrograms.clear(); gpuSamplers.clear();
  device.removeEventListener('uncapturederror', gpuError);
}
