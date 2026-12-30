/* Compressed textures, for what is made once and never changes: 1 byte a texel in place of 4 (BC7, four channels) or of 2 (BC5, two channels that have nothing in common). Nobody can draw into them: so a texture is made as usual, with its mips,
   then a shader writes the blocks of 4 × 4 texels into a buffer (scene/pack.wgsl), and they are copied into the compressed one. Where a card does not know these formats, as most telephones, the texture stays as it was: the shaders see no
   difference. Heights by which a ray is stopped are not packed: 8 steps between the ends of a block spoil their edges. The same as webgl/engine/pack.js of the WebGL page */
const PACK_CAN = device.features.has('texture-compression-bc'), PACK_FORMAT = { bc7: 'bc7-rgba-unorm', bc5: 'bc5-rg-unorm' };
const PACK_JOB = gpuStruct('Pack', { how: 'u32', side: 'u32', stride: 'u32', first: 'u32' }), progPack = PACK_CAN ? gpuCompute('pack', PACK_CS) : null;
/* The texture from, its sides equal and powers of two, compressed, how — 'bc7' or 'bc5'; from itself is dropped when the commands have gone out. Or from, as it is. Between gpuBegin and gpuEnd, after the mips */
function gpuPack(from, how){
  if (!PACK_CAN) return from;
  const layers = from.layers || 1, jobs = [];
  let blocks = 0;
  for (let l = 0; l < from.levels; l++){
    const side = Math.max(from.w >> l + 2, 1), stride = Math.ceil(side / 16) * 16;   /* a row of a copy takes a multiple of 256 bytes */
    jobs.push({ side, stride, first: blocks });
    blocks += stride * side * layers;
  }
  const t = gpuTexture(from.label + ', packed', PACK_FORMAT[how], { size: from.w, layers: from.layers, mips: from.levels > 1, use: 'sample to' }), room = gpuBuffer('pack', 16 * blocks, 'storage from');
  const numbers = jobs.map(j => { const p = gpuParams(PACK_JOB, 'pack'); p.set({ how: how === 'bc7' ? 0 : 1, ...j }); return p; });
  gpuRun('pack: ' + from.label, jobs.map(({ side }, l) => ({ prog: progPack, bind: { job: numbers[l], fromT: gpuView(from, l, -1), blocks: room }, size: [Math.ceil(side / 4), Math.ceil(side / 4), layers] })));
  jobs.forEach(({ side, stride, first }, l) => gpuList.copyBufferToTexture({ buffer: room.buffer, offset: 16 * first, bytesPerRow: 16 * stride, rowsPerImage: side }, { texture: t.tex, mipLevel: l }, [4 * side, 4 * side, layers]));
  gpuAfter.push(() => { for (const o of [from, room, ...numbers]) gpuDrop(o); });
  return t;
}
