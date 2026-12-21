uniform sampler2D uNrm1, uNrm2;   /* uDisp1, uDisp2, uL1, uL2 — in WATERHEIGHT */
uniform vec2 uWd;   /* wind direction: lip in the height above the camera */
uniform vec2 uP;
uniform vec2 uCamP;   /* camera in the xz plane: above it we look for the surface height */
out vec4 frag;
void main(){
  vec2 uv1 = uP / uL1, uv2 = uP / uL2;
  int px = int(gl_FragCoord.x);
  if (px == 0){
    /* fine cascade from mip level 5 (~12.5 m): the hull averages the waves, the boat feels only waves longer than the hull */
    frag = vec4(textureLod(uDisp1, uv1, 0.0).xyz + textureLod(uDisp2, uv2, 5.0).xyz, 1.0);
  } else if (px == 1){
    vec4 n1 = textureLod(uNrm1, uv1, 0.0), n2 = textureLod(uNrm2, uv2, 5.0);
    frag = vec4(n1.xy + n2.xy, 0.0, 1.0);
  } else {
    /* height of the drawn water above the camera, with the lip (the same as the waterline at the lens,
       scene/waterline.frag): it decides whether the near plane may touch the water */
    frag = vec4(waterHeightAt(uCamP, uWd), 0.0, 0.0, 1.0);
  }
}
