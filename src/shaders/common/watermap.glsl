/* The map of the water (scene/watermap.frag) and the fan of the mesh it shares */
uniform float uYaw0, uPhi, uPsiLo, uPsiHi, uHm;
uniform vec2 uEyeXZ, uGrid;                  /* fan vertex in the xz plane, slightly behind the camera; (RAD_COLS, RAD_ROWS) */
uniform sampler2D uWmU, uWmD, uWmK, uWmL;
struct WaterHere { vec3 up, low, light, body; float hidden; };   /* attenuation of the image in the upper and in the lower layer, of the light by depth, 1/m; brightness from above; share under foam */
WaterHere waterAtFan(vec2 q){
  vec2 n = vec2(textureSize(uWmU, 0));
  q = (clamp(q, 0.0, 1.0) * (n - 1.0) + 0.5) / n;
  vec4 u = textureLod(uWmU, q, 0.0);
  return WaterHere(u.rgb, textureLod(uWmD, q, 0.0).rgb, textureLod(uWmK, q, 0.0).rgb, textureLod(uWmL, q, 0.0).rgb, u.a);
}
/* Place in the fan of a point of the sea: (u, v) as aPos of the mesh */
vec2 fanOf(vec2 xz){
  vec2 d = xz - uEyeXZ;
  float a = atan(d.y, d.x) - uYaw0;
  a -= 6.2831853 * floor(a / 6.2831853 + 0.5);
  return vec2(0.5 + 0.5 * a / uPhi, (uPsiHi - atan(uHm, length(d))) / max(uPsiHi - uPsiLo, 1e-4));
}
