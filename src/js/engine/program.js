/* Шейдерные модули, раскладки привязок и конвейеры WebGPU. */
function entryU(b){ return { binding: b, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }; }
function entryT(b, sampleType){ return { binding: b, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
                                         texture: { sampleType: sampleType || 'float', viewDimension: '2d' } }; }
function entryS(b){ return { binding: b, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } }; }
function makeLayout(entries){ return device.createBindGroupLayout({ entries }); }
const resBuf = buf => ({ buffer: buf, offset: 0, size: buf.size });
const resTex = view => view;
const resSamp = s => s;
function makeBG(layout, entries){
  return device.createBindGroup({
    layout,
    entries: entries.map(([binding, resource]) => ({ binding, resource }))
  });
}
function uniformBuffer(size){ return device.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); }

function colorTarget(format, blend){
  const t = { format };
  if (blend === 'alpha'){
    t.blend = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                alpha: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' } };
  } else if (blend === 'premult'){
    t.blend = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' } };
  }
  return t;
}

async function makeModule(name, code){
  const mod = device.createShaderModule({ label: name, code });
  const info = await mod.getCompilationInfo();
  const errs = info.messages.filter(m => m.type === 'error');
  if (errs.length)
    fail('Ошибка шейдера «' + name + '»:\n' + errs.map(m => m.lineNum + ':' + m.linePos + ' ' + m.message).join('\n'));
  return mod;
}

async function makePipeline(label, module, desc){
  const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: desc.layout || [] });
  const pdesc = {
    label,
    layout: pipelineLayout,
    vertex: { module, entryPoint: desc.vs || 'vs', buffers: desc.buffers || [] },
    primitive: desc.primitive || { topology: 'triangle-list' },
    multisample: { count: 1 }
  };
  if (desc.fs !== false)
    pdesc.fragment = { module, entryPoint: desc.fs || 'fs', targets: desc.targets || [] };
  if (desc.depthStencil) pdesc.depthStencil = desc.depthStencil;
  return device.createRenderPipelineAsync(pdesc);
}
