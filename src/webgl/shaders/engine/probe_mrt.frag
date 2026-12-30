uniform vec2 uSize;
uniform int uMode;          /* 0 — linear gradient, 1 — sine along y with different channel phases */
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2;
layout(location = 3) out vec4 o3;
void main(){
  vec4 v;
  if (uMode == 0){
    vec2 t = gl_FragCoord.xy / uSize;
    v = vec4(t.x, t.y, 1.0 - t.x, 0.25);
  } else {
    float a = 6.2831853 * gl_FragCoord.y / 16.0;
    v = vec4(0.5 + 0.45 * sin(a), 0.5 + 0.45 * sin(a + 1.5707963),
             0.5 + 0.45 * sin(a + 3.1415926), 0.25);
  }
  o0 = v; o1 = v; o2 = v; o3 = v;
}
