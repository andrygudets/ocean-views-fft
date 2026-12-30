/* The levels of a texture from its level 0, each texel the mean of four of the level above (mips.wgsl): WebGPU has no call for it. For any format that can be drawn into; the sides of the texture are powers of two.
   A program per format: it is asked for where the texture is made, gpuMipsFor(format), so that it is built with the others */
const mipPrograms = new Map();
function gpuMipsFor(format){
  if (!mipPrograms.has(format)) mipPrograms.set(format, gpuRender('mips ' + format, FULL_VS + MIPS_FS, { targets: [format] }));
}
function gpuMips(t){
  const prog = mipPrograms.get(t.format);
  for (let layer = 0; layer < (t.layers || 1); layer++) for (let level = 1; level < t.levels; level++)
    gpuPass('mips: ' + t.label, { targets: [{ to: gpuView(t, level, layer), clear: [0, 0, 0, 0] }], draws: [{ prog, bind: { above: gpuView(t, level - 1, layer) } }] });
}
