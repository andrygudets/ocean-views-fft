/* Map of the sky without the discs, once per frame: RGB — skySun, A — cover of the clouds (cloudA). The water reads it for every
   reflected ray (skyAt, scene/water.wgsl) instead of computing the sky four times per pixel. The upper half of the sphere in a disc: the azimuth is kept, the
   radius is sqrt(1 - sqrt(y)). By the horizon it is linear in sqrt(y), where the sky changes as y^0.45, and by the zenith linear in the angle.
   Outside the disc — the horizon at the same azimuth, for the filter at the rim. */

var<private> frag: vec4f;
fn paint() {
  let p = pixel.xy / sea.skyN * 2.0 - 1.0;
  let r2 = min(dot(p, p), 1.0); let y = (1.0 - r2) * (1.0 - r2);
  var d = vec3f(0.0, y, 0.0);
  { let t_ = normalize(p + 1e-6) * sqrt(max(1.0 - y * y, 0.0)); d.x = t_.x; d.z = t_.y; }
  frag = vec4f(skySun(d, sea.sun), cloudA(d));
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = at; paint(); return frag; }
