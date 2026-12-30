out vec4 frag;
/* Tile of gradient noise for the foam pattern: 64 × 64 cells, 8 texels per cell, closed over its period; drawn once at load
   (webgl/scene/programs.js). R — noise (0.5·n + 0.5), G, B — its gradient by x and y (g/6 + 0.5). Read by fnoise and fnoiseD
   (scene/water.frag). Error of the bilinear fetch — ~3 % of the noise spread (numpy). */
const float NT_CELLS = 64.0, NT_PER = 8.0;
void main(){
  vec2 p = gl_FragCoord.xy / NT_PER;
  const float e = 0.01;
  float n = gnoiseP(p, NT_CELLS);
  vec2 g = vec2(gnoiseP(p + vec2(e, 0.0), NT_CELLS) - gnoiseP(p - vec2(e, 0.0), NT_CELLS),
                gnoiseP(p + vec2(0.0, e), NT_CELLS) - gnoiseP(p - vec2(0.0, e), NT_CELLS)) / (2.0 * e);
  frag = vec4(0.5 * n + 0.5, g / 6.0 + 0.5, 1.0);
}
