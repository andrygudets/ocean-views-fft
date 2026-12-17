/* Проходы рендера WebGPU, полноэкранный прямоугольник и понижение мип-уровней. */
function beginPass(enc, colorViews, opts = {}){
  const colorAttachments = colorViews.map(view => ({
    view,
    loadOp: opts.loadOp || 'load',
    storeOp: 'store',
    clearValue: opts.clearValue || { r: 0, g: 0, b: 0, a: 0 }
  }));
  const desc = { colorAttachments };
  if (opts.depthView){
    desc.depthStencilAttachment = {
      view: opts.depthView,
      depthClearValue: opts.depthClear ?? 1.0,
      depthLoadOp: opts.depthLoadOp || 'clear',
      depthStoreOp: 'store'
    };
  }
  return enc.beginRenderPass(desc);
}
function setGroups(pass, groups){
  for (let i = 0; i < groups.length; i++) if (groups[i]) pass.setBindGroup(i, groups[i]);
}
function fullscreen(pass, pipeline, groups){
  pass.setPipeline(pipeline);
  setGroups(pass, groups || []);
  pass.draw(4);
}
/* Понижение одного mip-уровня текстуры t (уровень i из уровня i-1, box 2x2): замена generateMipmap WebGL. */
function downOne(enc, t, i){
  const pipe = downPipes.get(t.format);
  if (!pipe) fail('Нет прохода понижения мип-уровня для формата ' + t.format);
  let bg = t.downBG[i];
  if (!bg){ bg = makeBG(layoutDown, [[0, resTex(t.level[i - 1])]]); t.downBG[i] = bg; }
  const pass = beginPass(enc, [t.level[i]]);
  pass.setPipeline(pipe);
  pass.setBindGroup(0, bg);
  pass.draw(4);
  pass.end();
}
/* Все mip-уровни каскадов (смещение и наклоны обоих) четырьмя целями за проход. */
function genCascadeMips(enc){
  for (const p of cascMipBG){
    const pass = beginPass(enc, p.targets);
    pass.setPipeline(progDownCasc);
    pass.setBindGroup(0, p.bg);
    pass.draw(4);
    pass.end();
  }
}
/* Mip-уровни якобиана (256..1) и пены (256..1): два верхних уровня пены (512, 256) отдельно, дальше вместе. */
function genMiscMips(enc, cur){
  downOne(enc, foamTex[cur], 1);
  downOne(enc, foamTex[cur], 2);
  const bgs = miscMipBG[cur];
  for (let k = 1; k <= bgs.length; k++){
    const pass = beginPass(enc, [jacTex.level[k], foamTex[cur].level[k + 2]]);
    pass.setPipeline(progDownMisc);
    pass.setBindGroup(0, bgs[k - 1]);
    pass.draw(4);
    pass.end();
  }
}
