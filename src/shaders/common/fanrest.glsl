/* A node of the mesh: its rest point and the step to its neighbours there, m. The water at the camera is moved aside by the waves and by the lean of a breaking crest: its shift is taken back near the camera, one for all the nodes, and fades
   over uFanL. The rest of what the waves do is left to the margin of the mesh. fan — the place, cell — sides of a cell there, m */
struct FanRest { vec2 p; float step; };
FanRest fanRest(sampler2D d1, sampler2D d2, sampler2D jac, FanPlace fan, vec2 cell, float L, float brk, float hs){
  vec2 c = uEyeXZ, v = fan.p - uEyeXZ;
  for (int i = 0; i < 10; i++){
    vec2 d = textureLod(d1, c / L, 0.0).xz + textureLod(d2, tile2(c), 0.0).xz;
    if (brk > 0.0) d += breakDir(jac, c / L, vec2(cos(uWindAng), sin(uWindAng))) * breakLam(jac, c / L, breakH(d1, d2, c, L), brk, hs);
    c = mix(c, uEyeXZ - d, 0.6);   /* not the whole step: on a steep crest it would go to and fro */
  }
  return FanRest(uEyeXZ + v + (c - uEyeXZ) * exp(-length(v) / uFanL), max(cell.x, cell.y));
}
