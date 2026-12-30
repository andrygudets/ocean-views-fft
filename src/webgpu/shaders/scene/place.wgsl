/* The light pass of the water mesh: which cell and which of its two triangles stands at the pixel, and the depth. Every pixel of the water is then counted once, over the screen (fromMesh, scene/watermesh.wgsl).
   The floor and the things are drawn in the same pass and put 0 where they stand before the water: what is hidden is then not counted at all.
   Two whole numbers of 16 bits: the column and in the upper 4 bits 8 + 2 · (bit 0 of the cell) + triangle; the row, in bit 14 the foam of the cell */
struct Corner { @builtin(position) at: vec4f, @location(0) way: vec2f, @location(1) @interpolate(flat) cell: vec3u }
@vertex fn vs(@builtin(vertex_index) v: u32) -> Corner {
  let cols = u32(cam.grid.x); let c = v / 6u; let cell = vec2u(c % cols, c / cols); let bits = cells[c];
  let k = ((array<u32, 6>(0u, 1u, 3u, 3u, 1u, 2u))[v % 6u] + (bits & 1u)) & 3u; let way = vec2u(k >> 1u, select(0u, 1u, k == 1u || k == 2u)); let p = cell + way;
  return Corner(cam.vp * vec4f(nodes[5u * (p.y * u32(cam.nodesW) + p.x)].xyz, 1.0), vec2f(way), vec3u(cell, bits));
}
@fragment fn fs(q: Corner) -> @location(0) vec2u {
  let far = select(q.way.y > q.way.x, q.way.x + q.way.y > 1.0, (q.cell.z & 1u) == 0u);
  return vec2u(q.cell.x | ((8u + 2u * (q.cell.z & 1u) + select(0u, 1u, far)) << 12u), q.cell.y | (((q.cell.z >> 3u) & 1u) << 14u));
}
