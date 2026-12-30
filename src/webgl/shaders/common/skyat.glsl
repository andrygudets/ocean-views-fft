uniform sampler2D uSkyMap;               /* sky without the discs and the clouds' cover (scene/skymap.frag) */
/* Sky above the horizon in direction d (|d.y| is taken) from the map of scene/skymap.frag: RGB — skySun, A — cloudA */
vec4 skyAt(vec3 d){
  float r = sqrt(max(1.0 - sqrt(abs(d.y)), 0.0));
  return textureLod(uSkyMap, 0.5 + 0.5 * r * d.xz * inversesqrt(max(dot(d.xz, d.xz), 1e-8)), 0.0);
}
/* The same for a unit direction. Then r / |d.xz| = 1 / √((1 + √y)·(1 + y)), y = |d.y|: one root and one reciprocal root in place of three */
vec4 skyOf(vec3 d){
  float y = abs(d.y);
  return textureLod(uSkyMap, 0.5 + 0.5 * d.xz * inversesqrt((1.0 + sqrt(y)) * (1.0 + y)), 0.0);
}
