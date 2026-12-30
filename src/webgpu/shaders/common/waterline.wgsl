/* Whether the view ray rd (unit, from the camera) starts under water. The ray starts at the near plane
   of the lens; whether it is under or above water is computed once per frame on a grid of points of that plane
   (scene/waterline.wgsl), here — bilinearly with weights in float over the frame point the ray goes to. One rule
   for water, sky, floor and spray fog: a lens crossing the water splits along one line in all passes.
   When the near plane certainly does not touch the water (cam.nearSurf = 0), the "camera under water" flag
   from the probe decides (cam.isUnder). texelFetch only: can be called in a branch. */
fn rayStartsUnder(rd: vec3f) -> bool {
  if (cam.nearSurf < 0.5) { return cam.isUnder > 0.5; }
  let f = max(dot(rd, cam.fwd), 1e-3);
  let ndc = vec2f(dot(rd, cam.right) / dot(cam.right, cam.right), dot(rd, cam.up) / dot(cam.up, cam.up)) / f;
  let n = vec2i(textureDimensions(waterlineT, 0));
  let x = clamp((ndc * 0.5 + 0.5) * vec2f(n) - 0.5, vec2f(0.0), vec2f(n - 1));
  let i = floor(x); let fr = x - i;
  let a = vec2i(i); let b = min(a + 1, n - 1);
  let t00 = textureLoad(waterlineT, a, 0).r; let t10 = textureLoad(waterlineT, vec2i(b.x, a.y), 0).r;
  let t01 = textureLoad(waterlineT, vec2i(a.x, b.y), 0).r; let t11 = textureLoad(waterlineT, b, 0).r;
  return mix(mix(t00, t10, fr.x), mix(t01, t11, fr.x), fr.y) < 0.0;
}
/* The same of the pixel itself. pxS — 2 / size of the frame in pixels. Two shaders that share the frame at the waterline ask in these very words: with a ray of their own each, a pixel of the line could be drawn twice or not at all.
   With the lens in the surface the pixel right over the line counts as under it: the mesh is cut by the near plane some millimetres beside the exact line, and there it is still seen from below. Counted as water seen from the air it was black (the sky does the same, scene/sky.wgsl) */
fn pixelStartsUnder(pxS: vec2f) -> bool {
  let q = pixel.xy * pxS - 1.0; let d = cam.fwd + cam.right * q.x + cam.up * q.y;
  return rayStartsUnder(d) || (cam.nearSurf > 0.5 && rayStartsUnder(d - cam.up * pxS.y));
}
