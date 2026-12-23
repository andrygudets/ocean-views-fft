/* The map of the water (scene/watermap.frag) and the fan of the mesh it shares */
uniform sampler2D uWmU, uWmD, uWmK, uWmL;
struct WaterHere { vec3 up, low, light, body; float hidden; };   /* attenuation of the image in the upper and in the lower layer, of the light by depth, 1/m; brightness from above; share under foam */
WaterHere waterAtFan(vec2 q){
  vec2 n = vec2(textureSize(uWmU, 0));
  q = (clamp(q, 0.0, 1.0) * (n - 1.0) + 0.5) / n;
  vec4 u = textureLod(uWmU, q, 0.0);
  return WaterHere(u.rgb, textureLod(uWmD, q, 0.0).rgb, textureLod(uWmK, q, 0.0).rgb, textureLod(uWmL, q, 0.0).rgb, u.a);
}
