const int N = 256;
uniform sampler2D uIn0, uIn1;
uniform int uHoriz, uSub;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
vec2 cmul(vec2 a, vec2 b){ return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy);
  int idx = (uHoriz == 1) ? ij.x : ij.y;
  int hs = uSub / 2;
  int ev = (idx / uSub) * hs + idx % hs;
  int od = ev + N / 2;
  ivec2 ie = (uHoriz == 1) ? ivec2(ev, ij.y) : ivec2(ij.x, ev);
  ivec2 io = (uHoriz == 1) ? ivec2(od, ij.y) : ivec2(ij.x, od);
  float arg = 6.283185307179586 * float(idx % uSub) / float(uSub);
  vec2 tw = vec2(cos(arg), sin(arg));
  vec4 a = texelFetch(uIn0, ie, 0), b = texelFetch(uIn0, io, 0);
  o0 = vec4(a.xy + cmul(tw, b.xy), a.zw + cmul(tw, b.zw));
  a = texelFetch(uIn1, ie, 0); b = texelFetch(uIn1, io, 0);
  o1 = vec4(a.xy + cmul(tw, b.xy), a.zw + cmul(tw, b.zw));
}
