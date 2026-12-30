/* The scattered light of the frame, a quarter of its width and height: rgb — how the frame differs from the water alone, by the share that is spread, a — the share */
uniform sampler2D uFrame;
uniform highp sampler2D uDepthT;
out vec4 frag;
void main(){
  ivec2 n = textureSize(uDepthT, 0), p = 4 * ivec2(gl_FragCoord.xy);
  vec4 s = vec4(0.0);
  for (int i = 0; i < 4; i++){
    ivec2 a = min(p + ivec2(1 + 2 * (i & 1), 2 * (i >> 1)), n - 1);
    vec3 c = texelFetch(uFrame, a, 0).rgb;
    vec3 body;
    float top, w = softShare((vec2(a) + 0.5) / vec2(n) * 2.0 - 1.0, texelFetch(uDepthT, a, 0).r, top, body);
    s += w * vec4(clamp((TONE_OUT > 0.5 ? toneBack(c) : toneSafe(c)) - body, vec3(-2.0), vec3(2.0)), 1.0);   /* 2 — by eye: one glint of the sun does not light the whole reef */
  }
  frag = 0.25 * s;
}
