uniform sampler2D uDisp1, uDisp2;   /* surface displacement of the two cascades */
uniform sampler2D uJac;             /* components of the smoothed Jacobian (A, B, C): direction of the breaking shift */
uniform sampler2D uBreakM;          /* breaking mask with mip levels (simulation/breakmask.frag) */
uniform float uL1, uL2;             /* cascade sizes, m */
uniform float uJT, uBreak, uHs;     /* foam birth Jacobian threshold, «Crest breaking» slider, Hs, m */

/* Bilinear sampling of level 0 with weights in float: 4 texelFetch, tile repeat by mod. The hardware filter
   computes weights in fixed point (~1/256 of a cell), and neighbouring near-plane points are millimetres apart:
   the water height would jump, and the waterline at the lens would go in steps
   (the same in water.vert, bilinFetch). */
vec4 bilinF(sampler2D tex, vec2 uv){
  ivec2 n = textureSize(tex, 0);
  vec2 sz = vec2(n);
  vec2 x = uv * sz - 0.5;
  vec2 i = floor(x), f = x - i;
  ivec2 a = ivec2(i) & (n - 1), b = (ivec2(i) + 1) & (n - 1);   /* side is a power of two: repeat by mask */
  vec4 t00 = texelFetch(tex, a, 0), t10 = texelFetch(tex, ivec2(b.x, a.y), 0);
  vec4 t01 = texelFetch(tex, ivec2(a.x, b.y), 0), t11 = texelFetch(tex, b, 0);
  return mix(mix(t00, t10, f.x), mix(t01, t11, f.x), f.y);
}

/* Breaking shift at rest point q — the same as in water.vert (common/breakfield.glsl): a vector
   along the breaking direction. */
vec2 lipAtQ(vec2 q, vec2 wd){
  return breakDir(uJac, q / uL1, wd) * breakLam(uBreakM, q / uL1, breakH(uDisp1, uDisp2, q, uL1, uL2), uBreak, uHs);
}

/* Height of the drawn water above world point P (xz), wd — wind direction: rest point q from which
   wave displacement and the breaking shift bring to P — three steps q = P − displacement(q).xz − shift(q) (one step
   is not enough on a steep crest, where displacement changes by metres); height — wave displacement minus the drop
   of the leaning top, as in water.vert. Fetches without derivatives only: can be called in a branch. */
float waterHeightAt(vec2 P, vec2 wd){
  vec2 q = P;
  for (int i = 0; i < 3; i++){
    vec3 d = bilinF(uDisp1, q / uL1).xyz + bilinF(uDisp2, q / uL2).xyz;
    q = P - d.xz - lipAtQ(q, wd);
  }
  vec3 d = bilinF(uDisp1, q / uL1).xyz + bilinF(uDisp2, q / uL2).xyz;
  float hB = breakH(uDisp1, uDisp2, q, uL1, uL2);
  return d.y - 0.25 * breakLam(uBreakM, q / uL1, hB, uBreak, uHs) * max(hB / (0.5 * uHs + 0.3), 0.0);
}
