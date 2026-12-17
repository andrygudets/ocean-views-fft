/* Текстуры WebGPU: цели рендера, выборки и мип-уровни. */
const TEX_USAGE = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
/* format — формат пикселей; size — сторона квадрата или [ширина, высота].
   mips — число мип-уровней (по умолчанию 1). Возвращает обёртку с текстурой и видами уровней. */
function makeTex(format, size, opts = {}){
  const w = Array.isArray(size) ? size[0] : size, h = Array.isArray(size) ? size[1] : size;
  const mips = opts.mips || 1;
  const usage = opts.usage || TEX_USAGE;
  const tex = device.createTexture({ size: [w, h], format, mipLevelCount: mips, usage });
  const level = [];
  for (let i = 0; i < mips; i++) level.push(tex.createView({ baseMipLevel: i, mipLevelCount: 1 }));
  return { tex, format, w, h, mips, level, full: tex.createView(), downBG: [] };
}
