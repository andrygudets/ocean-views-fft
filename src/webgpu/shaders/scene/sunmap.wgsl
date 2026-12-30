/* Focusing of the light by the waves for the shafts under water, once per frame while the camera is there: 256² around the beams that reach the camera.
   A texel is a beam by the point x where it enters flat water; channels — its brightness to the mean at depths of 1.5, 4.5, 13.5 and 40.5 m:
   1/|det| of the map «entry point → point at depth» (as waveCaustic of the floor), less where foam covers the entry. Stored in 0…5. */

var<private> frag: vec4f;
fn slopeF(x: vec2f, lod: vec2f) -> vec2f { return textureSampleLevel(wavesT, wrapS, tile2(x), 1, lod.x).xy + textureSampleLevel(wavesT, wrapS, tile3(x), 2, lod.y).xy; }
fn focusAt(x0: vec2f, D: f32) -> f32 {
  let foot = max(0.05 * D, 0.35); let kd = 0.25 * D;
  let lod = max(log2(foot * 256.0 / vec2f(TILE2_M, TILE3_M)), vec2f(0.0)); let x = x0 - kd * slopeF(x0, lod); let e = vec2f(foot, 0.0);
  let dx = (slopeF(x + e.xy, lod) - slopeF(x - e.xy, lod)) / (2.0 * foot); let dz = (slopeF(x + e.yx, lod) - slopeF(x - e.yx, lod)) / (2.0 * foot);
  let hxz = 0.5 * (dx.y + dz.x);
  return min(1.05 / (abs((1.0 + kd * dx.x) * (1.0 + kd * dz.y) - kd * kd * hxz * hxz) + 0.2), 5.0);
}
fn paint() {
  let x = cam.sunWin.xy + (pixel.xy * cam.sunWin.w * 2.0 - 1.0) * cam.sunWin.z;
  let shade = 1.0 - 0.6 * clamp(sea.foamAmt * textureSampleLevel(foamT, wrapS, x / sea.l1, 0.0).r, 0.0, 1.0);
  frag = vec4f(focusAt(x, 1.5), focusAt(x, 4.5), focusAt(x, 13.5), focusAt(x, 40.5)) * (shade / 5.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = at; paint(); return frag; }
