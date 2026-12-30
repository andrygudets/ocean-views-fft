/* The waves of the frame, second half: the inverse FFT along Z and the assembly, a column of a cascade in each workgroup. A layer per cascade: displacement xyz, m, and λJxz; slopes, λJxx, λJzz; λJxz and the height once more — whoever needs
   only the height does not fetch 32-bit numbers. DISP_STORE, FOAM_STORE — the formats that this card can write (js/webgpu/ocean/targets.js) */
@group(0) @binding(AUTO) var<storage, read> lineA: array<vec4f>;
@group(0) @binding(AUTO) var<storage, read> lineB: array<vec4f>;
@group(0) @binding(AUTO) var dispOut: texture_storage_2d_array<DISP_STORE, write>;
@group(0) @binding(AUTO) var wavesOut: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(AUTO) var heightsOut: texture_storage_2d_array<FOAM_STORE, write>;
@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) i: u32, @builtin(workgroup_id) g: vec3u) {
  for (var k = 0u; k < 4u; k++) { let y = 4u * i + k; let o = 65536u * g.y + 256u * g.x + y; la[rev4(y)] = lineA[o]; lb[rev4(y)] = lineB[o]; }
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
