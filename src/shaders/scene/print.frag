/* One thing into a block of the prints (js/scene/imprint.js). uHigh.x above 0 — its height and its shade, laid over the others by the largest: r — height, g — what it takes of the light of the ground; else its colour over what lies there */
in vec2 vP, vUv;                /* vP — from its middle, m, along the axes of the world */
uniform sampler2DArray uPic;
uniform float uLayer;
uniform vec4 uHigh;             /* its height, m; its radius, m; share of the direct beam in the light of the ground; its scale */
uniform vec3 uSunTo;            /* to the sun or the moon under water */
out vec4 frag;
void main(){
  /* the share of the texel that the picture takes: in the coarse maps a thing may be smaller than a texel */
  vec2 w = max(fwidth(vUv), vec2(1e-4)), in2 = clamp((0.5 - abs(vUv - 0.5)) / w + 0.5, vec2(0.0), min(vec2(1.0), 1.0 / w));
  float on = in2.x * in2.y;
  vec4 q = texture(uPic, vec3(vUv, uLayer));
  if (uHigh.x <= 0.0){ frag = vec4(on * q.rgb, 1.0 - on * q.a); return; }
  /* It counts as half an ellipsoid on level ground. Light from all sides: it hides the lower part of one side, by its height and by its width */
  float l = length(vP), d = max(l - uHigh.y, 0.0), a = (1.0 - d / sqrt(d * d + uHigh.x * uHigh.x)) * (atan(uHigh.y, d + 1e-3) / 3.14159);
  /* the beam: how near its ray goes to the middle of the ellipsoid, 1 — along the edge. The waves strew the beam, so the edge is soft */
  vec3 r = uHigh.yxy, o = vec3(vP.x, 0.0, vP.y) / r, s = normalize(uSunTo / r);
  float h = 1.0 - smoothstep(0.7, 1.2, length(o - min(dot(o, s), 0.0) * s));
  frag = vec4(on * q.r * uHigh.w, mix(a, 0.85 * h, uHigh.z), 0.0, 1.0);
}
