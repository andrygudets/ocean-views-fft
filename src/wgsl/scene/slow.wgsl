/* What changes slowly from pixel to pixel is counted once for a block of 4 × 4, at its third pixel each way, before all that draws the water: the waves of the first two cascades, the gusts and the patches of the ripples, the water masses. The water, its
   foam and its bubbles take it from there (slowHere, scene/watersurface.wgsl), each in place of a count of its own. Only near enough: farther the waves are too short on the screen for a point in four pixels, and there each pixel counts for itself.
   Four layers: 0 — slopes, λJxx and λJzz of the first cascade; 1 — of the second; 2 — λJxz of both, ln of the gusts, the water mass; 3 — log2 of the distance to the eye, SLOW_NONE — no water here, ln of the patches */
struct Slow { @location(0) one: vec4f, @location(1) two: vec4f, @location(2) more: vec4f, @location(3) far: vec4f }
@fragment fn fsSlow(@builtin(position) at: vec4f) -> Slow {
  let px = 4.0 * floor(at.xy) + 2.5; var o = Slow(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(SLOW_NONE, 0.0, 0.0, 0.0));
  if (any(px >= vec2f(textureDimensions(placeT, 0)))) { return o; }
  if (!fromMesh(px)) { return o; }
  fourNow();
  restAt(vRest, vLip);
  dQx = gX; dQy = gY; fpx = length(abs(dQx) + abs(dQy)); fpR = max(length(dQx), length(dQy));
  if (fpR > 1.4 * SLOW_LONG.y) { return o; }   /* a little farther than it is asked for */
  let a = cascadeAt(0, rest / TILE1_M, dQx / TILE1_M, dQy / TILE1_M, TILE1_M / TEX_N);
  o.one = a.n; o.more = vec4f(a.c, 0.0, 0.0, waterMass(rest - sea.driftPos, fpx));
  if (sea.ripR > 0.0) { o.more.z = gustLn(rest, sea.windD, fpx); }
  o.far.x = log2(max(distance(cam.eye, vWorld), 1e-3));
  if (fpR < 1.4 * SLOW_SHORT.y){
    let b = cascadeAt(1, tile2(rest), tile2(dQx), tile2(dQy), TILE2_M / TEX_N);
    o.two = b.n; o.more.y = b.c; o.far.y = patchLn(rest, fpx);
  }
  return o;
}
