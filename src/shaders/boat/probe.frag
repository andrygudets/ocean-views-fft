uniform sampler2D uDisp1, uNrm1, uDisp2, uNrm2;
uniform float uL1, uL2;
uniform vec2 uP;
out vec4 frag;
void main(){
  vec2 uv1 = uP / uL1, uv2 = uP / uL2;
  if (int(gl_FragCoord.x) == 0){
    /* мелкие волны сглажены mip-уровнем 3 (~3 м): лодка длиной ~6 м их не чувствует */
    frag = vec4(textureLod(uDisp1, uv1, 0.0).xyz + textureLod(uDisp2, uv2, 3.0).xyz, 1.0);
  } else {
    vec4 n1 = textureLod(uNrm1, uv1, 0.0), n2 = textureLod(uNrm2, uv2, 3.0);
    frag = vec4(n1.xy + n2.xy, 0.0, 1.0);
  }
}
