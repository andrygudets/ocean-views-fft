uniform sampler2D uNrm1, uNrm2;   /* uDisp1, uDisp2, uL1, uL2 — в WATERHEIGHT */
uniform vec2 uWd;   /* направление ветра: козырёк в высоте над камерой */
uniform vec2 uP;
uniform vec2 uCamP;   /* камера в плоскости xz: над ней ищем высоту поверхности */
out vec4 frag;
void main(){
  vec2 uv1 = uP / uL1, uv2 = uP / uL2;
  int px = int(gl_FragCoord.x);
  if (px == 0){
    /* мелкий каскад с mip-уровня 5 (~12,5 м): корпус усредняет волны, лодка чувствует только волны длиннее корпуса */
    frag = vec4(textureLod(uDisp1, uv1, 0.0).xyz + textureLod(uDisp2, uv2, 5.0).xyz, 1.0);
  } else if (px == 1){
    vec4 n1 = textureLod(uNrm1, uv1, 0.0), n2 = textureLod(uNrm2, uv2, 5.0);
    frag = vec4(n1.xy + n2.xy, 0.0, 1.0);
  } else {
    /* высота нарисованной воды над камерой, с козырьком (то же, что линия воды на объективе,
       scene/waterline.frag): по ней решается, может ли ближняя плоскость задеть воду */
    frag = vec4(waterHeightAt(uCamP, uWd), 0.0, 0.0, 1.0);
  }
}
