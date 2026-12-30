/* What is known of a cell of the water mesh before it is drawn, a word a cell. Bit 0 — cut along the other diagonal: always the higher one, it lies along the crest (common to all its four corners, so nothing is torn);
   bit 3 — there may be foam or a breaking crest in it: only in such cells the foam pass counts anything (scene/waterfoam.wgsl). Bit 1 — the light of lamps may be
   seen there, bit 2 — a reflected ray may meet a thing, bit 4 — the floor or a thing may be seen in the water: which program of the water draws the cell (scene/kinds.wgsl) */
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
/* By the corners of the cell and the nodes next to them */
fn lampAt(p: vec2i) -> bool {
  for (var j = -1; j <= 2; j++) { for (var i = -1; i <= 2; i++) { let q = clamp(p + vec2i(i, j), vec2i(0), vec2i(cam.grid)); if (lampMarks[q.y * i32(cam.nodesW) + q.x] > 0u) { return true; } } }
  return false;
}
fn thingAt(p: vec2i) -> bool {
  for (var j = -1; j <= 2; j++) { for (var i = -1; i <= 2; i++) { let q = nodeAt(vec2u(clamp(p + vec2i(i, j), vec2i(0), vec2i(cam.grid))), 2u); if (q.x < q.y) { return true; } } }
  return false;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) q: vec3u) {
  let n = vec2u(cam.grid); let p = q.xy;
  if (any(p >= n)) { return; }
  let x = vec2u(1u, 0u); let y = vec2u(0u, 1u);
  var w = select(0u, 1u, nodeAt(p, 0u).y + nodeAt(p + 1u, 0u).y > nodeAt(p + x, 0u).y + nodeAt(p + y, 0u).y);
  if (sea.foamK > 0.0 && foamAt(nodeAt(p, 1u).xy, nodeAt(p + x, 1u).xy, nodeAt(p + y, 1u).xy, nodeAt(p + 1u, 1u).xy)) { w |= 8u; }
  if (mod1(sea.marks, 2.0) > 0.5 && lampAt(vec2i(p))) { w |= 2u; }
  if (sea.marks > 1.5 && thingAt(vec2i(p))) { w |= 4u; }
  for (var k = 0u; k < 4u; k++) { let c = p + vec2u(k & 1u, k >> 1u); let look = nodeAt(c, 2u); if (nodeAt(c, 3u).w > 0.0 || (sea.objOn > 0.5 && look.z < look.w)) { w |= 16u; } }
  cellsOut[p.y * n.x + p.x] = w;
}
