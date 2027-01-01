/* The light pass of the water: which triangle of the surface (scene/split.wgsl) stands at the pixel, and the depth. Every pixel of the water is then counted once, over the screen (fromMesh, scene/watermesh.wgsl).
   The floor and the things are drawn in the same pass and put 0 where they stand before the water: what is hidden is then not counted at all.
   Two whole numbers of 16 bits: 0x8000 + the lower 15 bits of the number of the triangle among those that stay; its upper bits, in bit 14 the foam under it, in bit 13 what a body changes */
fn cornerOf(i: u32, k: u32) -> vec4f { if (k == 0u) { return waterTris[i].a; } if (k == 1u) { return waterTris[i].b; } return waterTris[i].c; }
fn farOf(i: u32, k: u32) -> f32 { var p = restsOf(waterTris[i].at); return dot(p[k] - cam.eyeXZ, cam.fanF); }
struct Corner { @invariant @builtin(position) at: vec4f, @location(0) @interpolate(flat) id: vec2u, @location(1) far: f32 }
@vertex fn vs(@builtin(vertex_index) v: u32) -> Corner {
  let n = v / 3u; let i = waterSeen[n]; let k = v % 3u;
  return Corner(cam.vp * vec4f(cornerOf(i, k).xyz, 1.0), vec2u(0x8000u | (n & 0x7FFFu), (n >> 15u) | (((waterReady[n].marks >> 3u) & 1u) << 14u) | (((waterReady[n].marks >> 5u) & 1u) << 13u)), farOf(i, k));
}
@fragment fn fs(q: Corner) -> @location(0) vec2u { if (q.far > sea.fanR) { discard; } return q.id; }   /* the sea ends along a line across the view, not by the sides of its triangles */
/* The same triangles in the wire mode (scene/wire.wgsl), at the very same depth: a crest hides what is behind it, and through the water the floor and the things are seen. Coloured by the height, from the troughs to the crests; orange — where the crest breaks */
struct Wire { @invariant @builtin(position) at: vec4f, @location(0) q: vec3f, @location(1) world: vec3f, @location(2) lip: f32 }
@vertex fn vsWire(@builtin(vertex_index) v: u32) -> Wire {
  let c = cornerOf(waterSeen[v / 3u], v % 3u); let w = c.xyz;
  return Wire(cam.vp * vec4f(w, 1.0), CORNERS[v % 3u], w, length(unpack2x16float(bitcast<u32>(c.w))));
}
@fragment fn fsWire(q: Wire) -> @location(0) vec4f {
  let line = wireShare(q.q); let h = clamp(q.world.y * sea.over.x, -1.0, 1.0) * 0.5 + 0.5;
  let tint = mix(mix(vec3f(0.10, 0.45, 0.60), vec3f(0.75, 0.95, 1.0), h), vec3f(1.0, 0.55, 0.15), clamp(1.5 * q.lip, 0.0, 1.0));
  let body = toneOf(tint * 0.45 * wireFacet(q.world)); let part = select(0.35, 0.62, sea.bottom + sea.objOn > 0.5 && cam.isUnder < 0.5);   /* a skin between the lines: by it the waves are seen as a shape, and what lies under them from the air is dimmer than their own mesh */
  return vec4f(mix(body * part, toneOf(tint), line), mix(part, 1.0, line));
}
