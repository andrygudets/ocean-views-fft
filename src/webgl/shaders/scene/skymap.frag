/* Map of the sky without the discs, once per frame: RGB — skySun, A — cover of the clouds (cloudA). The water reads it for every
   reflected ray (skyAt, scene/water.frag) instead of computing the sky four times per pixel. The upper half of the sphere in a disc: the azimuth is kept, the
   radius is sqrt(1 - sqrt(y)). By the horizon it is linear in sqrt(y), where the sky changes as y^0.45, and by the zenith linear in the angle.
   Outside the disc — the horizon at the same azimuth, for the filter at the rim. */
uniform float uSkyN;   /* side of the map */
out vec4 frag;
void main(){
  vec2 p = gl_FragCoord.xy / uSkyN * 2.0 - 1.0;
  float r2 = min(dot(p, p), 1.0), y = (1.0 - r2) * (1.0 - r2);
  vec3 d = vec3(0.0, y, 0.0);
  d.xz = normalize(p + 1e-6) * sqrt(max(1.0 - y * y, 0.0));
  frag = vec4(skySun(d, uSun), cloudA(d));
}
