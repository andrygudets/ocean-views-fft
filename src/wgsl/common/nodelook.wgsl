/* Colour of the clear-air haze on the way v from the camera: the sky at the horizon in its direction, at the nadir — aside of the sun; it changes only with the azimuth */
fn nodeHaze(v: vec3f) -> vec3f {
  let h = v.xz / length(v); let s = normalize(sea.sun.xz + 1e-4);
  let l = length(h);
  let c = skyAt(vec3f(-s.y, 0.0, s.x)).rgb;
  if (l > 1e-5) { return mix(c, skyAt(vec3f(h.x / l, 0.0, h.y / l)).rgb, smoothstep(0.05, 0.25, l)); } return c;
}
