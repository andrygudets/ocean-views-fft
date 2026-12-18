uniform sampler2D uDisp1, uNrm1, uDisp2, uNrm2;
uniform float uL1, uL2;
uniform float uJacNrm, uJacDisp;   /* 1 — у мелкого каскада есть рабочие mip-уровни; 0 — берём только крупный */
out vec4 frag;
/* Составляющие сглаженного якобиана J = (1 - A)(1 - B) - C^2 на плитке крупного каскада, раз за кадр:
   A = λJxx, B = λJzz, C = λJxz, сумма двух каскадов. Центры клеток совпадают с клетками крупного каскада,
   его часть берётся точно; мелкий каскад — с mip-уровня LODJ в той же точке мира (рябь не в счёт).
   Хранятся составляющие, а не сам J: интерполяция J сажала бы его минимумы на сетку клеток (~3,9 м),
   и маска вершины гребня в foam.frag привязывала бы рождение пены к правильной решётке. */
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 u2 = gl_FragCoord.xy / vec2(textureSize(uNrm1, 0)) * (uL1 / uL2);
  vec4 n1 = texelFetch(uNrm1, ij, 0), n2 = vec4(0.0);
  float c2 = 0.0;
  if (uJacNrm > 0.5) n2 = textureLod(uNrm2, u2, LODJ);
  if (uJacDisp > 0.5) c2 = textureLod(uDisp2, u2, LODJ).w;
  float c = texelFetch(uDisp1, ij, 0).w + c2;
  frag = vec4(n1.z + n2.z, n1.w + n2.w, c, 0.0);
}
