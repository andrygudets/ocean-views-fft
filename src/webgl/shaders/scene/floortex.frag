/* Floor tile: FT_N x FT_N cells per period of FT_T m, repeated over the world (webgl/scene/floortex.js). Drawn once —
   when the floor is turned on and when it becomes another one, then the mip levels. All noise lattices are closed over the
   period (a whole number of cells per period), the wave vectors of the ridges lie on the lattice of the period: the tile
   joins without a seam. Writes the tile relief and its slope (RGB10_A2) and the static albedo fields (RGBA8). Large
   basins and small humps — the same tile at scales ×8 and ×1/8 when read (floorRelief, common/scene.glsl). */
layout(location = 0) out vec4 oA;
layout(location = 1) out vec4 oB;

const float FT_K = 6.283185307 / FT_T;   /* wave number of one step of the period lattice, rad/m */
/* value noise with c cells per period (c — an integer), o — lattice shift in cells */
float vnT(vec2 p, float c, vec2 o){ return vnoiseP(p * (c / FT_T) + o, c); }

/* Tile relief, m: gentle humps (cell 21 m) and ridges. The ridges are curved: one mean direction, a smooth
   curvature of the coordinates bends them (25 m, patches ~43 m), the phase is also distorted by noise. Frequencies are
   rounded to the period: humps 6 cells (was 0.05 1/m), curvature 9 and 3 cells (0.07 and 0.025), ridges — vectors
   (8, 4) and (−10, 20) of lattice steps: lengths 14.3 and 5.7 m, direction 26.6° (was 14.0 and 5.5 m, 25.8°). */
float floorTile(vec2 p){
  float env = vnT(p, 6.0, vec2(0.0));
  vec2 w = p + 2.4 * vec2(vnT(p, 9.0, vec2(0.0)), vnT(p, 9.0, vec2(17.3)))
             + 25.0 * vec2(vnT(p, 3.0, vec2(3.1)), vnT(p, 3.0, vec2(9.4)));
  const vec2 kA = vec2(8.0, 4.0) * FT_K, kB = vec2(-10.0, 20.0) * FT_K;
  float dunes = 0.32 * sin(dot(w, kA) + 2.0 * vnT(p, 15.0, vec2(0.0))) * env
              + 0.12 * sin(dot(w, kB) + 3.0 * vnT(p, 41.0, vec2(0.0))) * (0.5 + 0.5 * env);
  return 1.2 * env + dunes * uFloorLook.x;
}

void main(){
  vec2 p = gl_FragCoord.xy * FT_D;   /* cell centre, m */
  float h = floorTile(p);
  /* slope — a central difference over half a cell: averaged over the cell, the mip levels do not flicker */
  float e = 0.5 * FT_D;
  vec2 g = vec2(floorTile(p + vec2(e, 0.0)) - floorTile(p - vec2(e, 0.0)),
                floorTile(p + vec2(0.0, e)) - floorTile(p - vec2(0.0, e))) / (2.0 * e);
  oA = vec4(clamp((h - FT_H0) / FT_HR, 0.0, 1.0), clamp(g / FT_SR * 0.5 + 0.5, 0.0, 1.0), 1.0);
  /* albedo fields: sand tone (7 cells, was fbm(p·0.055)); meadow field up to the threshold (the threshold — when reading,
     with the coarse scale); colony colour (42 cells, ~3 m); colony roughness — 53 cells: when read at a scale of ×1/8
     this is fbm(p·3.3), as it was */
  float grass = fbmP(p * (7.0 / FT_T) + 2.0, 7.0) + 0.30 * (vnT(p, 20.0, vec2(4.0)) - 0.5);
  oB = vec4(fbmP(p * (7.0 / FT_T), 7.0), clamp((grass + 0.2) / 1.3, 0.0, 1.0),
            vnT(p, 42.0, vec2(41.0)), fbmP(p * (53.0 / FT_T), 53.0));
}
