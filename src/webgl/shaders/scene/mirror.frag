/* For every node of the water mesh: where along its reflected and its refracted ray the water may show an object, from and to, m; from > to — nowhere, and the water shader does not search there at all.
   The rays of the node are known. The ripples and the finer waves throw them about: the reflected ray by twice their slope along the view and less aside, the refracted one by a quarter of it from above and by
   nearly all of it at a low angle. An object takes its angles from there by its distance and by the size of what stands on this side of the water — for the refracted ray on the other side. An object is reflected
   only in the water that is nearer to the camera than its back side. The share of the rays that meet it is counted by all this; where it is too small for the eye (leastOf), the object is not seen.
   Most objects lie far aside of the rays of a node: they are left out by a ball around the box (apart), whole groups of them at once by the tree of the objects (webgl/scene/objects.js, objectsTree), and only the others are
   counted by their corners */
uniform highp sampler2D uNodeP, uNodeS, uBoxes, uTree, uSeen;
uniform vec3 uCam;
uniform vec2 uGrid;
uniform vec4 uFanG;                         /* common/fan.glsl: w — half of the width of the mesh at 1 m */
uniform int uTreeN;
const int OBJ_ROW = 128, BOX_W = 10, TREE_W = 2;   /* as in webgl/scene/objects.js */
uniform float uSide;                         /* 1 — the camera is in the air, −1 — in the water */
layout(location = 0) out vec4 oLook;         /* xy — of the reflected ray, zw — of the refracted one */
/* The least share of the rays that must meet an object: seen — how many times its whole image is above the threshold of the eye (scene/objsee.frag), so a share of 1 / seen of it is just at that threshold. A lamp-lit buoy at night is
   hundreds of times above it, and with one share for all its reflection was cut at the edges. Never more than 0.01: near the camera a cell takes hundreds of pixels, and a few of them show the object in full. With 0.03 there the edges of the reflections were cut, by up to 17 of 255; 0.003 mends little more, and the
   water shader, which looks for the objects by these marks, is up to 8 % slower with it. Nor less than 0.001: the law of the slopes is not known so far out */
float leastOf(float seen){ return clamp(1.0 / seen, 0.001, 0.01); }
float below(float x){ return 1.0 / (1.0 + exp(-1.7 * x)); }   /* the normal distribution, within 1 % */
/* A ray d and the axes the spread of the rays goes along: a — in the plane of the ray and the normal, b — aside; sg — the spread, rad; edge — cosine and sine of the angle beyond which no ray of the beam is worth counting, EDGE
   of the spread; x = 2 — the spread is too wide for that (at the edge of the window of Snell, seen from the water); all — the same for a group, a little wider, EDGE_ALL */
