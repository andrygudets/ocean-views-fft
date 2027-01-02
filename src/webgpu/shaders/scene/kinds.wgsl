/* Which program draws the water at a pixel: the kind of its triangle, by the cells of the screen under it (scene/cells.wgsl, scene/split.wgsl), each program does all that the ones before it do. 1 — plain, 2 — with foam, 3 — the floor or a thing may be seen in it, 4 — a thing may be mirrored too, 5 — lamps
   light it; where there is no water nothing is drawn. 6–10 — the same five near a body that makes waves. The kind is written as a depth, and each program goes over the screen at the depth of its own with the test "equal": what belongs to another the card leaves out before the shader. In a quad of
   2 × 2 at the border of two kinds both programs count all four, by their own places in the mesh, so the steps to the next pixel are right in both */
@fragment fn fsKind(@builtin(position) at: vec4f) -> @builtin(frag_depth) f32 {
  let g = textureLoad(placeT, vec2i(at.xy), 0).rg;
  if (g.r < 0x8000u) { discard; }
  let w = waterReady[triOf(g)].marks;
  return (select(0.0, 5.0, (w & 32u) != 0u) + select(select(select(select(1.0, 2.0, (w & 8u) != 0u), 3.0, (w & 16u) != 0u), 4.0, (w & 4u) != 0u), 5.0, (w & 2u) != 0u)) / 15.0;   /* fifteenths: whole steps of a depth of 16 bits */
}
/* The whole screen at the depth of a kind */
override WATER_KIND: f32 = 1.0;
@vertex fn vsKind(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, WATER_KIND / 15.0, 1.0); }
