/* Vertices of the two maps laid as the mesh of the water: the nodes (scene/nodes.frag) and the water in the frame (scene/watermap.frag). A rectangle per row (webgl/scene/nodes.js, rowsMesh): what is common to a row
   and to the whole frame is counted here and not in every texel */
layout(location = 0) in vec3 aPos;           /* place in the target, −1…1; the row from the near edge to the far one, 0…1 */
uniform sampler2D uDisp1, uDisp2, uJac;
uniform float uL1, uBreak, uHs, uWindAng;
flat out vec2 vRow;                          /* angle of the row and its change over the mesh (fanRow) */
flat out vec2 vShift;                        /* how far from the point under the camera the water stands at rest that the waves bring there, m */
/* The water at the camera is moved aside by the waves and by the lean of a breaking crest */
vec2 shiftAt(vec2 eye){
  vec2 c = eye;
  for (int i = 0; i < 10; i++){
    vec2 d = textureLod(uDisp1, c / uL1, 0.0).xz + textureLod(uDisp2, tile2(c), 0.0).xz;
    if (uBreak > 0.0) d += breakDir(uJac, c / uL1, vec2(cos(uWindAng), sin(uWindAng))) * breakLam(uJac, c / uL1, breakH(uDisp1, uDisp2, c, uL1), uBreak, uHs);
    c = mix(c, eye - d, 0.6);   /* not the whole step: on a steep crest it would go to and fro */
  }
  return c - eye;
}
void main(){
  vRow = fanRow(aPos.z);
  vShift = shiftAt(uEyeXZ);
  gl_Position = vec4(aPos.xy, 0.0, 1.0);
}
