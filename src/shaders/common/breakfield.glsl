/* Breaking shift of a crest: the whole front of a breaking wave leans forward, the top more than the slope.
   The shift of the water point with rest point p is lam·n, lam = brk·(0.25·Hs_wind + 0.2)·BRK_GAIN·m(p)·φ(q),
   q = η/(0.5·Hs + 0.3), η — the height of the large wave at the point (breakH). m and n are smooth fields in world coordinates (they depend only
   on p and time, not on the mesh or the camera):
   - m — the breaking mask (4th channel of simulation/jac.frag: the soft foam birth threshold uJT on the smoothed Jacobian),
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
uniform float uHsW;   /* Hs of the wind waves, m: the swell lifts the breakers but does not make them larger */
const float BRK_LOD = 2.6, BRK_NORM = 0.35, BRK_GAIN = 2.0;
float breakAmp(sampler2D msk, vec2 uv){ return clamp(textureLod(msk, uv, BRK_LOD).a / BRK_NORM, 0.0, 1.0); }
vec2 breakDir(sampler2D jac, vec2 uv, vec2 wd){
  vec3 c = textureLod(jac, uv, BRK_LOD).xyz;
  float h = 0.5 * (c.x - c.y), r2 = 2.0 * sqrt(h * h + c.z * c.z) + 0.08;   /* r2 — difference of the eigenvalues + 0.08 */
  float w = 1.0 - 0.08 / r2;
  return wd * (1.0 - 0.5 * w) + vec2(h * wd.x + c.z * wd.y, c.z * wd.x - h * wd.y) / r2;
}
/* Height for the breaking shift, m: the large wave only — the coarse cascade at level 0 and the middle one at mip level
   LODJ (14 m), like the smoothed Jacobian. With the exact height the short waves on the front face made the shift
   oscillate on their scale, and on the near-vertical front single triangles turned inside out. A fixed level in world
   coordinates: the same at every camera. */
float breakH(sampler2D disp1, sampler2D disp2, vec2 p, float l1){
  return textureLod(disp1, p / l1, 0.0).y + textureLod(disp2, tile2(p), LODJ).y;
}
/* The same by uHeights (common/lighting.glsl) */
float breakH(sampler2DArray heights, vec2 p, float l1){
  return textureLod(heights, vec3(p / l1, 0.0), 0.0).y + textureLod(heights, vec3(tile2(p), 1.0), LODJ).y;
}
float breakPhi(float q){ q = max(q, 0.0); return q * q / (1.0 + q * q / 2.25); }
float breakPhiD(float q){ q = max(q, 0.0); float d = 1.0 + q * q / 2.25; return 2.0 * q / (d * d); }   /* dφ/dq */
/* lam — the length of the shift at rest point p with wave height h, m */
float breakLam(sampler2D msk, vec2 uv, float h, float brk, float hs){
  return brk * (0.25 * uHsW + 0.2) * BRK_GAIN * breakAmp(msk, uv) * breakPhi(h / (0.5 * hs + 0.3));
}
