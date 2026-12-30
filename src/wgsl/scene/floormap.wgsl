/* The map of heights of a floor (js/webgpu/scene/floor.js): FT_N x FT_N cells over the whole map, its first row in the north. Drawn once, when such a floor appears, into a layer of the texture whose layer 0 is the relief of
   the tile, and like it: r — height, here as a share from low to high, gb — its slope along x and z, from −1 to 1, but as (512 + 511 · slope) / 1023: level ground is level to the last
   digit, while 0.5 lies between two of the 1024 steps. Beside this text stands whatever defines fn mapHeight(u: vec2f) -> f32: the shader of the floor itself, which may ask mapOne.form, or common/mappoints.wgsl, which lays a surface by the numbers of a picture */
struct MapOne { sides: vec3f, form: i32 }   /* sides of the map along x and z, m; from low to high, m; which of the places of the floor it is */
@group(0) @binding(AUTO) var<uniform> mapOne: MapOne;
fn mapAt(u: vec2f) -> f32 { return clamp(mapHeight(u), 0.0, 1.0); }
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let u = at.xy / FT_N; let e = 0.5 / FT_N;   /* cell centre; the slope — a central difference over half a cell, as in the tile */
  let g = vec2f(mapAt(u + vec2f(e, 0.0)) - mapAt(u - vec2f(e, 0.0)), mapAt(u + vec2f(0.0, e)) - mapAt(u - vec2f(0.0, e))) * FT_N * mapOne.sides.z / mapOne.sides.xy;
  return vec4f(mapAt(u), (512.0 + 511.0 * clamp(g, vec2f(-1.0), vec2f(1.0))) / 1023.0, 1.0);
}
