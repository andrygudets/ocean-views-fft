uniform int uMode;          /* 0 — сплошной цвет, 1 — левая половина 0 / правая 1, 2 — полосы через клетку */
uniform vec4 uColor;
uniform vec2 uSize;
out vec4 frag;
void main(){
  if (uMode == 0){
    frag = uColor;
  } else if (uMode == 1){
    frag = vec4(gl_FragCoord.x < uSize.x * 0.5 ? 0.0 : 1.0);
  } else {
    float v = mod(floor(gl_FragCoord.x), 3.0) * 0.5;
    frag = vec4(v);
  }
}
