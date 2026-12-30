/* Programs: compute and drawing. A shader declares what it reads and writes as
     @group(0) @binding(AUTO) var<uniform> frame: Frame;
   The numbers in place of AUTO are given here, in the order of the text, for the shared chunks know nothing of each other; a pass names the things (passes.js). The layout of the bindings is made from the same
   lines, so it stands in one place only: the shader.
   The programs are built all at once, in the background: gpuBuilt() waits for them and stops at the first shader that does not compile */
const gpuPrograms = new Set();
let gpuBuilding = [];
/* The shared chunks declare all that a shader may use. A program keeps only what its entries reach: functions, constants, variables, structures and with them the bindings; so it needs nothing that it does not read, and compiles faster.
   code — without comments (build.py) */
function gpuReach(code, entries){
  const parts = [], known = new Map();
  for (let i = 0, from = 0, deep = 0; i < code.length; i++){
    const c = code[i];
    if (c === '{') deep++;
    if (c === '}') deep--;
    if (deep || (c !== ';' && c !== '}')) continue;
    const text = code.slice(from, i + 1), name = /^(?:\s|;|@\w+(?:\([^)]*\))?)*(?:fn|struct|const|override|alias|var(?:<[^>]*>)?)\s+(\w+)/.exec(text);
    const part = { text, kept: !name && /\w/.test(text) };
    parts.push(part);
    if (name) known.set(name[1], part);
    from = i + 1;
  }
  const next = entries.map(n => known.get(n) || fail(L('No entry in the shader: ', 'В шейдере нет входа: ') + n));
  for (const p of next){
    if (p.kept) continue;
    p.kept = true;
    for (const w of p.text.match(/(?<![\w.])[A-Za-z_]\w*\b(?!\s*:)/g)){ const q = known.get(w); if (q && !q.kept) next.push(q); }
  }
  return parts.filter(p => p.kept).map(p => p.text).join('');
}
const BINDING = /@group\(0\)\s*@binding\(AUTO\)\s*var(?:<([^>]*)>)?\s+(\w+)\s*:\s*([^;]+);/g;

