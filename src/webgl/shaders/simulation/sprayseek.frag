/* Where there is any flying spray at all: a cell of the sea for a pixel, uSeekN x uSeekN of them on the tile of the first cascade. r — the most of the density of the plumes in it (simulation/plume.frag). Not the mask of breaking: in light
   wind its soft edge is a little above 0 all over the sea. Read back (webgl/ocean/sprayseek.js) */
uniform sampler2D uPlume;
uniform float uSeekN;
out vec4 frag;
void main(){
  vec2 at = floor(gl_FragCoord.xy);
  float most = 0.0;
  for (int j = 0; j < 8; j++) for (int i = 0; i < 8; i++) most = max(most, plumeSample(uPlume, (at + (vec2(i, j) + 0.5) / 8.0) / uSeekN).r);   /* every second texel each way, between two of them */
  frag = vec4(most, 0.0, 0.0, 1.0);
}
