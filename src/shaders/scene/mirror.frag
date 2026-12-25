/* For every node of the water mesh: where along its reflected and its refracted ray the water may show an object, from and to, m; from > to — nowhere, and the water shader does not search there at all.
   The rays of the node are known. The ripples and the finer waves throw them about: the reflected ray by twice their slope along the view and less aside, the refracted one by a quarter of it from above and by
   nearly all of it at a low angle. An object takes its angles from there by its distance and by the size of what stands on this side of the water — for the refracted ray on the other side. An object is reflected
   only in the water that is nearer to the camera than its back side. The share of the rays that meet it is counted by all this; where it is below SHARE, the object is not seen */
uniform highp sampler2D uNodeP, uNodeS, uBoxes, uSeen;
uniform vec3 uCam;
uniform vec2 uGrid;
uniform vec4 uFanG;                         /* common/fan.glsl: w — half of the width of the mesh at 1 m */
uniform int uBoxN;
uniform float uSide;                         /* 1 — the camera is in the air, −1 — in the water */
layout(location = 0) out vec4 oLook;         /* xy — of the reflected ray, zw — of the refracted one */
const float SHARE = 0.03;
float below(float x){ return 1.0 / (1.0 + exp(-1.7 * x)); }   /* the normal distribution, within 1 % */
/* A ray d and the axes the spread of the rays goes along: a — in the plane of the ray and the normal, b — aside; sg — the spread, rad */
struct Beam { vec3 d, a, b; vec2 sg; };
Beam beamOf(vec3 d, vec3 I, vec3 N, vec2 sg){ vec3 b = normalize(cross(I, N) + vec3(1e-5, 0.0, 0.0)); return Beam(d, cross(b, d), b, sg); }
/* The box lo … hi from the node o: x — share of the rays of the beam that meet it, y — metres to its farthest corner */
vec2 meets(vec3 o, vec3 lo, vec3 hi, Beam m){
  vec2 a = vec2(9.0, -9.0), b = vec2(9.0, -9.0);          /* angles of its corners from the ray, along and aside */
  float far = 0.0;
  for (int k = 0; k < 8; k++){
    vec3 v = mix(lo, hi, vec3(k & 1, (k >> 1) & 1, k >> 2)) - o;
    float z = dot(v, m.d), x = dot(v, m.a), u = atan(x, z), w = atan(dot(v, m.b), length(vec2(z, x)));
    a = vec2(min(a.x, u), max(a.y, u)); b = vec2(min(b.x, w), max(b.y, w));
    far = max(far, length(v));
  }
  return vec2((below(a.y / m.sg.x) - below(a.x / m.sg.x)) * (below(b.y / m.sg.y) - below(b.x / m.sg.y)), far);
}
/* For a wave with the normal n (xz), the spread of finer slopes sig on it; cell — how long the cell of the mesh is */
void look(vec3 o, vec3 I, vec2 n, float sig, float cell, inout vec4 r){
  vec3 N = vec3(n.x, uSide * sqrt(max(1.0 - dot(n, n), 0.0)), n.y);
  float ci = -dot(I, N);
  if (ci <= 0.0) return;                     /* this side of the wave is turned away */
  /* The refracted ray turns by the slope less the turn of the refraction; at the edge of the window of Snell, seen from the water, it shakes strongly */
  float e = uSide > 0.0 ? 0.75 : 1.33, c2 = 1.0 - e * e * (1.0 - ci * ci), ct = sqrt(max(c2, 0.0)), cs = max(ct, 0.2);
  Beam up = beamOf(reflect(I, N), I, N, 2.0 * sig * vec2(1.0, min(ci + sig, 1.0)) + 0.01),
       dn = beamOf(normalize(e * I + (e * ci - ct) * N), I, N, sig * vec2(abs(1.0 - e * ci / cs), abs(cs - e * ci)) + 0.01);
  float here = min(0.5 * cell, 1.0), way = distance(o.xz, uCam.xz);   /* right at an object a cell is not a point; farther off the neighbours of the node are enough (scene/water.vert) */
  /* the refracted ray meets things close to the surface, where the way to them is shorter than a cell seen at a low angle: half a cell more on every side */
  vec2 f = abs(I.xz) / max(length(I.xz), 1e-4), pad = 0.5 * (f * cell + f.yx * way * 2.0 * uFanG.w / uGrid.x);
  for (int i = 0; i < uBoxN; i++){
    vec4 seen = texelFetch(uSeen, ivec2(i, 0), 0);
    bool byUp = REFLECTED == 1 && seen.z >= 1.0, byDn = seen.x >= 1.0;
    if (!byUp && !byDn) continue;
    vec3 lo = texelFetch(uBoxes, ivec2(0, i), 0).xyz, hi = texelFetch(uBoxes, ivec2(1, i), 0).xyz;
    float level = texelFetch(uBoxes, ivec2(3, i), 0).z;   /* of the water at the object, with a little for its slope */
    vec3 l = lo, h = hi;
    if (uSide > 0.0) l.y = max(l.y, level - 0.3); else h.y = min(h.y, level + 0.3);
    if (byUp && l.y < h.y && way < length(max(abs(l.xz - uCam.xz), abs(h.xz - uCam.xz)))){
      vec2 m = meets(o, l, h, up);
      float near = length(max(max(l - o, o - h), 0.0));
      if (near <= here || m.x > SHARE) r.xy = vec2(min(r.x, max(near - cell, 0.0)), max(r.y, m.y + cell));
    }
    l = lo - vec3(pad.x, 0.0, pad.y); h = hi + vec3(pad.x, 0.0, pad.y);
    if (uSide > 0.0) h.y = min(h.y, level + 0.3); else l.y = max(l.y, level - 0.3);
    if (byDn && l.y < h.y){
      vec2 m = meets(o, l, h, dn);
      float near = length(max(max(l - o, o - h), 0.0));
      if (near <= here || m.x > SHARE) r.zw = vec2(min(r.z, max(near - 0.2, 0.0)), max(r.w, m.y));
    }
  }
}
void main(){
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec3 o = texelFetch(uNodeP, at, 0).xyz, I = normalize(o - uCam);
  vec4 q = texelFetch(uNodeS, at, 0);
  vec2 m = vec2(0.0), d = vec2(0.0);
  oLook = vec4(1e4, 0.0, 1e4, 0.0);
  look(o, I, q.xy, q.z, q.w, oLook);         /* by the wave at the node itself */
  /* and by the larger one it stands on: the nodes around, their mean and their scatter */
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++){
    vec2 n = texelFetch(uNodeS, clamp(at + ivec2(i, j), ivec2(0), ivec2(uGrid)), 0).xy;
    m += n / 25.0; d += n * n / 25.0;
  }
  look(o, I, m, sqrt(q.z * q.z + 0.5 * max(d.x + d.y - dot(m, m), 0.0)), q.w, oLook);
}