/* One line of the layout. kind — what stands in var<…>, type — of the variable */
function gpuEntry(label, code, name, kind, type){
  const wrong = () => fail(`${label}, ${name}: ${L('unknown kind of binding: ', 'неизвестный вид привязки: ')}${type}`);
  if (kind === 'uniform') return { buffer: { type: 'uniform' } };
  if (kind) return { buffer: { type: /read_write/.test(kind) ? 'storage' : 'read-only-storage' } };
  if (type === 'sampler') return { sampler: { type: 'filtering' } };
  const [, base, inside] = /^(\w+)(?:<(.*)>)?$/.exec(type) || wrong();
  const viewDimension = /_2d_array$/.test(base) ? '2d-array' : /_3d$/.test(base) ? '3d' : /_2d$/.test(base) ? '2d' : wrong();
  if (base.startsWith('texture_storage_')){
    const [format, access] = inside.split(',').map(s => s.trim());
    return { storageTexture: { format, viewDimension, access: { write: 'write-only', read: 'read-only', read_write: 'read-write' }[access] || wrong() } };
  }
  if (base.startsWith('texture_depth_')) return { texture: { sampleType: 'depth', viewDimension } };
  /* 32-bit textures cannot be filtered everywhere: one that is only read by textureLoad does not ask for it. A texture handed to a function may be filtered there */
  const filtered = code.replace(BINDING, '').replace(new RegExp(`texture(Load|Dimensions)\\(\\s*${name}\\b`, 'g'), '').search(new RegExp(`\\b${name}\\b`)) >= 0;
  return { texture: { sampleType: { f32: filtered ? 'float' : 'unfilterable-float', u32: 'uint', i32: 'sint' }[inside] || wrong(), viewDimension } };
}
function gpuProgram(label, source, reached, compute, build){
  const code = (compute ? '' : 'diagnostic(off, derivative_uniformity);\n') + gpuReach(source.replace(/\w+_STORE\b/g, w => STORES[w] || w), reached);   /* some pixels leave a shader early: the others do with what the quad gives */
  const names = [], entries = [], stored = new Set();   /* stored — names of the textures that it writes by textureStore */
  const text = code.replace(BINDING, (line, kind, name, type) => {
    const entry = gpuEntry(label, code, name, kind, type.trim()), written = entry.storageTexture || (entry.buffer && entry.buffer.type === 'storage');
    entries.push({ binding: names.length, visibility: compute ? GPUShaderStage.COMPUTE : GPUShaderStage.FRAGMENT | (written ? 0 : GPUShaderStage.VERTEX), ...entry });
    names.push(name);
    if (entry.storageTexture) stored.add(name);
    return line.replace('AUTO', names.length - 1);
  });
  const p = { label, names, stored, groups: new Map(), pipeline: null, layout: device.createBindGroupLayout({ label, entries }) };
  gpuPrograms.add(p);
  const module = device.createShaderModule({ label, code: text }), layout = device.createPipelineLayout({ label, bindGroupLayouts: [p.layout] });
  gpuBuilding.push((async () => {
    const made = build(module, layout, text).then(q => { p.pipeline = q; }, e => e);   /* looked at after the messages of the compiler: they say more */
    const bad = (await module.getCompilationInfo()).messages.filter(m => m.type === 'error'), e = await made, lines = text.split('\n');
    if (bad.length) return L('Shader error "', 'Ошибка шейдера «') + label + L('":\n', '»:\n') + bad.map(m => `${m.lineNum}:${m.linePos} ${m.message}\n${(lines[m.lineNum - 1] || '').trim()}`).join('\n');
    return e ? L('Program error "', 'Ошибка программы «') + label + L('":\n', '»:\n') + e.message : '';
  })());
  return p;
}
/* Programs that a page may never need, made when they are first asked for: make() gives a list of them. Until they are built (gpuWaits) their pipelines are null, and nobody draws by them */
const gpuLate = new Set();
function gpuLater(make){
  let all = null;
  return () => {
    if (!all){ all = make(); gpuBuilt(); for (const p of all) gpuLate.add(p); }
    return all;
  };
}
const gpuWaits = () => { for (const p of gpuLate) if (p.pipeline) gpuLate.delete(p); return gpuLate.size > 0; };
async function gpuBuilt(){
  const all = gpuBuilding;
  gpuBuilding = [];
  const wrong = (await Promise.all(all)).find(text => text);
  if (wrong) fail(wrong);
}

const gpuCompute = (label, code, entryPoint = 'main') =>
  gpuProgram(label, code, [entryPoint], true, (module, layout) => device.createComputePipelineAsync({ label, layout, compute: { module, entryPoint } }));

/* A program that draws. targets — formats of the colours, or { format, blend }: 'alpha' — normal transparency, 'premul' — premultiplied, 'most' — the larger of the two; depth — null, or { format, write, compare }; the
   vertices have no buffers, a shader reads them itself by their number; vs, fs — names of the entries, fs null — depth only; constants — { NAME: value } of the overrides of the shader (override, WGSL): what a program does not do is not in it at all.
   Those that the shader does not reach are left out */
const PROGRAM_BLEND = { alpha: ['src-alpha', 'one-minus-src-alpha', 'add'], premul: ['one', 'one-minus-src-alpha', 'add'], most: ['one', 'one', 'max'] };
function gpuRender(label, code, { targets = [], depth = null, topology = 'triangle-list', cull = 'none', vs = 'vs', fs = 'fs', constants = {} }){
  const colour = t => {
    if (typeof t === 'string') return { format: t };
    const [srcFactor, dstFactor, operation] = PROGRAM_BLEND[t.blend], part = { srcFactor, dstFactor, operation };
    return { format: t.format, blend: { color: part, alpha: part } };
  };
  return gpuProgram(label, code, fs ? [vs, fs] : [vs], false, (module, layout, text) => { const set = Object.fromEntries(Object.entries(constants).filter(([n]) => new RegExp(`\\boverride\\s+${n}\\b`).test(text)));
    return device.createRenderPipelineAsync({ label, layout, vertex: { module, entryPoint: vs, constants: set }, primitive: { topology, cullMode: cull },
    ...(fs ? { fragment: { module, entryPoint: fs, targets: targets.map(colour), constants: set } } : {}),
    ...(depth ? { depthStencil: { format: depth.format || 'depth32float', depthWriteEnabled: depth.write !== false, depthCompare: depth.compare || 'less-equal' } } : {}) }); });
}
