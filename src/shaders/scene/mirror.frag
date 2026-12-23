/* For every node of the water mesh: where along its reflected ray the water may show an object, from and to, m (xy); x > y — nowhere, and the water shader does not search there at all.
   The ray of the node is known. The ripples and the finer waves throw the rays about it, by twice their slope along the view and less aside. An object takes
   its angles from there by its distance and by the size of what stands on this side of the water; an object is reflected only in the water that is nearer to the camera than its back side. The share of the rays that meet it is counted by both; where it is below SHARE, the reflection is not seen */
uniform highp sampler2D uNodeP, uNodeS, uBoxes, uSeen;
uniform vec3 uCam;
uniform int uBoxN;
uniform float uSide;                         /* 1 — the camera is in the air, −1 — in the water */
out vec4 frag;
const float SHARE = 0.03;
float below(float x){ return 1.0 / (1.0 + exp(-1.7 * x)); }   /* the normal distribution, within 1 % */
uniform vec2 uGrid;
/* From where to where along the ray of the node o, m, for a wave with the normal n (xz), the spread of finer slopes sig on it; cell — how long the cell of the mesh is */
void look(vec3 o, vec3 I, vec2 n, float sig, float cell, inout vec2 r){
  vec3 N = vec3(n.x, uSide * sqrt(max(1.0 - dot(n, n), 0.0)), n.y);
  float ci = -dot(I, N);
  if (ci <= 0.0) return;                     /* this side of the wave is turned away */
  vec3 R = reflect(I, N), B = normalize(cross(I, N) + vec3(1e-5, 0.0, 0.0)), A = cross(B, R);   /* the ray; aside; along */
  vec2 sg = 2.0 * sig * vec2(1.0, min(ci + sig, 1.0)) + 0.01;
  float here = min(0.5 * cell, 1.0);         /* right at an object a cell is not a point; farther off the neighbours of the node are enough (scene/water.vert) */
  for (int i = 0; i < uBoxN; i++){
    if (texelFetch(uSeen, ivec2(i, 0), 0).z < 1.0) continue;
    vec3 lo = texelFetch(uBoxes, ivec2(0, i), 0).xyz, hi = texelFetch(uBoxes, ivec2(1, i), 0).xyz;
    float level = texelFetch(uBoxes, ivec2(4, i), 0).z;   /* of the water at the object, with a little for its slope */
    if (uSide > 0.0) lo.y = max(lo.y, level - 0.3); else hi.y = min(hi.y, level + 0.3);
    if (lo.y >= hi.y) continue;
    vec2 a = vec2(9.0, -9.0), b = vec2(9.0, -9.0);        /* angles of its corners from the ray, along and aside */
    float far = 0.0, back = 0.0;             /* back — from the camera to its back side */
    for (int k = 0; k < 8; k++){
      vec3 x = mix(lo, hi, vec3(k & 1, (k >> 1) & 1, k >> 2)), v = x - o;
      float z = dot(v, R), u = atan(dot(v, A), z), w = atan(dot(v, B), length(vec2(z, dot(v, A))));
      a = vec2(min(a.x, u), max(a.y, u)); b = vec2(min(b.x, w), max(b.y, w));
      far = max(far, length(v)); back = max(back, distance(x.xz, uCam.xz));
    }
    if (distance(o.xz, uCam.xz) >= back) continue;
    float near = length(max(max(lo - o, o - hi), 0.0));
    if (near <= here || (below(a.y / sg.x) - below(a.x / sg.x)) * (below(b.y / sg.y) - below(b.x / sg.y)) > SHARE) r = vec2(min(r.x, max(near - cell, 0.0)), max(r.y, far + cell));
  }
}
void main(){
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec3 o = texelFetch(uNodeP, at, 0).xyz, I = normalize(o - uCam);
  vec4 q = texelFetch(uNodeS, at, 0);
  vec2 r = vec2(1e4, 0.0), m = vec2(0.0), d = vec2(0.0);
  look(o, I, q.xy, q.z, q.w, r);             /* by the wave at the node itself */
  /* and by the larger one it stands on: the nodes around, their mean and their scatter */
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++){
    vec2 n = texelFetch(uNodeS, clamp(at + ivec2(i, j), ivec2(0), ivec2(uGrid)), 0).xy;
    m += n / 25.0; d += n * n / 25.0;
  }
  look(o, I, m, sqrt(q.z * q.z + 0.5 * max(d.x + d.y - dot(m, m), 0.0)), q.w, r);
  frag = vec4(r, 0.0, 0.0);
}
