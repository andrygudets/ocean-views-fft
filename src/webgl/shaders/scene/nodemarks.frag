/* For every node of the water mesh: where along its reflected (xy) and its refracted ray (zw) the water may show a thing, from and to, m; from > to — nowhere, and the water shader does not search there at all. By the marks of scene/objmarks.vert,
   at the direction in which the node itself is seen */
uniform highp sampler2D uNodeP, uNodeS;
uniform sampler2D uMarksT;
uniform mat4 uVPa, uVPb;
uniform vec3 uCam;
layout(location = 0) out vec4 oLook;
vec4 marked(vec4 q){
  vec2 p = q.xy / max(q.w, 1e-3), n = vec2(textureSize(uMarksT, 0));
  return q.w <= 0.0 || any(greaterThan(abs(p), vec2(1.1))) ? vec4(0.0) : texelFetch(uMarksT, ivec2(clamp((0.5 + 0.5 * p) * n, vec2(0.0), n - 1.0)), 0);
}
void main(){
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec3 P = texelFetch(uNodeP, at, 0).xyz;
  float d = distance(P, uCam), cell = min(texelFetch(uNodeS, at, 0).w, max(0.5 * d, 1.0));   /* the step at the last row, at the horizon, is tens of kilometres: with all of it the marks of near rocks reached there */
  vec2 a = marked(uVPa * vec4(P, 1.0)).xy, b = marked(uVPb * vec4(P, 1.0)).zw;
  oLook = vec4(1e4, 0.0, 1e4, 0.0);
  if (b.x > 0.0 && b.y + cell > d) oLook.xy = vec2(max(1.0 / b.x - d - cell, 0.0), b.y - d + cell);
  if (a.x > 0.0 && a.y + cell > d) oLook.zw = vec2(max(1.0 / a.x - d - 0.2 - cell, 0.0), a.y - d + cell);
}
