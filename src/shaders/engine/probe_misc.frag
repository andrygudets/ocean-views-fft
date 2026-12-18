uniform int uMode;
out vec4 frag;
void main(){
  if (uMode == 0){
    frag = vec4(hash21(vec2(1.0, 2.0)), hash21(vec2(17.0, -5.0)), 0.0, 1.0);
  } else {
    frag = vec4(exp(-0.1 / 0.8), 1.0 / 3.0, sqrt(2.0) * 0.5, 1.0);
  }
}
