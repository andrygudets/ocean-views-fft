/* Where the water has to look for things (scene/objsee.frag has found them noticeable): each is drawn as a rectangle into a small picture of the wider view, as wide as the slopes of the waves throw the rays about. It holds how near and how far the rays may meet
   it; what lies one over another gives the nearest and the farthest (blend: the larger). Then every node of the water takes from there what lies at its own direction (scene/nodemarks.frag). The twin of webgpu/shaders/scene/objmarks.wgsl: change them together */
layout(location = 5) in vec4 aCopy;          /* number of the thing */
uniform highp sampler2D uThings, uSeenA, uSeenC;   /* the things (scene/objects.vert); the answer of this frame (scene/objsee.frag) */
uniform vec4 uBases[16];
uniform mat4 uVPa, uVPb;                     /* cameras of the pictures for the refracted and for the reflected rays */
uniform vec3 uCam, uEyeB;
uniform vec2 uWide;                          /* tangents of half the angles of the wider view */
uniform float uUp, uUnder, uBendH, uRipR, uLostVar[16];   /* uUp: 1 — the reflected rays */
flat out vec4 vWays;
void main(){
  int i = int(aCopy.x), v = gl_VertexID;
  ivec2 at = ivec2(8 * (i & 127), i >> 7), me = ivec2(i & 127, i >> 7);
  vec4 A = texelFetch(uThings, at + ivec2(3, 0), 0), B = texelFetch(uThings, at + ivec2(4, 0), 0), s = texelFetch(uSeenA, me, 0);
  bool up = uUp > 0.5, under = uUnder > 0.5;
  vec3 base = uBases[int(A.w)].xyz, lo = A.xyz + base, hi = B.xyz + base, eye = up ? uEyeB : uCam;
  float times = up ? s.z : s.x, level = texelFetch(uSeenC, me, 0).x, far = 0.0;
  vWays = vec4(0.0); gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
  /* only what stands on the side of the water where these rays go */
  if (up != under) lo.y = max(lo.y, level - 0.3); else hi.y = min(hi.y, level + 0.3);
  if (times < 1.0 || any(greaterThan(lo, hi))) return;
  vec2 a = vec2(9.0), b = vec2(-9.0);
  for (int k = 0; k < 8; k++){
    vec3 p = mix(lo, hi, vec3(k & 1, (k >> 1) & 1, k >> 2));
    vec4 q = up ? uVPb * vec4(p, 1.0) : uVPa * vec4(uCam + oceanBend(p - uCam, uBendH), 1.0);
    far = max(far, distance(p, eye));
    if (q.w < 0.05){ a = vec2(-1.0); b = vec2(1.0); } else { a = min(a, q.xy / q.w); b = max(b, q.xy / q.w); }
  }
  vec3 d = normalize(0.5 * (lo + hi) - eye);
  float near = max(length(max(max(lo - eye, eye - hi), 0.0)), 0.05), ci = max(abs(d.y), 0.02);
  /* how far aside the waves throw a ray: twice their slope for a reflected one, by Snell for a refracted one; and only on the way behind the surface */
  float n = under ? 1.33 : 0.75, ct = sqrt(max(1.0 - n * n * (1.0 - ci * ci), 0.04)), turn = up ? 2.0 : min(max(abs(1.0 - n * ci / ct), abs(ct - n * ci)), 2.0);
  float after = clamp(1.0 - abs(uCam.y) / (ci * max(far, 0.1)), 0.05, 1.0), many = mix(2.4, 3.2, clamp(log2(max(times, 1.0)) / 7.0, 0.0, 1.0));   /* a bright thing is noticed by a smaller share of the rays */
  vec2 pad = 1.3 * (many * sqrt(0.5 * (uRipR + uLostVar[15])) * turn * after + 0.01) / uWide + 0.06, c = vec2(v == 1 || v == 2 || v == 4, v == 2 || v == 4 || v == 5);
  gl_Position = vec4(mix(a - pad, b + pad, c), 0.0, 1.0);
  vec2 ways = vec2(1.0 / (0.98 * near), 1.02 * far);
  vWays = up ? vec4(0.0, 0.0, ways) : vec4(ways, 0.0, 0.0);
}
