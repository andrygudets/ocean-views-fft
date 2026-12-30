/* The spread light in place of the share that has left the pixel */
uniform sampler2D uShare, uWide;
in vec2 vUV;
out vec4 frag;
void main(){
  float w = texelFetch(uShare, ivec2(gl_FragCoord.xy), 0).r;
  vec4 s = textureLod(uWide, 0.5 * vUV + 0.5, 0.0);
  if (w <= 0.0 || s.a < 1e-4) discard;
  frag = vec4(w * toneNoise(s.rgb / s.a, (hash21(gl_FragCoord.xy) - 0.5) / 255.0), w);   /* noise against bands: that of the frame is spread away */
}
