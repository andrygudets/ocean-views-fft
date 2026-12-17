uniform sampler2D uDisp1, uNrm1, uDisp2, uNrm2;
uniform float uL1, uL2;
uniform vec2 uP;
uniform vec2 uCamP;   /* камера в плоскости xz: над ней ищем высоту поверхности */
out vec4 frag;
/* Смещение поверхности (сумма двух каскадов, mip-уровень 0) в точке покоя q */
vec3 dispAt(vec2 q){
  return textureLod(uDisp1, q / uL1, 0.0).xyz + textureLod(uDisp2, q / uL2, 0.0).xyz;
}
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
    /* высота поверхности над камерой: текстуры заданы по точкам покоя, точка над мировой точкой P —
       из точки покоя q = P - D(q).xz; одно уточнение */
    vec2 q = uCamP - dispAt(uCamP).xz;
    frag = vec4(dispAt(q).y, 0.0, 0.0, 1.0);
  }
}
