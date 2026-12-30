/* Compressed textures, for what is made once and never changes: 1 byte a texel in place of 4 (BC7, four channels) or of 2 (BC5, two channels that have nothing in common). A card reads less memory for them and cannot draw into them: so the
   texture is drawn as usual, with its mips, then a shader writes the blocks of 4 × 4 texels (scene/pack.frag), and they are copied, on the card, into the compressed one. Where a card does not know a format, as most telephones, the texture
   stays as it was drawn: the shaders see no difference. Heights by which a ray is stopped are not packed: 8 steps between the ends of a block spoil their edges. */
const PACK_EXT = { bc7: gl.getExtension('EXT_texture_compression_bptc'), bc5: gl.getExtension('EXT_texture_compression_rgtc') };
const PACK_FMT = { bc7: PACK_EXT.bc7 && PACK_EXT.bc7.COMPRESSED_RGBA_BPTC_UNORM_EXT, bc5: PACK_EXT.bc5 && PACK_EXT.bc5.COMPRESSED_RED_GREEN_RGTC2_EXT };
let progPack = null;
/* The blocks of every level of the array from, n × n: take(level, layer, side in texels, blocks along it) is called while they are bound for reading */
function packBlocks(from, n, how, take){
  progPack = progPack || program('pack', FS_VS, PACK_FS);
  for (let l = 0, side = n; side >= 1; l++, side >>= 1){
    const k = Math.max(side >> 2, 1), t = gpuNew('Texture');
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, k, k);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    const target = gpuTarget([t], k, k);
    for (let i = 0; i < from.layers; i++){
      gpuPass({ prog: progPack, target, tex: { uFrom: from }, uni: { uLayer: GPU.i(i), uLevel: GPU.i(l), uHow: GPU.i(how === 'bc7' ? 0 : 1) } });
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
      take(l, i, side, k);
    }
    gpuFree(target);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
/* The array from (gpuTexPlanes with mips, n × n) compressed, and from is freed; or from itself. flat — from has one layer, and a plain texture is wanted, sampler2D; grazing — so strong an anisotropic filter, 0 — none */
function gpuPack(from, n, how, { flat = false, grazing = 0 } = {}){
  const fmt = PACK_FMT[how], A = flat ? gl.TEXTURE_2D : gl.TEXTURE_2D_ARRAY, levels = Math.round(Math.log2(n)) + 1;
  if (!fmt && !flat) return from;
  const t = gpuNew('Texture');
  if (!flat) t.layers = from.layers;
  gl.bindTexture(A, t);
  if (flat) gl.texStorage2D(A, levels, fmt || gl.RGBA8, n, n); else gl.texStorage3D(A, levels, fmt, n, n, from.layers);
  gl.texParameteri(A, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(A, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(A, w, gl.REPEAT);
  if (grazing && aniso) gl.texParameterf(A, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(grazing, GPU_ANISO));
  if (fmt){
    const b = gpuNew('Buffer');
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, n * n, gl.STREAM_COPY); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    packBlocks(from, n, how, (l, i, side, k) => {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.readPixels(0, 0, k, k, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, b); gl.bindTexture(A, t);
      if (flat) gl.compressedTexSubImage2D(A, l, 0, 0, side, side, fmt, 16 * k * k, 0); else gl.compressedTexSubImage3D(A, l, 0, 0, i, side, side, 1, fmt, 16 * k * k, 0);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    });
    gpuDrop('Buffer', b);
  } else for (let l = 0, side = n, fb = gpuTarget([gpuLayer(from, 0)], n, n).fb; ; l++, side >>= 1){   /* as it is, level by level */
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, from, l, 0);
    gl.bindTexture(A, t); gl.copyTexSubImage2D(A, l, 0, 0, 0, 0, side, side);
    if (side === 1){ gl.bindFramebuffer(gl.FRAMEBUFFER, null); gpuDrop('Framebuffer', fb); break; }
  }
  gpuDrop('Texture', from);
  return t;
}
/* A tile from JavaScript that never changes, layers of n × n texels of two bytes (Uint8Array), with mips, compressed where the card can do it */
function gpuTile(data, n, layers, grazing){
  const t = gpuTexPlanes('rg8', n, layers, true, true);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
  gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, n, n, layers, gl.RG, gl.UNSIGNED_BYTE, data);
  gpuMips(t);
  return gpuPack(t, n, 'bc5', { grazing });
}
