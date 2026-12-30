/* Floor tile: FT_N x FT_N cells per period of FT_T m, repeated over the world (webgl/scene/floortex.js). Drawn once —
   when the floor is turned on and when it becomes another one, then the mip levels. All noise lattices are closed over the
   period (a whole number of cells per period), the wave vectors of the ridges lie on the lattice of the period: the tile
   joins without a seam. Writes the tile relief and its slope (RGB10_A2) and the static albedo fields (RGBA8). Large
   basins and small humps — the same tile at scales ×8 and ×1/8 when read (floorRelief, common/scene.wgsl). */
var<private> oA: vec4f;
var<private> oB: vec4f;

const FT_K: f32 = 6.283185307 / FT_T;   /* wave number of one step of the period lattice, rad/m */
/* value noise with c cells per period (c — an integer), o — lattice shift in cells */
fn vnT(p: vec2f, c: f32, o: vec2f) -> f32 { return vnoiseP(p * (c / FT_T) + o, c); }

/* Tile relief, m: gentle humps (cell 21 m) and ridges. The ridges are curved: one mean direction, a smooth
   curvature of the coordinates bends them (25 m, patches ~43 m), the phase is also distorted by noise. Frequencies are
   rounded to the period: humps 6 cells (was 0.05 1/m), curvature 9 and 3 cells (0.07 and 0.025), ridges — vectors
   (8, 4) and (−10, 20) of lattice steps: lengths 14.3 and 5.7 m, direction 26.6° (was 14.0 and 5.5 m, 25.8°). */
fn floorTile(p: vec2f) -> f32 {
  let env = vnT(p, 6.0, vec2f(0.0));
  let w = p + 2.4 * vec2f(vnT(p, 9.0, vec2f(0.0)), vnT(p, 9.0, vec2f(17.3)))
             + 25.0 * vec2f(vnT(p, 3.0, vec2f(3.1)), vnT(p, 3.0, vec2f(9.4)));
  const kA = vec2f(8.0, 4.0) * FT_K; const kB = vec2f(-10.0, 20.0) * FT_K;
  let dunes = 0.32 * sin(dot(w, kA) + 2.0 * vnT(p, 15.0, vec2f(0.0))) * env
              + 0.12 * sin(dot(w, kB) + 3.0 * vnT(p, 41.0, vec2f(0.0))) * (0.5 + 0.5 * env);
  return 1.2 * env + dunes * sea.floorLook.x;
}

fn paint() {
  let p = pixel.xy * FT_D;   /* cell centre, m */
  let h = floorTile(p);
  /* slope — a central difference over half a cell: averaged over the cell, the mip levels do not flicker */
  let e = 0.5 * FT_D;
  let g = vec2f(floorTile(p + vec2f(e, 0.0)) - floorTile(p - vec2f(e, 0.0)),
                floorTile(p + vec2f(0.0, e)) - floorTile(p - vec2f(0.0, e))) / (2.0 * e);
  oA = vec4f(clamp((h - FT_H0) / FT_HR, 0.0, 1.0), clamp(g / FT_SR * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)), 1.0);
  /* albedo fields: sand tone (7 cells, was fbm(p·0.055)); meadow field up to the threshold (the threshold — when reading,
     with the coarse scale); colony colour (42 cells, ~3 m); colony roughness — 53 cells: when read at a scale of ×1/8
     this is fbm(p·3.3), as it was */
  let grass = fbmP(p * (7.0 / FT_T) + 2.0, 7.0) + 0.30 * (vnT(p, 20.0, vec2f(4.0)) - 0.5);
  oB = vec4f(fbmP(p * (7.0 / FT_T), 7.0), clamp((grass + 0.2) / 1.3, 0.0, 1.0),
            vnT(p, 42.0, vec2f(41.0)), fbmP(p * (53.0 / FT_T), 53.0));
}
struct Out { @location(0) oA: vec4f, @location(1) oB: vec4f }
@fragment fn fs(@builtin(position) at: vec4f) -> Out { pixel = at; paint(); return Out(oA, oB); }
