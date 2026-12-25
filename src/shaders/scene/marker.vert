/* Markers of the objects whose true size is known (js/three/solids.js): each is a dome over an oval — the size above the floor, in its own turn. aPos: number of the object, number of the vertex.
   The margin for the ripples that shake the edges: a fifth of the size near the camera, less with the distance, down to a twentieth */
layout(location = 0) in vec2 aPos;
uniform highp sampler2D uBoxes, uSeen;
uniform mat4 uVPa;
uniform vec3 uCam;
uniform int uBoxN;
uniform float uBendH;
flat out vec2 vMark;
out float vAway;
const float AROUND = 12.0;
void main(){
  int i = int(aPos.x + 0.5), k = int(aPos.y + 0.5);
  vec4 own = texelFetch(uBoxes, ivec2(2, i), 0);
  vAway = 0.0;
  vMark = vec2(float(i) + 1.0, texelFetch(uSeen, ivec2(i, 0), 0).x);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (i >= uBoxN || own.z <= 0.0) return;
  vec3 lo = texelFetch(uBoxes, ivec2(0, i), 0).xyz, hi = texelFetch(uBoxes, ivec2(1, i), 0).xyz, c = 0.5 * (lo + hi);
  float m = 1.0 + 0.2 * clamp(60.0 / distance(c, uCam), 0.25, 1.0), ring = floor(float(k) / AROUND), a = 6.2831853 * float(k) / AROUND;
  /* rings of the dome: at the floor, at two thirds, near the top; the last vertex — the top */
  vec2 r = ring < 0.5 ? vec2(1.0, 0.0) : ring < 1.5 ? vec2(0.94, 0.62) : ring < 2.5 ? vec2(0.62, 0.95) : vec2(0.0, 1.0);
  vec2 e = r.x * m * own.zw * vec2(cos(a), sin(a));
  vec3 q = oceanBend(vec3(c.x + e.x * own.x - e.y * own.y, lo.y + r.y * m * (hi.y - lo.y), c.z + e.x * own.y + e.y * own.x) - uCam, uBendH);   /* as the picture itself */
  gl_Position = uVPa * vec4(uCam + q, 1.0);
  vAway = length(q);
}
