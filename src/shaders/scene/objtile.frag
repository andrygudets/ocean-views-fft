/* Marks of the picture for the refracted rays: a pixel is a square of 16 × 16 of its pixels. x — the way to the nearest object there, y — to the farthest, m; 0 — nothing */
uniform highp sampler2D uDepA;
uniform vec2 uObjQ, uWide, uPanel;          /* as in objpack.frag */
out vec4 frag;
void main(){
  ivec2 at = ivec2(gl_FragCoord.xy) * 16, n = ivec2(uPanel);
  vec2 r = vec2(1e4, 0.0);
  for (int j = 0; j < 16; j++) for (int i = 0; i < 16; i++){
    ivec2 p = at + ivec2(i, j);
    if (p.x >= n.x || p.y >= n.y) continue;
    float z = texelFetch(uDepA, p, 0).r;
    if (z >= 1.0) continue;
    float w = uObjQ.y * length(vec3(((vec2(p) + 0.5) / uPanel * 2.0 - 1.0) * uWide, 1.0)) / (2.0 * z - 1.0 + uObjQ.x);
    r = vec2(min(r.x, w), max(r.y, w));
  }
  frag = vec4(r.y > 0.0 ? r : vec2(0.0), 0.0, 1.0);
}
