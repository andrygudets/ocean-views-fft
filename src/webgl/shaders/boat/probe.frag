uniform sampler2DArray uWaves;   /* uDisp1, uDisp2, uL1 — in WATERHEIGHT */
uniform vec2 uWd;   /* wind direction: lip in the height above the camera */
uniform vec2 uP;
uniform vec2 uCamP;   /* camera in the xz plane: above it we look for the surface height */
out vec4 frag;
/* For the motion of the water under the surface the two cascades stand apart and whole: the shift by the coarse one is x, z in pixel 1 (zw) and y in pixel 0 (w), that by the middle one in pixel 2 (yzw) */
void main(){
  vec2 uv1 = uP / uL1, uv2 = tile2(uP);
  int px = int(gl_FragCoord.x);
  if (px == 0){
    /* the middle cascade from mip level LODJ (14 m), without the fine one: the hull averages the waves, the boat feels only waves longer than the hull */
    frag = vec4(textureLod(uDisp1, uv1, 0.0).xyz + textureLod(uDisp2, uv2, LODJ).xyz, textureLod(uDisp1, uv1, 0.0).y);
  } else if (px == 1){
    vec4 n1 = textureLod(uWaves, vec3(uv1, 0.0), 0.0), n2 = textureLod(uWaves, vec3(uv2, 1.0), LODJ);
    frag = vec4(n1.xy + n2.xy, textureLod(uDisp1, uv1, 0.0).xz);
  } else {
    /* height of the drawn water above the camera, with the lip (the same as the waterline at the lens,
       scene/waterline.frag): it decides whether the near plane may touch the water */
    frag = vec4(waterHeightAt(uCamP, uWd), textureLod(uDisp2, uv2, 0.0).xyz);
  }
}
