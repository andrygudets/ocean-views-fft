@group(0) @binding(AUTO) var jacOut: texture_storage_2d<rgba16float, write>;
/* Components of the smoothed Jacobian J = (1 - A)(1 - B) - C^2 on the coarse cascade tile, once per frame:
   A = λJxx, B = λJzz, C = λJxz, the sum of the coarse and the middle cascades. The cell centres coincide with the cells of the coarse
   cascade, its part is taken exactly; the middle cascade — from mip level LODJ at the same world point; the fine one (waves below 7 m) averages to zero over such a cell.
   Components are stored, not J itself: interpolating J would put its minima on the cell grid (~3.9 m),
   and the crest-top mask in foam.wgsl would tie foam birth to a regular lattice. */
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) q: vec3u) {
  let ij = vec2i(q.xy);
  let u2 = tile2((vec2f(ij) + 0.5) / TEX_N * TILE1_M);
  let n1 = textureLoad(wavesT, ij, 0, 0); let n2 = textureSampleLevel(wavesT, wrapS, u2, 1, LODJ);
  let c = textureLoad(heightsT, ij, 0, 0).x + textureSampleLevel(heightsT, wrapS, u2, 1, LODJ).x;
  let j = vec3f(n1.z + n2.z, n1.w + n2.w, c);
  /* 4th channel — the breaking mask: the soft foam birth threshold (the same ramp as the white water). Its mip levels give the smooth field m of common/breakfield.wgsl */
  textureStore(jacOut, ij, vec4f(j, 1.0 - smoothstep(sea.jT - 0.15, sea.jT + 0.02, (1.0 - j.x) * (1.0 - j.y) - j.z * j.z)));
}
