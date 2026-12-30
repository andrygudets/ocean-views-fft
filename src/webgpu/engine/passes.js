/* The frame: all its passes go into one list of commands, from gpuBegin() to gpuEnd(). bind — { name in the shader: texture, view, buffer, params or sampler } (resources.js, params.js) */
let gpuList = null;
function gpuBegin(){ gpuList = device.createCommandEncoder({ label: 'frame' }); }
function gpuEnd(){ device.queue.submit([gpuList.finish()]); gpuList = null; for (const f of gpuAfter.splice(0)) f(); }
const gpuAfter = [];   /* what waits for the commands of the frame to go out */
/* The contents of a buffer some frames later, for what changes slowly: nothing that is drawn may hang on it. ask(note) — inside a frame; got(ArrayBuffer, note) — with each answer. A question is dropped while all three buffers are on their way */
function gpuTell(buffer, got){
  const free = [0, 1, 2].map(k => gpuBuffer(buffer.label + ', told ' + k, buffer.bytes, 'to read'));
  return { ask(note){
    const b = free.pop();
    if (!b) return;
    gpuList.copyBufferToBuffer(buffer.buffer, 0, b.buffer, 0, buffer.bytes);
    gpuAfter.push(() => b.buffer.mapAsync(GPUMapMode.READ).then(() => { got(b.buffer.getMappedRange().slice(0), note); b.buffer.unmap(); free.push(b); }, () => {}));   /* the ocean has been freed meanwhile */
  } };
}

/* What the shaders know by one and the same name in every pass (webgpu/shaders/common/header.wgsl): the numbers, the samplers, the textures of the frame. A pass names only what it reads otherwise and what it writes */
const gpuThings = {};
/* What stands behind a name. A texture with mips is written at one level only: at the first, if no view of another one is given */
function gpuBound(p, n, o){
  if (o.sampler) return o.sampler;
  if (o.buffer) return { buffer: o.buffer };
  return p.stored.has(n) && o.levels > 1 ? gpuView(o, 0, o.layers ? -1 : 0).view : o.view;
}
/* The group of bindings of program p. The same things give the same group: it is made once */
function gpuGroup(p, bind = {}){
  const given = p.names.map(n => bind[n] || gpuThings[n] || fail(`${p.label}: ${L('nothing is given for ', 'ничего не дано для ')}${n}`)), key = given.map(o => o.id).join();
  if (!p.groups.has(key)) p.groups.set(key, device.createBindGroup({ label: p.label, layout: p.layout,
    entries: p.names.map((n, binding) => ({ binding, resource: gpuBound(p, n, given[binding]) })) }));
  return p.groups.get(key);
}

/* Compute: steps — [{ prog, bind, size }], one after another; size — workgroups [x, y, z], or { buffer, at }: the card reads them itself from there, at — bytes */
function gpuRun(label, steps){
  const pass = gpuList.beginComputePass({ label });
  for (const { prog, bind, size } of steps){
    pass.setPipeline(prog.pipeline);
    pass.setBindGroup(0, gpuGroup(prog, bind));
    if (size.buffer) pass.dispatchWorkgroupsIndirect(size.buffer.buffer, size.at || 0); else pass.dispatchWorkgroups(...size);
  }
  pass.end();
}

/* Drawing. targets — textures or views, or { to, clear: [r, g, b, a] }: without clear what stands there is kept; depth — a texture or { to, clear: true }; viewport — [x, y, w, h, near, far], scissor — [x, y, w, h], from
   the upper left corner; draws — [{ prog, bind, count, instances, first — number of the first instance, from: { buffer, at } — the card reads the four numbers itself, index — a buffer of 32-bit numbers of the vertices: then there are five of them in from }]; count — vertices, 3 by default: one
   triangle over the whole target */
function gpuPass(label, { targets = [], depth = null, viewport = null, scissor = null, draws }){
  const pass = gpuList.beginRenderPass({ label,
    colorAttachments: targets.map(t => ({ view: (t.to || t).view, storeOp: 'store', ...(t.clear ? { loadOp: 'clear', clearValue: t.clear } : { loadOp: 'load' }) })),
    ...(depth ? { depthStencilAttachment: { view: (depth.to || depth).view, depthStoreOp: 'store', ...(depth.clear ? { depthLoadOp: 'clear', depthClearValue: 1 } : { depthLoadOp: 'load' }) } } : {}) });
  if (viewport) pass.setViewport(...viewport.slice(0, 4), viewport[4] ?? 0, viewport[5] ?? 1);
  if (scissor) pass.setScissorRect(...scissor);
  for (const { prog, bind, count = 3, instances = 1, first = 0, from, index } of draws){
    pass.setPipeline(prog.pipeline);
    pass.setBindGroup(0, gpuGroup(prog, bind));
    if (index){ pass.setIndexBuffer(index.buffer, 'uint32'); pass.drawIndexedIndirect(from.buffer.buffer, from.at || 0); }
    else if (from) pass.drawIndirect(from.buffer.buffer, from.at || 0); else pass.draw(count, instances, 0, first);
  }
  pass.end();
}
