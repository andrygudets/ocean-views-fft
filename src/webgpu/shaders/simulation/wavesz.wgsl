/* The waves of the frame, second half: the inverse FFT along Z and the assembly, a column of a cascade in each workgroup. A layer per cascade: displacement xyz, m, and λJxz; slopes, λJxx, λJzz; λJxz and the height once more — whoever needs
   only the height does not fetch 32-bit numbers. DISP_STORE, FOAM_STORE — the formats that this card can write (webgpu/ocean/targets.js) */
@group(0) @binding(AUTO) var<storage, read> lineA: array<vec2u>;
@group(0) @binding(AUTO) var<storage, read> lineS: array<f32>;
@group(0) @binding(AUTO) var<storage, read> lineB: array<vec2u>;
@group(0) @binding(AUTO) var dispOut: texture_storage_2d_array<DISP_STORE, write>;
@group(0) @binding(AUTO) var wavesOut: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(AUTO) var heightsOut: texture_storage_2d_array<FOAM_STORE, write>;
@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) i: u32, @builtin(workgroup_id) g: vec3u) {
  for (var k = 0u; k < 4u; k++) { let y = 4u * i + k; let o = 65536u * g.y + 256u * g.x + y; let a = lineA[o]; let b = lineB[o]; la[rev4(y)] = vec4f(unpack2x16snorm(a.x), unpack2x16snorm(a.y)) * lineS[256u * g.y + y]; lb[rev4(y)] = vec4f(unpack2x16float(b.x), unpack2x16float(b.y)); }
  workgroupBarrier();
  fftLines(i, true);
  let l = sea.chop;
  for (var k = 0u; k < 4u; k++) {
    let y = 4u * i + k; let a = la[y]; let b = lb[y]; let at = vec2u(g.x, y); let d = vec4f(-l * a.y, a.x, -l * a.z, l * a.w);
    textureStore(dispOut, at, g.y, d);
    textureStore(wavesOut, at, g.y, vec4f(b.xy, l * b.zw));
    textureStore(heightsOut, at, g.y, vec4f(d.w, d.y, 0.0, 0.0));
  }
}
/* The second half of mainOrbit (wavesx.wgsl) */
@group(0) @binding(AUTO) var<storage, read> orbitLines: array<vec2u>;
@group(0) @binding(AUTO) var<storage, read> orbitWin: array<vec4i>;
@group(0) @binding(AUTO) var<storage, read_write> orbitOut: array<vec2u>;
@compute @workgroup_size(64) fn mainOrbit(@builtin(local_invocation_index) i: u32, @builtin(workgroup_id) g: vec3u) {
  for (var k = 0u; k < 4u; k++) { let y = 4u * i + k; let o = 16384u * g.y + 32u * y + g.x; let v = orbitLines[o]; let w = orbitLines[o + 8192u]; la[rev4(y)] = vec4f(unpack2x16float(v.x), unpack2x16float(v.y)); lb[rev4(y)] = vec4f(unpack2x16float(w.x), unpack2x16float(w.y)); }
  workgroupBarrier(); fftLines(i, true);
  if (i < 32u) { let y = u32(orbitWin[g.y / 2u].y + i32(i)) & 255u; let o = 2048u * g.y + 32u * i + g.x; orbitOut[o] = vec2u(pack2x16float(la[y].xy), pack2x16float(la[y].zw)); orbitOut[o + 1024u] = vec2u(pack2x16float(lb[y].xy), pack2x16float(lb[y].zw)); }
}
