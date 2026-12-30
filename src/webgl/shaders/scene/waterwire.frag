/* The mesh of the water in the wire mode: lines are coloured by height (trough dark, crest light), orange — the breaking zone */
uniform vec4 uOver;     /* x — 1 / (half of Hs + 0.3 m) */
in vec3 vWorld;
in float vBreak;
out vec4 frag;
void main(){
  float hW = clamp(vWorld.y * uOver.x, -1.0, 1.0) * 0.5 + 0.5;
  vec3 cW = mix(vec3(0.10, 0.45, 0.60), vec3(0.75, 0.95, 1.00), hW);
  cW = mix(cW, vec3(1.0, 0.55, 0.15), clamp(vBreak * 1.5, 0.0, 1.0));
  frag = vec4(toneOf(cW), 1.0);
}