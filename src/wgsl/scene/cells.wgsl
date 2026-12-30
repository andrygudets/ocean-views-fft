/* What is known of a cell of the water mesh before it is drawn, a word a cell. Bit 0 — cut along the other diagonal: always the higher one, it lies along the crest (common to all its four corners, so nothing is torn);
   bit 3 — there may be foam or a breaking crest in it: only in such cells the foam pass counts anything (scene/waterfoam.wgsl). Bits 1 and 2 — for the light of lamps and for objects */
@group(0) @binding(AUTO) var<storage, read_write> cellsOut: array<u32>;
fn nodeAt(p: vec2u, k: u32) -> vec4f { return nodes[5u * (p.y * u32(cam.nodesW) + p.x) + k]; }
/* The corners and the middle, by a level of the fields as coarse as the cell */
fn foamAt(a: vec2f, b: vec2f, c: vec2f, d: vec2f) -> bool {
  let side = 0.5 * max(max(distance(a, b), distance(c, d)), max(distance(a, c), distance(b, d))); let l = max(log2(max(side, 1.0) * sea.foamN / TILE1_M), 0.0); let m = max(log2(max(side, 1.0) / 3.9) + 1.0, 2.0);
  let at = array<vec2f, 5>(a, b, c, d, 0.25 * (a + b + c + d));
  for (var k = 0; k < 5; k++) {
    let x = at[k] / TILE1_M;
    if (sea.foamAmt * textureSampleLevel(foamT, wrapS, x, l).r > 1e-4 || textureSampleLevel(foamT, wrapS, x, max(l, 3.0)).g > 1e-3) { return true; }
    if (sea.brk > 0.0 && textureSampleLevel(jacT, wrapS, x, m).a > sea.brkLow + 2e-5) { return true; }   /* the even mask of light wind is no crest */
  }
  return false;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) q: vec3u) {
  let n = vec2u(cam.grid); let p = q.xy;
  if (any(p >= n)) { return; }
  let x = vec2u(1u, 0u); let y = vec2u(0u, 1u);
  var w = select(0u, 1u, nodeAt(p, 0u).y + nodeAt(p + 1u, 0u).y > nodeAt(p + x, 0u).y + nodeAt(p + y, 0u).y);
  if (sea.foamK > 0.0 && foamAt(nodeAt(p, 1u).xy, nodeAt(p + x, 1u).xy, nodeAt(p + y, 1u).xy, nodeAt(p + 1u, 1u).xy)) { w |= 8u; }
  cellsOut[p.y * n.x + p.x] = w;
}
