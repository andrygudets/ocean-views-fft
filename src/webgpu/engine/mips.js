/* The levels of a texture from its level 0, each texel the mean of four of the level above (mipsdown.wgsl): WebGPU has no call for it. All the layers of a level go at once. For the formats that compute shaders can write; the sides of the
   texture are powers of two. A program per format: it is asked for where the texture is made, gpuMipsFor(format), so that it is built with the others */
const mipPrograms = new Map();
function gpuMipsFor(format){
  if (!mipPrograms.has(format)) mipPrograms.set(format, gpuCompute('mips ' + format, MIPS_CS.replace('MIP_STORE', format)));
}
function gpuMips(...textures){
  const steps = [];
  for (const t of textures) for (let level = 1; level < t.levels; level++)
    steps.push({ prog: mipPrograms.get(t.format), bind: { above: gpuView(t, level - 1, -1), below: gpuView(t, level, -1) }, size: [Math.max(t.w >> level, 1), Math.max(t.h >> level, 1)].map(n => Math.ceil(n / 8)).concat(t.layers || 1) });
  gpuRun('mips', steps);
}
/* The same by drawing, level by level and layer by layer, for the formats that compute shaders cannot write everywhere: for what is made once */
const mipDrawn = new Map();
function gpuMipsDrawnFor(format){
  if (!mipDrawn.has(format)) mipDrawn.set(format, gpuRender('mips, drawn ' + format, FULL_VS + MIPS_FS, { targets: [format] }));
}
function gpuMipsDrawn(t){
  for (let layer = 0; layer < (t.layers || 1); layer++) for (let level = 1; level < t.levels; level++)
    gpuPass('mips: ' + t.label, { targets: [{ to: gpuView(t, level, layer), clear: [0, 0, 0, 0] }], draws: [{ prog: mipDrawn.get(t.format), bind: { above: gpuView(t, level - 1, layer) } }] });
}
/* A texture that can be drawn into is made even at all its levels */
function gpuClear(t, clear = [0, 0, 0, 0]){
  for (let level = 0; level < t.levels; level++) for (let layer = 0; layer < (t.layers || 1); layer++) gpuPass('clear: ' + t.label, { targets: [{ to: gpuView(t, level, layer), clear }], draws: [] });
}
