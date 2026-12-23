/* Pictures of the objects of the host for the water shader, which has no free sampler: four panels side by side in place of uShaft.
   0 — for the refracted rays, by a camera at the place of the eye with a wider view; 1 — for the reflected rays, by the same camera mirrored in the plane of the sea,
   without what is on the other side of the real water;
   2 — uShaft itself; 3 — the map of the markers. In 0 the way is that of the broken ray (common/bend.glsl). In 0 and 1: colour, 1 / distance to that camera; 0 — no object. The colours are premultiplied by the presence of an object: the filtered edge is soft */
uniform sampler2D uObjA, uObjB, uShaft;
uniform highp sampler2D uMark;          /* map of the markers */
uniform vec3 uF, uR, uU;                /* axes of the camera */
uniform vec3 uCam;
uniform highp sampler2D uNodeP, uNodeR; /* the map of the nodes (scene/nodes.frag): places and rest points of the surface */
uniform float uSide;                    /* 1 — the camera is in the air: only what is above the water is reflected, −1 — in the water: only what is under it */
uniform highp sampler2D uDepA, uDepB;   /* highp: a sampler is lowp by default, some drivers then read 16 bits */
uniform vec2 uObjQ;                     /* elements 10 and 14 of the projection: depth to distance */
uniform vec2 uWide;                     /* tangents of half the angles of the wider view */
uniform vec2 uPanel;                    /* size of a panel, pixels */
out vec4 frag;
vec4 nodeAt(highp sampler2D t, vec2 q){
  q = clamp(q, 0.0, 1.0) * uGrid;
  ivec2 a = ivec2(min(floor(q), uGrid - 1.0));
  vec2 f = q - vec2(a);
  return mix(mix(texelFetch(t, a, 0), texelFetch(t, a + ivec2(1, 0), 0), f.x), mix(texelFetch(t, a + ivec2(0, 1), 0), texelFetch(t, a + 1, 0), f.x), f.y);
}
/* Is a point on the side of the camera? The drawn surface over it: the node whose water has come there. A little is left over: the finest waves are not in the nodes. Out of the frame the water is not known */
bool sameSide(vec3 p){
  vec2 x = p.xz;
  for (int i = 0; i < 3; i++){ vec2 q = fanOf(x); x = p.xz - nodeAt(uNodeP, q).xz + nodeAt(uNodeR, q).xy; }
  vec2 q = fanOf(x);
  if (any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)))) return true;
  return uSide * (p.y - nodeAt(uNodeP, q).y) > -0.05;
}
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), w = ivec2(uPanel);
  int k = p.x / w.x;
  p.x -= k * w.x;
  vec2 uv = (vec2(p) + 0.5) / uPanel;
  if (k == 3){ frag = vec4(texelFetch(uMark, ivec2(uv * vec2(textureSize(uMark, 0))), 0).rgb, 0.0); return; }
  if (k == 2){ frag = vec4(textureLod(uShaft, uv, 0.0).rg, 0.0, 0.0); return; }
  float z = k == 0 ? texelFetch(uDepA, p, 0).r : texelFetch(uDepB, p, 0).r;
  vec3 c = k == 0 ? texelFetch(uObjA, p, 0).rgb : texelFetch(uObjB, p, 0).rgb;
  vec2 e = (uv * 2.0 - 1.0) * uWide;
  float w1 = (2.0 * z - 1.0 + uObjQ.x) / (uObjQ.y * length(vec3(e, 1.0)));
  frag = z >= 1.0 ? vec4(0.0) : vec4(c, w1);
  if (k == 1 && z < 1.0 && !sameSide(vec3(1.0, -1.0, 1.0) * (uCam + normalize(uF - normalize(uR) * e.x + normalize(uU) * e.y) / w1))) frag = vec4(0.0);
}
