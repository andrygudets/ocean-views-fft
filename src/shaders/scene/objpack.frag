/* Pictures of the objects of the host for the water shader, which has no free sampler: four panels side by side in place of uShaft and a narrow fifth.
   0 — for the refracted rays, by a camera at the place of the eye with a wider view; 1 — for the reflected rays, by the same camera mirrored in the plane of the sea,
   without what is on the other side of the real water;
   2 — uShaft itself; 3 — the map of the markers; 4 — marks of the squares of 16 × 16 pixels of the picture 0: between which ways, m, a pixel of
   the water there may meet an object, 0 — nowhere. With the neighbours, as far as the waves shift the picture. In 0 the way is that of the broken ray (common/bend.glsl). In 0 and 1: colour, 1 / distance to that camera; 0 — no object. The colours are premultiplied by the presence of an object: the filtered edge is soft */
uniform sampler2D uObjA, uObjB, uShaft;
uniform highp sampler2D uMark;          /* map of the markers */
uniform highp sampler2D uTile;          /* scene/objtile.frag */
uniform vec3 uF, uR, uU;                /* axes of the camera */
uniform vec3 uCam;
uniform highp sampler2D uNodeP, uNodeR; /* the map of the nodes (scene/nodes.frag): places and rest points of the surface */
uniform float uSide;                    /* 1 — the camera is in the air: only what is above the water is reflected, −1 — in the water: only what is under it */
uniform float uBendH;                   /* height of the eye above the plane of common/bend.glsl */
uniform vec2 uWaves;                    /* three standard slopes on an axis; how high the waves are, m */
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
  if (k == 4){
    ivec2 n = textureSize(uTile, 0);
    vec2 r = vec2(1e4, 0.0);
    if (p.y < n.y) for (int j = -4; j <= 4; j++) for (int i = -4; i <= 4; i++){
      ivec2 q = p + ivec2(i, j);
      if (any(lessThan(q, ivec2(0))) || any(greaterThanEqual(q, n))) continue;
      vec2 t = texelFetch(uTile, q, 0).rg;
      if (t.y <= 0.0) continue;
      vec2 away = vec2(abs(ivec2(i, j)) - 1) * 16.0;   /* pixels between the squares, aside and up: the waves shift a picture unequally */
      float px = 0.5 * uPanel.y / uWide.y;
      vec2 e = ((vec2(q) + 0.5) * 16.0 / uPanel * 2.0 - 1.0) * uWide;
      if (t.y > 0.0){
        vec2 shift = vec2(64.0);                /* pixels; from below the edge of the window of Snell shakes strongly: four squares */
        if (uBendH > 0.0){
          vec3 d = normalize(uF + normalize(uR) * e.x + normalize(uU) * e.y);
          float ci = max(-d.y, 0.02), si = sqrt(1.0 - ci * ci), ct = sqrt(1.0 - 0.5625 * si * si), s0 = uBendH / ci, s = max(t.y - s0, 0.0);
          shift = vec2(uWaves.x * s * (ct - 0.75 * ci) / max(t.y, 0.1), uWaves.x * s * (1.0 - 0.75 * ci / ct) * ci / (ct * s0) + uWaves.y * si * (ct - 0.75 * ci) / s0) * px;
        }
        if (all(lessThan(away, shift))) r = vec2(min(r.x, t.x), max(r.y, t.y));
      }
    }
    frag = vec4(r.y > 0.0 ? r : vec2(0.0), 0.0, 0.0);
    return;
  }
  if (k == 3){ frag = vec4(texelFetch(uMark, ivec2(uv * vec2(textureSize(uMark, 0))), 0).rgb, 0.0); return; }
  if (k == 2){ frag = vec4(textureLod(uShaft, uv, 0.0).rg, 0.0, 0.0); return; }
  float z = k == 0 ? texelFetch(uDepA, p, 0).r : texelFetch(uDepB, p, 0).r;
  vec3 c = k == 0 ? texelFetch(uObjA, p, 0).rgb : texelFetch(uObjB, p, 0).rgb;
  vec2 e = (uv * 2.0 - 1.0) * uWide;
  float w1 = (2.0 * z - 1.0 + uObjQ.x) / (uObjQ.y * length(vec3(e, 1.0)));
  frag = z >= 1.0 ? vec4(0.0) : vec4(c, w1);
  if (k == 1 && z < 1.0 && !sameSide(vec3(1.0, -1.0, 1.0) * (uCam + normalize(uF - normalize(uR) * e.x + normalize(uU) * e.y) / w1))) frag = vec4(0.0);
}
