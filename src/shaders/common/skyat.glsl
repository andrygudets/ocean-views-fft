uniform sampler2D uSkyMap;               /* sky without the discs and the clouds' cover (scene/skymap.frag) */
/* Sky above the horizon in direction d (|d.y| is taken) from the map of scene/skymap.frag: RGB — skySun, A — cloudA */
vec4 skyAt(vec3 d){
  float r = sqrt(max(1.0 - sqrt(abs(d.y)), 0.0));
  return textureLod(uSkyMap, 0.5 + 0.5 * r * d.xz * inversesqrt(max(dot(d.xz, d.xz), 1e-8)), 0.0);
}
