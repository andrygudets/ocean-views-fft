/* What createOceanSteps returns: the whole of the ocean for a host. Nothing else of the core is seen from outside */
const FRAME = gpuStruct('Frame', { size: 'vec2f' });   /* size — of the frame, pixels */
const frameParams = gpuParams(FRAME);
const progStart = gpuRender('start', FRAME.wgsl + FULL_VS + START_FS, { targets: [host.format] });
yield;
await gpuBuilt();
const API = {
  /* One frame into target, a GPUTexture of the format host.format */
  draw(target){
    const to = gpuOutside(target);
    frameParams.set({ size: [to.w, to.h] });
    gpuBegin();
    gpuPass('start', { targets: [{ to, clear: [0, 0, 0, 1] }], draws: [{ prog: progStart, bind: { frame: frameParams } }] });
    gpuEnd();
  },
  free: gpuFreeAll,
};
