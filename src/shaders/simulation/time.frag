uniform sampler2D uH0;
uniform float uTime;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 h0 = texelFetch(uH0, ij, 0);
  vec2 K = kvec(ij);
  float k = length(K);
  float ph = omega(k) * uTime;
  vec2 e = vec2(cos(ph), sin(ph));
  vec2 h = cmul(h0.xy, vec2(e.x, -e.y)) + cmul(h0.zw, e);   /* exp(-iωt): волна бежит по K, то есть по ветру */
  float ik = (k > 1e-6) ? 1.0 / k : 0.0;
  vec2 ih = imul(h);
  vec2 dx  = ih * (-K.x * ik);
  vec2 dz  = ih * (-K.y * ik);
  vec2 sx  = ih * K.x;
  vec2 sz  = ih * K.y;
  vec2 jxx = h * (K.x * K.x * ik);
  vec2 jzz = h * (K.y * K.y * ik);
  vec2 jxz = h * (K.x * K.y * ik);
  o0 = vec4(h  + imul(dx),  dz  + imul(sx));
  o1 = vec4(sz + imul(jxx), jzz + imul(jxz));
}
