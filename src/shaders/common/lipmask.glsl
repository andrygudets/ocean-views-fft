/* Breaking mask of the lip: the smoothed Jacobian components one mip level coarser than jacTex level 0 (cells twice
   as large), a cubic B-spline of level 1 in 4 bilinear taps. With level 0 the mask switched over a narrow Jacobian band,
   neighbouring vertices along a crest got lips metres apart and the lip ribbon came out jagged. lod — the fetch level
   of the caller: below 1 the B-spline (no bilinear kinks on the cell grid near the camera), from 1 an ordinary fetch one
   level coarser. One function for every copy of the lip formula (water.vert, water.frag lipAtRest, waterheight.glsl
   lipAtQ): textureLod only, so it can be called in branches. Needs CUBIC. */
float lipMask(sampler2D jac, vec2 uv, float lod, float jT){
  vec3 jc = textureLod(jac, uv, lod + 1.0).xyz;
  if (lod < 1.0){
    vec2 size = vec2(textureSize(jac, 1));
    vec2 x = uv * size - 0.5;
    vec2 f = fract(x);
    x -= f;
    vec4 xc = cubicW(f.x), yc = cubicW(f.y);
    vec4 c = x.xxyy + vec2(-0.5, 1.5).xyxy;
    vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
    vec4 o = (c + vec4(xc.yw, yc.yw) / s) / size.xxyy;
    vec3 b0 = textureLod(jac, o.xz, 1.0).xyz, b1 = textureLod(jac, o.yz, 1.0).xyz;
    vec3 b2 = textureLod(jac, o.xw, 1.0).xyz, b3 = textureLod(jac, o.yw, 1.0).xyz;
    vec3 bs = mix(mix(b3, b2, s.x), mix(b1, b0, s.x), s.z);   /* s.x + s.y = 1, s.z + s.w = 1 */
    jc = mix(bs, jc, smoothstep(0.5, 1.0, lod));
  }
  return 1.0 - smoothstep(jT - 0.15, jT + 0.02, (1.0 - jc.x) * (1.0 - jc.y) - jc.z * jc.z);
}
