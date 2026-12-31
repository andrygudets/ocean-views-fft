/* What a node of the mesh gives its triangles, for both variants of the water (scene/water.vert, scene/waternodes.frag) */
/* Metres of the reflected (xy) and of the refracted ray (zw) between which an object may be met (scene/nodemarks.frag); from > to — none. The ranges are taken over the neighbours too: then every triangle
   with an object by one of its nodes has it by all three, and inside it the range is whole */
vec4 nodeLook(highp sampler2D t, ivec2 at, vec2 grid, float on){
  vec4 r = vec4(1e4, 0.0, 1e4, 0.0);
  if (on > 0.5) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    vec4 q = texelFetch(t, clamp(at + ivec2(i, j), ivec2(0), ivec2(grid)), 0);
    r = vec4(min(r.x, q.x), max(r.y, q.y), min(r.z, q.z), max(r.w, q.w));
  }
  return r;
}
/* Colour of the clear-air haze on the way v from the camera: the sky at the horizon in its direction, at the nadir — aside of the sun; it changes only with the azimuth */
vec3 nodeHaze(vec3 v){
  vec2 h = v.xz / length(v), s = normalize(uSun.xz + 1e-4);
  float l = length(h);
  vec3 c = skyAt(vec3(-s.y, 0.0, s.x)).rgb;
  return l > 1e-5 ? mix(c, skyAt(vec3(h.x / l, 0.0, h.y / l)).rgb, smoothstep(0.05, 0.25, l)) : c;
}
