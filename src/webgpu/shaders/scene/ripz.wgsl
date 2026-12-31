/* Second half of the inverse FFT of the ripples, along Z: the finished fields, a layer per picture (scene/ripx.wgsl) */
@group(0) @binding(AUTO) var<storage, read> lineR: array<vec2u>;
@group(0) @binding(AUTO) var fieldOut: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) i: u32, @builtin(workgroup_id) g: vec3u) {
  for (var k = 0u; k < 4u; k++) { let y = 4u * i + k; let q = lineR[65536u * g.y + 256u * g.x + y]; la[rev4(y)] = vec4f(unpack2x16float(q.x), unpack2x16float(q.y)); }
  workgroupBarrier();
  fftLines(i, false);
  for (var k = 0u; k < 4u; k++) { let y = 4u * i + k; textureStore(fieldOut, vec2u(g.x, y), g.y, la[y]); }
}
