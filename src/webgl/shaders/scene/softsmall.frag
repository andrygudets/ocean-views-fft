/* The scattered light of the frame, a quarter of its width and height: rgb — how the frame differs from the water alone, by the share that is spread, a — the share */
uniform sampler2D uFrame;
uniform highp sampler2D uDepthT;
out vec4 frag;
void main(){
  ivec2 n = textureSize(uDepthT, 0), p = 4 * ivec2(gl_FragCoord.xy);
  /* the water and what floats in it are found once for the four places: they hardly change over four pixels */
  vec2 q = (vec2(p) + 2.0) / vec2(n) * 2.0 - 1.0;
  vec4 m = softMurk(q), ways, s = vec4(0.0);
  ivec2 a[4];
  for (int i = 0; i < 4; i++){
    a[i] = min(p + ivec2(1 + 2 * (i & 1), 2 * (i >> 1)), n - 1);
    float top;
    ways[i] = softWay((vec2(a[i]) + 0.5) / vec2(n) * 2.0 - 1.0, texelFetch(uDepthT, a[i], 0).r, top);
  }
  vec3 body = softBody(q, m);
  float b = softB(q, dot(ways, vec4(0.25)), m);
  for (int i = 0; i < 4; i++){
    vec3 c = texelFetch(uFrame, a[i], 0).rgb;
    s += softShare(b, ways[i]) * vec4(clamp((TONE_OUT > 0.5 ? toneBack(c) : toneSafe(c)) - body, vec3(-2.0), vec3(2.0)), 1.0);   /* 2 — by eye: one glint of the sun does not light the whole reef */
  }
  frag = 0.25 * s;
}
