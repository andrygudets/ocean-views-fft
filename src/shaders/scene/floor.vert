layout(location = 0) in vec2 aPos;          /* целые координаты узла сетки уровня */
uniform mat4 uVP;
uniform float uCell, uHalf, uMorph;          /* клетка уровня, м; полсетки в клетках; 1 — сглаживать к следующему уровню */
uniform vec2 uCentre, uCamXZ;                /* центр уровня на решётке двойной клетки; камера в плоскости xz */
out vec3 vWorld;
void main(){
  vec2 p = uCentre + aPos * uCell;                              /* узел на мировой решётке */
  float H = uHalf * uCell;
  float dC = max(abs(p.x - uCamXZ.x), abs(p.y - uCamXZ.y));    /* расстояние Чебышёва до камеры */
  float al = uMorph * smoothstep(0.65 * H, H - 6.0 * uCell, dC);
  vec2 odd = fract(aPos * 0.5) * 2.0;                           /* 1 для нечётного узла, 0 для чётного */
  vec2 p0 = p - odd * uCell * al;                               /* нечётные узлы съезжают на решётку следующего уровня */
  vWorld = vec3(p0.x, floorH(p0), p0.y);
  gl_Position = uVP * vec4(vWorld, 1.0);
}
