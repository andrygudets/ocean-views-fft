/* Breaking shift of a crest: the whole front of a breaking wave leans forward, the top more than the slope.
   The shift of the water point with rest point p is lam·n, lam = brk·(0.25·Hs_wind + 0.2)·BRK_GAIN·m(p)·φ(q),
   q = η/(0.5·Hs + 0.3), η — the height of the large wave at the point (breakH). m and n are smooth fields in world coordinates (they depend only
   on p and time, not on the mesh or the camera):
   - m — the breaking mask (4th channel of simulation/jac.wgsl: the soft foam birth threshold uJT on the smoothed Jacobian),
     averaged by mip level BRK_LOD (~23 m boxes, as a Gaussian of ~12 m) and normalised by BRK_NORM: a crest line
     averaged this way peaks at ~0.35;
   - n — the direction across the crest: the wind direction projected on the eigenvector of the Jacobian components
     [[A, C], [C, B]] with the largest eigenvalue (the direction the surface is compressed in), v·(v·wd). Its length is ≤ 1:
     the shift fades where the compression turns across the wind. Where the two eigenvalues are close (difference ≲ 0.08:
     the ends of crests, where there is no clear direction) n passes smoothly to the wind. A unit eigenvector turned toward the wind flipped
     its sign there from point to point, and the surface was torn by up to 8 m at 100 m/s (27 m at a fetch of 800 km);
     jacTex at the same level.
   φ(q) = q²/(1 + q²/2.25), zero below the mean level: the top leans forward, the slope less, the front becomes steep.
   Checked in numpy on the coarse cascade at 40 and 100 m/s, profiles at 0.25 m: no self-intersection, the change
   of the shift along the crest ≤ 0.17 m per metre (the per-vertex lip: 0.85 and 7 self-intersections at 100 m/s).
   textureLod only: can be called in branches and in vertices. */

const BRK_LOD: f32 = 2.6; const BRK_NORM: f32 = 0.35; const BRK_GAIN: f32 = 2.0;
fn breakAmp(msk: texture_2d<f32>, uv: vec2f) -> f32 { return clamp(textureSampleLevel(msk, wrapS, uv, BRK_LOD).a / BRK_NORM, 0.0, 1.0); }
fn breakDir(jac: texture_2d<f32>, uv: vec2f, wd: vec2f) -> vec2f {
  let c = textureSampleLevel(jac, wrapS, uv, BRK_LOD).xyz;
  let h = 0.5 * (c.x - c.y); let r2 = 2.0 * sqrt(h * h + c.z * c.z) + 0.08;   /* r2 — difference of the eigenvalues + 0.08 */
  let w = 1.0 - 0.08 / r2;
  return wd * (1.0 - 0.5 * w) + vec2f(h * wd.x + c.z * wd.y, c.z * wd.x - h * wd.y) / r2;
}
/* Height for the breaking shift, m: the large wave only — the coarse cascade at level 0 and the middle one at mip level
   LODJ (14 m), like the smoothed Jacobian. With the exact height the short waves on the front face made the shift
   oscillate on their scale, and on the near-vertical front single triangles turned inside out. A fixed level in world
   coordinates: the same at every camera. */
fn breakH(disp1: texture_2d<f32>, disp2: texture_2d<f32>, p: vec2f, l1: f32) -> f32 {
  return textureSampleLevel(disp1, wrapS, p / l1, 0.0).y + textureSampleLevel(disp2, wrapS, tile2(p), LODJ).y;
}
/* The same by heightsT (common/lighting.wgsl) */
fn breakHA(heights: texture_2d_array<f32>, p: vec2f, l1: f32) -> f32 {
  return textureSampleLevel(heights, wrapS, p / l1, 0, 0.0).y + textureSampleLevel(heights, wrapS, tile2(p), 1, LODJ).y;
}
fn breakPhi(q0: f32) -> f32 { var q = q0; q = max(q, 0.0); return q * q / (1.0 + q * q / 2.25); }
fn breakPhiD(q0: f32) -> f32 { var q = q0; q = max(q, 0.0); let d = 1.0 + q * q / 2.25; return 2.0 * q / (d * d); }   /* dφ/dq */
/* lam — the length of the shift at rest point p with wave height h, m */
fn breakLam(msk: texture_2d<f32>, uv: vec2f, h: f32, brk: f32, hs: f32) -> f32 {
  return brk * (0.25 * sea.hsW + 0.2) * BRK_GAIN * breakAmp(msk, uv) * breakPhi(h / (0.5 * hs + 0.3));
}
