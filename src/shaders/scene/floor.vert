layout(location = 0) in vec2 aUV;
uniform mat4 uVP;
uniform float uRadius;
out vec3 vWorld;
void main(){
  vec2 p0 = uRadius * aUV * abs(aUV);
  vWorld = vec3(p0.x, floorH(p0), p0.y);
  gl_Position = uVP * vec4(vWorld, 1.0);
}
