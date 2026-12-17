/* Все программы демо: симуляция, сцена, брызги, зонд лодки. */
let progInit, progFFTFirst, progFFT, progFFTLast, progJac, progFoam, progPlume;
let progWater, progWaterWire, progWaterDepth, progFloor, progFloorWire, progFloorDepth;
let progSky, progProbe, progFog, progFogComp, progDownCasc, progDownMisc;
let layoutG, layoutInit, layoutFftFirst, layoutFft, layoutFftLast, layoutJac, layoutFoam, layoutPlume, layoutDown;
let layoutProbe1, layoutWater1, layoutFloor1, layoutSky1, layoutFog1, layoutFogComp, layoutDownCasc, layoutDownMisc;
const downPipes = new Map();
const radialBuffers = [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] }];

async function initPrograms(){
  /* Атлас симуляции всегда RGBA32F и читается только через textureLoad: без float32-filterable
     его тип выборки — unfilterable-float. Остальные текстуры фильтруемые (при floatLinear — с
     поддержкой float32-filterable, иначе смещение в RGBA16F). */
  const stFFT = floatLinear ? 'float' : 'unfilterable-float';
  layoutG = makeLayout([entryU(0)]);
  layoutInit = makeLayout([entryU(0)]);
  layoutFftFirst = makeLayout([entryU(0), entryT(1, stFFT)]);
  layoutFft = makeLayout([entryU(0), entryT(1, stFFT), entryT(2, stFFT)]);
  layoutFftLast = makeLayout([entryU(0), entryT(1, stFFT), entryT(2, stFFT)]);
  layoutJac = makeLayout([entryU(0), entryS(1), entryT(2), entryT(3), entryT(4), entryT(5)]);
  layoutFoam = makeLayout([entryU(0), entryS(1), entryT(2), entryT(3), entryT(4)]);
  layoutPlume = makeLayout([entryU(0), entryS(1), entryT(2), entryT(3)]);
  layoutDown = makeLayout([entryT(0)]);
  layoutDownCasc = makeLayout([entryT(0), entryT(1), entryT(2), entryT(3)]);
  layoutDownMisc = makeLayout([entryT(0), entryT(1)]);
  layoutProbe1 = makeLayout([entryS(0), entryT(1), entryT(2), entryT(3), entryT(4)]);
  layoutWater1 = makeLayout([entryS(0), entryT(1), entryT(2), entryT(3), entryT(4), entryT(5), entryT(6)]);
  layoutFloor1 = makeLayout([entryS(0), entryT(1), entryT(2)]);
  layoutSky1 = makeLayout([entryS(0), entryT(1), entryT(2)]);
  layoutFog1 = makeLayout([entryS(0), entryT(1), entryT(2), entryT(3), entryT(4), entryT(5)]);
  layoutFogComp = makeLayout([entryS(0), entryT(1)]);

  const mInit = await makeModule('init', INIT_FS);
  const mFFTFirst = await makeModule('fft-first', FFT_FIRST_FS);
  const mFFT = await makeModule('fft', FFT_FS);
  const mFFTLast = await makeModule('fft-last', FFT_LAST_FS);
  const mJac = await makeModule('jac', JAC_FS);
  const mFoam = await makeModule('foam', FOAM_FS);
  const mPlume = await makeModule('plume', PLUME_FS);
  const mWater = await makeModule('water', WATER_FS);
  const mFloor = await makeModule('floor', FLOOR_FS);
  const mSky = await makeModule('sky', SKY_FS);
  const mProbe = await makeModule('boat-probe', PROBE_FS);
  const mFog = await makeModule('sprayfog', SPRAYFOG_FS);
  const mFogComp = await makeModule('fogcomp', FOGCOMP_FS);
  const mDown = await makeModule('downsample', DOWNSAMPLE);
  const mDownCasc = await makeModule('downsample-casc', DOWNSAMPLE_CASC);
  const mDownMisc = await makeModule('downsample-misc', DOWNSAMPLE_MISC);

  const strip = { topology: 'triangle-strip' };
  const depthNormal = { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less-equal' };
  const depthWire = { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less-equal',
                      depthBias: 1, depthBiasSlopeScale: 1, depthBiasClamp: 0 };
  const dispFmt = cascades[0].disp.format;

  progInit = await makePipeline('init', mInit, { vs: 'vs', fs: 'fs', layout: [layoutInit],
    primitive: strip, targets: [{ format: 'rgba32float' }] });
  progFFTFirst = await makePipeline('fft-first', mFFTFirst, { vs: 'vs', fs: 'fs', layout: [layoutFftFirst],
    primitive: strip, targets: [{ format: 'rgba32float' }, { format: 'rgba32float' }] });
  progFFT = await makePipeline('fft', mFFT, { vs: 'vs', fs: 'fs', layout: [layoutFft],
    primitive: strip, targets: [{ format: 'rgba32float' }, { format: 'rgba32float' }] });
  progFFTLast = await makePipeline('fft-last', mFFTLast, { vs: 'vs', fs: 'fs', layout: [layoutFftLast],
    primitive: strip, targets: [{ format: dispFmt }, { format: 'rgba16float' }, { format: dispFmt }, { format: 'rgba16float' }] });
  progJac = await makePipeline('jac', mJac, { vs: 'vs', fs: 'fs', layout: [layoutJac],
    primitive: strip, targets: [{ format: 'rgba16float' }] });
  progFoam = await makePipeline('foam', mFoam, { vs: 'vs', fs: 'fs', layout: [layoutFoam],
    primitive: strip, targets: [{ format: 'r16float' }, { format: 'r8unorm' }] });
  progPlume = await makePipeline('plume', mPlume, { vs: 'vs', fs: 'fs', layout: [layoutPlume],
    primitive: strip, targets: [{ format: 'rg16float' }] });
  for (const fmt of new Set([dispFmt, 'rgba16float', 'r16float'])){
    downPipes.set(fmt, await makePipeline('down-' + fmt, mDown, {
      vs: 'vs', fs: 'fs', layout: [layoutDown], primitive: strip, targets: [{ format: fmt }] }));
  }
  progDownCasc = await makePipeline('down-casc', mDownCasc, {
    vs: 'vs', fs: 'fs', layout: [layoutDownCasc], primitive: strip,
    targets: [{ format: dispFmt }, { format: 'rgba16float' }, { format: dispFmt }, { format: 'rgba16float' }] });
  progDownMisc = await makePipeline('down-misc', mDownMisc, {
    vs: 'vs', fs: 'fs', layout: [layoutDownMisc], primitive: strip,
    targets: [{ format: 'rgba16float' }, { format: 'r16float' }] });

  progProbe = await makePipeline('boat-probe', mProbe, { vs: 'vs', fs: 'fs', layout: [layoutG, layoutProbe1],
    primitive: strip, targets: [{ format: 'rgba32float' }] });

  progWater = await makePipeline('water', mWater, { vs: 'waterVS', fs: 'waterFS', layout: [layoutG, layoutWater1],
    buffers: radialBuffers, targets: [colorTarget(canvasFormat, 'alpha')], depthStencil: depthNormal });
  progWaterWire = await makePipeline('water-wire', mWater, { vs: 'waterVS', fs: 'waterFS', layout: [layoutG, layoutWater1],
    buffers: radialBuffers, targets: [colorTarget(canvasFormat, 'alpha')], depthStencil: depthNormal,
    primitive: { topology: 'line-list' } });
  /* предпроход сетки: пишет только глубину (маска цвета 0), цвет линий даёт линиям waterFS */
  progWaterDepth = await makePipeline('water-depth', mWater, { vs: 'waterVS', fs: 'waterFS', layout: [layoutG, layoutWater1],
    buffers: radialBuffers, targets: [{ format: canvasFormat, writeMask: 0 }], depthStencil: depthWire });

  progFloor = await makePipeline('floor', mFloor, { vs: 'floorVS', fs: 'floorFS', layout: [layoutG, layoutFloor1],
    buffers: radialBuffers, targets: [{ format: canvasFormat }], depthStencil: depthNormal });
  progFloorWire = await makePipeline('floor-wire', mFloor, { vs: 'floorVS', fs: 'floorFS', layout: [layoutG, layoutFloor1],
    buffers: radialBuffers, targets: [{ format: canvasFormat }], depthStencil: depthNormal,
    primitive: { topology: 'line-list' } });
  progFloorDepth = await makePipeline('floor-depth', mFloor, { vs: 'floorVS', fs: 'floorFS', layout: [layoutG, layoutFloor1],
    buffers: radialBuffers, targets: [{ format: canvasFormat, writeMask: 0 }], depthStencil: depthWire });

  progSky = await makePipeline('sky', mSky, { vs: 'vsFar', fs: 'fs', layout: [layoutG, layoutSky1],
    primitive: strip, targets: [{ format: canvasFormat }],
    depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less-equal' } });
  progFog = await makePipeline('sprayfog', mFog, { vs: 'vsFar', fs: 'fs', layout: [layoutG, layoutFog1],
    primitive: strip, targets: [{ format: 'rgba8unorm' }] });
  progFogComp = await makePipeline('fogcomp', mFogComp, { vs: 'vsFar', fs: 'fs', layout: [layoutFogComp],
    primitive: strip, targets: [colorTarget(canvasFormat, 'premult')] });
}
