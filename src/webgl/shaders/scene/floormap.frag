/* The map of heights of a floor (webgl/scene/floortex.js): FT_N x FT_N cells over the whole map, its first row in the north. Drawn once, when such a floor appears, into layer 1 of the texture whose layer 0 is the relief of
   the tile, and like it: r — height, here as a share from low to high, gb — its slope along x and z, from −1 to 1, but as (512 + 511 · slope) / 1023: level ground is level to the last
   digit, while 0.5 lies between two of the 1024 steps. Before this text stands whatever defines float mapHeight(vec2 u): the shader of
   the floor itself or common/mappoints.glsl, which lays a surface by the numbers of a picture. */
uniform vec3 uMapK;   /* sides of the map along x and z, m; from low to high, m */
layout(location = 0) out vec4 oMap;
float mapAt(vec2 u){ return clamp(mapHeight(u), 0.0, 1.0); }
void main(){
  vec2 u = gl_FragCoord.xy / FT_N;   /* cell centre */
  /* the slope — a central difference over half a cell, as in the tile (scene/floortex.frag) */
  float e = 0.5 / FT_N;
  vec2 g = vec2(mapAt(u + vec2(e, 0.0)) - mapAt(u - vec2(e, 0.0)), mapAt(u + vec2(0.0, e)) - mapAt(u - vec2(0.0, e))) * FT_N * uMapK.z / uMapK.xy;
  oMap = vec4(mapAt(u), (512.0 + 511.0 * clamp(g, -1.0, 1.0)) / 1023.0, 1.0);
}
