/* Heights of the map of a floor by the points of a picture (scene/floormap.frag): a cubic B-spline over them, smooth to its curvature, so that neither the points nor the steps of their numbers show. It goes near the points
   and not through them: what is narrower than two points gets lower. Beyond the points at the edge their heights go on. */
uniform highp usampler2D uMapT;   /* one number a texel, 0…65535; the first row is the northern edge */
float mapHeight(vec2 u){
  ivec2 n = textureSize(uMapT, 0);
  vec2 x = u * vec2(n) - 0.5, i = floor(x), f = x - i;
  vec4 wx = cubicW(f.x), wy = cubicW(f.y);
  float h = 0.0;
  for (int b = 0; b < 4; b++) for (int a = 0; a < 4; a++)
    h += wx[a] * wy[b] * float(texelFetch(uMapT, clamp(ivec2(i) + ivec2(a - 1, b - 1), ivec2(0), n - 1), 0).r);
  return h / 65535.0;
}
