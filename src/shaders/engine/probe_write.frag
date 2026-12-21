uniform int uMode;          /* 0 — colour, 1 — halves 0/1, 2 — stripes, 3 — gradient, 4 — sine along y with different channel phases */
uniform vec4 uColor;
uniform vec2 uSize;
out vec4 frag;
void main(){
  if (uMode == 0){
    frag = uColor;
  } else if (uMode == 1){
    frag = vec4(gl_FragCoord.x < uSize.x * 0.5 ? 0.0 : 1.0);
  } else if (uMode == 2){
    float v = mod(floor(gl_FragCoord.x), 3.0) * 0.5;
    frag = vec4(v);
  } else if (uMode == 3){
    vec2 t = gl_FragCoord.xy / uSize;
    frag = vec4(t.x, t.y, 1.0 - t.x, 0.25);
  } else {
    float a = 6.2831853 * gl_FragCoord.y / 16.0;
    frag = vec4(0.5 + 0.45 * sin(a), 0.5 + 0.45 * sin(a + 1.5707963),
                0.5 + 0.45 * sin(a + 3.1415926), 0.25);
  }
}
