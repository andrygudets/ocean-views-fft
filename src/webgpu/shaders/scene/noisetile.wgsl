var<private> frag: vec4f;
/* Tile of gradient noise for the foam pattern: 64 × 64 cells, 8 texels per cell, closed over its period; drawn once at load
   (webgl/scene/programs.js). R — noise (0.5·n + 0.5), G, B — its gradient by x and y (g/6 + 0.5). Read by fnoise and fnoiseD
   (scene/water.wgsl). Error of the bilinear fetch — ~3 % of the noise spread (numpy). */
const NT_CELLS: f32 = 64.0; const NT_PER: f32 = 8.0;
fn paint() {
  let p = pixel.xy / NT_PER;
  const e = 0.01;
  let n = gnoiseP(p, NT_CELLS);
  let g = vec2f(gnoiseP(p + vec2f(e, 0.0), NT_CELLS) - gnoiseP(p - vec2f(e, 0.0), NT_CELLS),
                gnoiseP(p + vec2f(0.0, e), NT_CELLS) - gnoiseP(p - vec2f(0.0, e), NT_CELLS)) / (2.0 * e);
  frag = vec4f(0.5 * n + 0.5, g / 6.0 + 0.5, 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = at; paint(); return frag; }
