/* Numbers for the shaders. A structure is described once, here in JavaScript: from the description comes its text for WGSL and the place of every field in the buffer, so the two cannot differ.
   gpuStruct('Frame', { time: 'f32', eye: 'vec3f', lamps: 'vec4f[8]' }) — wgsl: the text of the structure, a chunk that stands before the shader; gpuParams(struct, label) — a buffer of it: set({ name: value }) */
const PARAM_TYPES = { f32: [1, 1, 'f'], i32: [1, 1, 'i'], u32: [1, 1, 'u'], vec2f: [2, 2, 'f'], vec2i: [2, 2, 'i'], vec2u: [2, 2, 'u'], vec3f: [3, 4, 'f'], vec3i: [3, 4, 'i'], vec3u: [3, 4, 'u'],
  vec4f: [4, 4, 'f'], vec4i: [4, 4, 'i'], vec4u: [4, 4, 'u'], mat4x4f: [16, 4, 'f'] };   /* numbers, alignment in numbers, kind */
function gpuStruct(name, fields){
  const at = {}, lines = [];
  let end = 0;
  for (const n in fields){
    const [, type, many] = /^(\w+)(?:\[(\d+)\])?$/.exec(fields[n]) || [], known = PARAM_TYPES[type];
    /* the elements of an array in a uniform buffer stand 16 bytes apart: only types that fill them may be there */
    if (!known || (many && known[0] % 4)) fail(name + '.' + n + ': ' + L('type not allowed: ', 'недопустимый тип: ') + fields[n]);
    const [size, align, kind] = known, count = size * (many || 1);
    end = Math.ceil(end / align) * align;
    at[n] = { at: end, count, kind };
    end += count;
    lines.push(`  ${n}: ${many ? `array<${type}, ${many}>` : type},\n`);
  }
  return { name, at, bytes: Math.ceil(end / 4) * 16, wgsl: `struct ${name} {\n${lines.join('')}}\n` };
}
/* All writes of a frame come to the card before its first pass: a pass that runs several times in a frame with other numbers needs params of its own for each time */
function gpuParams(struct, label = struct.name){
  const room = new ArrayBuffer(struct.bytes), as = { f: new Float32Array(room), i: new Int32Array(room), u: new Uint32Array(room) }, p = gpuBuffer(label, struct.bytes, 'uniform to');
  p.set = values => {
    for (const n in values){
      const f = struct.at[n], v = values[n];
      if (!f) fail(struct.name + ': ' + L('no field ', 'нет поля ') + n);
      if (f.count === 1) as[f.kind][f.at] = v;
      else { if (v.length !== f.count) fail(`${struct.name}.${n}: ${v.length} ${L('numbers in place of', 'чисел вместо')} ${f.count}`); as[f.kind].set(v, f.at); }
    }
    device.queue.writeBuffer(p.buffer, 0, room);
  };
  return p;
}