struct Beam { vec3 d, a, b; vec2 sg, edge, all; };
const float EDGE = 3.8;                      /* beyond it is less than the least share of leastOf */
const float EDGE_ALL = 4.07;                 /* below(−4.07) is 0.001, that least share itself */
vec2 edgeOf(float e){ return e < 1.5 ? vec2(cos(e), sin(e)) : vec2(2.0, 0.0); }
Beam beamOf(vec3 d, vec3 I, vec3 N, vec2 sg){
  vec3 b = normalize(cross(I, N) + vec3(1e-5, 0.0, 0.0));
  float s = max(sg.x, sg.y);
  return Beam(d, cross(b, d), b, sg, edgeOf(EDGE * s), edgeOf(EDGE_ALL * s));
}
/* Is the ball around the box, from the node to its middle v, squares of its radius and of that way R2, D2, wholly beyond the edge e of the beam along d? */
bool apart(vec3 v, float R2, float D2, vec3 d, vec2 e){ return D2 > R2 && e.x < 1.5 && dot(v, d) < sqrt(D2 - R2) * e.x - sqrt(R2) * e.y; }
/* Share of the rays of the beam from the node o that meet the box lo … hi */
float meets(vec3 o, vec3 lo, vec3 hi, Beam m){
  vec2 a = vec2(9.0, -9.0), b = vec2(9.0, -9.0);          /* angles of its corners from the ray, along and aside */
  for (int k = 0; k < 8; k++){
    vec3 v = mix(lo, hi, vec3(k & 1, (k >> 1) & 1, k >> 2)) - o;
    float z = dot(v, m.d), x = dot(v, m.a), u = atan(x, z), w = atan(dot(v, m.b), length(vec2(z, x)));
    a = vec2(min(a.x, u), max(a.y, u)); b = vec2(min(b.x, w), max(b.y, w));
  }
  return (below(a.y / m.sg.x) - below(a.x / m.sg.x)) * (below(b.y / m.sg.y) - below(b.x / m.sg.y));
}
/* The wave at the node: its reflected and its refracted beam; on — this side of it is turned to the eye. n — its normal (xz), sig — spread of the finer slopes on it */
struct Wave { bool on; Beam up, dn; };
Wave waveOf(vec3 I, vec2 n, float sig){
  vec3 N = vec3(n.x, uSide * sqrt(max(1.0 - dot(n, n), 0.0)), n.y);
  /* The refracted ray turns by the slope less the turn of the refraction; at the edge of the window of Snell, seen from the water, it shakes strongly */
  float ci = -dot(I, N), e = uSide > 0.0 ? 0.75 : 1.33, c2 = 1.0 - e * e * (1.0 - ci * ci), ct = sqrt(max(c2, 0.0)), cs = max(ct, 0.2);
  return Wave(ci > 0.0, beamOf(reflect(I, N), I, N, 2.0 * sig * vec2(1.0, min(ci + sig, 1.0)) + 0.01),
              beamOf(normalize(e * I + (e * ci - ct) * N), I, N, sig * vec2(abs(1.0 - e * ci / cs), abs(cs - e * ci)) + 0.01));
}
bool caught(vec3 o, vec3 l, vec3 h, vec3 v, float R2, float D2, float least, bool on, Beam m){ return on && !apart(v, R2, D2, m.d, m.edge) && meets(o, l, h, m) > least; }
/* May the box be met by the reflected (up) or the refracted rays of either wave; near — the way to it, nearer than here it is taken at once */
bool found(vec3 o, vec3 l, vec3 h, float near, float here, float least, bool up, Wave w1, Wave w2){
  if (near <= here) return true;
  vec3 v = 0.5 * (l + h) - o, s = h - l;
  float R2 = 0.25 * dot(s, s), D2 = dot(v, v);
  return up ? caught(o, l, h, v, R2, D2, least, w1.on, w1.up) || caught(o, l, h, v, R2, D2, least, w2.on, w2.up) : caught(o, l, h, v, R2, D2, least, w1.on, w1.dn) || caught(o, l, h, v, R2, D2, least, w2.on, w2.dn);
}
/* Metres from the node to the nearest and to the farthest place of a box */
vec2 waysTo(vec3 o, vec3 l, vec3 h){ return vec2(length(max(max(l - o, o - h), 0.0)), length(max(abs(l - o), abs(h - o)))); }
/* May anything in a group of boxes lo … hi be met by the rays of either wave: is a part of it within here, or its ball within the wider edge of a beam? The water that cuts the boxes is left out, it only makes them smaller */
bool mayMeet(vec3 o, vec3 l, vec3 h, float here, bool up, Wave w1, Wave w2){
  vec3 v = 0.5 * (l + h) - o, s = h - l, n = max(max(l - o, o - h), 0.0);
  float R2 = 0.25 * dot(s, s), D2 = dot(v, v);
  if (dot(n, n) <= here * here) return true;
  return up ? (w1.on && !apart(v, R2, D2, w1.up.d, w1.up.all)) || (w2.on && !apart(v, R2, D2, w2.up.d, w2.up.all)) : (w1.on && !apart(v, R2, D2, w1.dn.d, w1.dn.all)) || (w2.on && !apart(v, R2, D2, w2.dn.d, w2.dn.all));
}
/* The node keeps only where along the ray the nearest object begins and the farthest one ends, r. What lies between, s, changes nothing: neither an object nor a whole group is asked about */
bool beyond(vec2 s, vec2 r){ return s.x < r.x || s.y > r.y; }
void main(){
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec3 o = texelFetch(uNodeP, at, 0).xyz, I = normalize(o - uCam);
  vec4 q = texelFetch(uNodeS, at, 0);
  vec2 m = vec2(0.0), d = vec2(0.0);
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++){
    vec2 n = texelFetch(uNodeS, clamp(at + ivec2(i, j), ivec2(0), ivec2(uGrid)), 0).xy;
    m += n / 25.0; d += n * n / 25.0;
  }
  /* by the wave at the node itself and by the larger one it stands on: the nodes around, their mean and their scatter */
  Wave w1 = waveOf(I, q.xy, q.z), w2 = waveOf(I, m, sqrt(q.z * q.z + 0.5 * max(d.x + d.y - dot(m, m), 0.0)));
  vec4 r = vec4(1e4, 0.0, 1e4, 0.0);
  oLook = r;
  if (!w1.on && !w2.on) return;              /* this side of the wave is turned away */
  float cell = q.w, here = min(0.5 * cell, 1.0), way = distance(o.xz, uCam.xz);   /* right at an object a cell is not a point; farther off the neighbours of the node are enough (scene/water.vert) */
  /* the refracted ray meets things close to the surface, where the way to them is shorter than a cell seen at a low angle: half a cell more on every side */
  vec2 f = abs(I.xz) / max(length(I.xz), 1e-4), pad = 0.5 * (f * cell + f.yx * way * 2.0 * uFanG.w / uGrid.x);
  vec3 wide = vec3(pad.x, 0.0, pad.y);
  for (int e = 0; e < uTreeN;){
    ivec2 te = ivec2((e % OBJ_ROW) * TREE_W, e / OBJ_ROW);
    vec4 a = texelFetch(uTree, te, 0), b = texelFetch(uTree, te + ivec2(1, 0), 0);
    int i = int(b.w);
    if (i < 0){   /* a group: into it or past it; −1 — of it objects are seen through the surface, −2 — in it, −3 — both ways */
      vec3 L = a.xyz - wide, H = b.xyz + wide;
      bool into = i != -2 && beyond(waysTo(o, L, H) - vec2(0.2, 0.0), r.zw) && mayMeet(o, L, H, here, false, w1, w2);
      if (REFLECTED == 1 && i != -1 && !into) into = beyond(waysTo(o, a.xyz, b.xyz) + vec2(-cell, cell), r.xy) && mayMeet(o, a.xyz, b.xyz, here, true, w1, w2);
      e = into ? e + 1 : int(a.w);
      continue;
    }
    e++;
    vec4 seen = texelFetch(uSeen, ivec2(i % OBJ_ROW, i / OBJ_ROW), 0);
    bool byUp = REFLECTED == 1 && seen.z >= 1.0, byDn = seen.x >= 1.0;
    if (!byUp && !byDn) continue;
    vec3 lo = a.xyz, hi = b.xyz;
    float level = texelFetch(uBoxes, ivec2((i % OBJ_ROW) * BOX_W + 3, i / OBJ_ROW), 0).z;   /* of the water at the object, with a little for its slope */
    vec3 l = lo, h = hi;
    if (uSide > 0.0) l.y = max(l.y, level - 0.3); else h.y = min(h.y, level + 0.3);
    if (byUp && l.y < h.y && way < length(max(abs(l.xz - uCam.xz), abs(h.xz - uCam.xz)))){
      vec2 s = waysTo(o, l, h), to = vec2(max(s.x - cell, 0.0), s.y + cell);
      if (beyond(to, r.xy) && found(o, l, h, s.x, here, leastOf(seen.z), true, w1, w2)) r.xy = vec2(min(r.x, to.x), max(r.y, to.y));
    }
    l = lo - wide; h = hi + wide;
    if (uSide > 0.0) h.y = min(h.y, level + 0.3); else l.y = max(l.y, level - 0.3);
    if (byDn && l.y < h.y){
      vec2 s = waysTo(o, l, h), to = vec2(max(s.x - 0.2, 0.0), s.y);
      if (beyond(to, r.zw) && found(o, l, h, s.x, here, leastOf(seen.x), false, w1, w2)) r.zw = vec2(min(r.z, to.x), max(r.w, to.y));
    }
  }
  oLook = r;
}
