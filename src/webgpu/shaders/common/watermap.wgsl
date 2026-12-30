/* The map of the water (scene/watermap.wgsl) and the fan of the mesh it shares */

struct WaterHere { up: vec3f, low: vec3f, light: vec3f, body: vec3f, hidden: f32, }   /* attenuation of the image in the upper and in the lower layer, of the light by depth, 1/m; brightness from above; share under foam */
fn waterAtFan(q0: vec2f) -> WaterHere {
  var q = q0;
  let n = vec2f(vec2i(textureDimensions(wmUT, 0)));
  q = (clamp(q, vec2f(0.0), vec2f(1.0)) * (n - 1.0) + 0.5) / n;
  let u = textureSampleLevel(wmUT, clampS, q, 0.0);
  return WaterHere(u.rgb, textureSampleLevel(wmDT, clampS, q, 0.0).rgb, textureSampleLevel(wmKT, clampS, q, 0.0).rgb, textureSampleLevel(wmLT, clampS, q, 0.0).rgb, u.a);
}
