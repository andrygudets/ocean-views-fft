/* The skin of the corals: patterns with their slopes from one texture (skinTexture, build.js), drawn by the kind of the place, and the sway of what is soft. The twin of skin.wgsl: change them together.
   The numbers it reads (skinNumbers, build.js): swayU, swayK, swayC, swayY, skinSoft; the texture: skinMap */
#if THING_VERTEX
const float SWAY_MOST = 1.5;   /* m: sway.x and sway.w = 1 */
/* sway: how far it may go, shares of SWAY_MOST; phase; how much it moves by itself; size of the colony, shares of SWAY_MOST */
vec3 ownMove(vec3 w, vec4 sway, vec3 place, float size, vec3 base){
  if (sway.x <= 0.0) return w;
  float y = min(w.y + swayY.x, 0.0), mine = fract(sin(dot(place.xz, vec2(12.99, 78.23))) * 437.58), a = 6.2832 * (sway.y + mine);
  vec2 v = vec2(0.0);
  for (int i = 0; i < 2; i++){
    float f = dot(swayK[i].xy, w.xz + swayC.zw), k = swayK[i].z;
    v += (swayU[i].xy * cos(f) + swayU[i].zw * sin(f)) * (exp(k * y) + exp(-k * max(swayY.y + y, 0.5 * swayY.y)));
  }
  v *= (0.8 + 0.4 * mine) / (SWAY_MOST * sway.w * size);
  v = v / sqrt(1.0 + 2.5 * dot(v, v)) + 0.5 * swayC.xy;
  vec3 d = vec3(v.x, -0.4 * dot(v, v), v.y) + 0.22 * sway.z * sin(swayY.z * vec3(0.71, 0.43, 0.59) + a * vec3(1.0, 3.0, 2.0));
  return w + size * d * SWAY_MOST * sway.x;
}
#else
const float SKIN_FAR = 16.0, SKIN_N = 512.0, FLESH_MEAN = 0.18;
vec2 skinAt(vec2 p, float k, vec2 dx, vec2 dy){ return textureGrad(skinMap, vec3(p, k), dx, dy).rg; }
/* Steepest slope of the pattern k, by a tile */
float steep(float k){ return (k > 2.5 ? 0.25 : 0.5) * SKIN_N; }
vec2 slopeAt(vec2 p, float k, vec2 dx, vec2 dy){ return (skinAt(p, 2.0 + k, dx, dy) * 255.0 / 127.5 - 1.0) * steep(k); }
/* The bladder that stands out most at p, a cell of the lattice for each: its normal, how high it is here, about 0…1; cut — by how much it stands out over the next one: 0 — here they meet */
vec4 bladder(vec2 p, out float cut){
  vec2 i = floor(p), f = p - i;
  vec4 best = vec4(0.0, 0.0, 1.0, 0.0);
  float next = 0.0;
  for (int m = -1; m <= 1; m++) for (int l = -1; l <= 1; l++){
    vec2 c = vec2(l, m), q = i + c, u = fract(sin(vec2(dot(q, vec2(127.1, 311.7)), dot(q, vec2(269.5, 183.3)))) * 43758.5453), d = f - c - 0.15 - 0.7 * u;
    float r = 0.68 + 0.27 * fract(7.3 * u.x + 3.1 * u.y), z = sqrt(max(r * r - dot(d, d), 0.0)), h = z > 0.0 ? z + 0.3 * fract(5.7 * u.y + 1.9 * u.x) : 0.0;
    if (h > best.w){ next = best.w; best = vec4(vec3(d, z) / r, h); } else next = max(next, h);
  }
  cut = best.w - next;
  return best;
}
/* The rock from one side: the pattern and its patches, −1…1, and its slope along p. Near by its grains come in: the same pattern once more, seven times as fine */
vec4 rockSide(vec2 p, vec2 dx, vec2 dy){
  float s = skinAt(p, 1.0, dx, dy).g, px = 0.7 * SKIN_N * length(abs(dx) + abs(dy)), near = smoothstep(1.0, 0.4, px);
  vec2 g = slopeAt(p, 3.0, dx, dy);
  if (near > 0.0){
    vec2 q = 7.3 * p.yx + 0.21, qx = 7.3 * dx.yx, qy = 7.3 * dy.yx;
    s += near * 0.35 * (skinAt(q, 1.0, qx, qy).g - 0.5); g += near * 0.35 * 7.3 * slopeAt(q, 3.0, qx, qy).yx;
  }
  return vec4(2.0 * vec2(s, skinAt(0.19 * p.yx + 0.37, 1.0, dx.yx, dy.yx).g) - 1.0, 2.0 * g);
}
/* The labyrinth and the comb (xy) and the slope of the layer k (zw) at the level lod, by a cubic B-spline: so near the squares of the texels do not show */
vec4 smoothSkin(vec2 p, float lod, float k){
  float n = SKIN_N * exp2(-lod);
  vec2 x = p * n - 0.5, i = floor(x), f = x - i, e = 1.0 - f, a = e * e * e / 6.0, b = (4.0 - 3.0 * f * f * (2.0 - f)) / 6.0, d = f * f * f / 6.0, c = 1.0 - a - b - d;
  vec4 at = (i.xyxy + vec4(b / (a + b) - 0.5, d / (c + d) + 1.5)) / n, g = vec4(a + b, c + d), v = vec4(0.0);
  for (int m = 0; m < 4; m++){
    bool l = (m & 1) == 0;
    vec2 q = vec2(l ? at.x : at.z, m < 2 ? at.y : at.w);
    v += (l ? g.x : g.z) * (m < 2 ? g.y : g.w) * vec4(textureLod(skinMap, vec3(q, 0.0), lod).rg, (textureLod(skinMap, vec3(q, k), lod).rg * 255.0 / 127.5 - 1.0) * steep(0.0));
  }
  return v;
}
vec3 skinG;   /* slope of the pattern along the places on the skin */
/* Thick flesh, as of Lobophyllia and Diploastrea: large round folds, only the narrow hollows are dark, near by wrinkles and warts of life size (onFlesh, build.js) */
vec2 fleshy(vec3 p, vec2 dx, vec2 dy, vec2 s, bool maze){
  float big = 1.0 / p.z, px = 0.7 * SKIN_N * length(abs(dx) + abs(dy)), seen = smoothstep(8.0, 3.0, px);
  if (seen <= 0.0) return vec2(0.0, s.y);
  vec4 f = smoothSkin(p.xy, maze ? 2.0 : 1.0, maze ? 2.0 : 3.0);
  float hollow = maze ? smoothstep(0.34, 0.16, f.x) : smoothstep(0.5, 0.78, f.y), top = maze ? smoothstep(0.55, 0.8, f.x) : smoothstep(0.45, 0.3, f.y);
  s.x = seen * (FLESH_MEAN - 1.2 * hollow + 0.25 * top);
  vec2 g = seen * big * (maze ? 3.0 : -2.4) * f.zw;
  float k = 4.3 * big, l = 2.1 * big, near = smoothstep(6.0, 2.0, px * k);
  if (near > 0.0){
    vec2 q = k * p.yx + 0.21, qx = k * dx.yx, qy = k * dy.yx, w = l * p.xy + 0.57, wx = l * dx, wy = l * dy;
    float open = near * (1.0 - 0.7 * hollow);
    s.x += open * (0.4 * (skinAt(q, 0.0, qx, qy).r - 0.5) + 0.4 * (skinAt(w, 1.0, wx, wy).r - 0.5));
    g += open * (0.3 * k * slopeAt(q, 0.0, qx, qy).yx + 0.3 * l * slopeAt(w, 2.0, wx, wy));
  }
  skinG.xy = g;
  return s;
}
Own ownLook(vec3 to){
  vec4 skin = SKIN_FAR * vSkin;
  float kind = skin.w, way = length(to);
  vec3 v = to / way, n = normalize(vNormal), p = skin.xyz, pX = dFdx(p), pY = dFdy(p), X = dFdx(vWorld), Y = dFdy(vWorld);
  float wide = fwidth(64.0 * p.y), coarse = skinSoft.z * min(exp(skinSoft.x * way), skinSoft.y);   /* what the water blurs is read from a coarser level */
  vec4 one = vec4(lessThan(abs(vec4(kind) - vec4(0.0, 1.0, 2.0, 3.0)), vec4(0.5)));
  vec3 dx = coarse * pX, dy = coarse * pY, ball = vec3(0.0, 0.0, 1.0), c = vPaint.rgb;
  vec2 s = vec2(0.0);
  float rough = vPaint.a, edge = abs(dot(n, v));
  skinG = vec3(0.0);
  if (one.w > 0.5){
    vec3 w = pow(abs(normalize(vOwn)), vec3(5.0));
    vec4 r;
    w = max(w / (w.x + w.y + w.z) - 0.03, vec3(0.0)); w /= w.x + w.y + w.z;
    if (w.x > 0.0){ r = w.x * rockSide(p.zy, dx.zy, dy.zy); s += r.xy; skinG.zy += r.zw; }
    if (w.y > 0.0){ r = w.y * rockSide(p.xz, dx.xz, dy.xz); s += r.xy; skinG.xz += r.zw; }
    if (w.z > 0.0){ r = w.z * rockSide(p.xy, dx.xy, dy.xy); s += r.xy; skinG.xy += r.zw; }
  } else if (kind > 6.5){
    float cut, seen = smoothstep(0.55, 0.2, 34.0 * max(length(dx.xy), length(dy.xy)));   /* from afar their mean */
    vec4 b = bladder(34.0 * p.xy, cut);
    if (edge < seen * (0.42 - 0.5 * b.w)) discard;
    c *= mix(0.85, (0.55 + 0.45 * b.w + 0.55 * smoothstep(0.3, 0.1, cut)) * mix(0.42, 1.0, smoothstep(0.0, 0.1, cut)), seen); ball = mix(ball, b.xyz, 0.9 * seen); rough = 0.3;   /* wet */
  } else if (kind > 5.5){   /* pinnules: thin ones side by side, each narrower toward its end; from afar half of the band is left */
    if (wide < 1.0 ? p.x > 0.16 && abs(fract(64.0 * p.y) - 0.5) > 0.36 - 0.2 * p.x : p.x > 0.55) discard;
  } else {
    if (kind > 4.5) one.y = 1.0;
    bool two = one.x + one.y > 0.5;
    vec2 t = skinAt(p.xy, two ? 0.0 : 1.0, dx.xy, dy.xy);
    s = 2.0 * vec2(dot(t, two ? one.xy : one.zw) + 0.5 * (1.0 - one.x - one.y - one.z), skinAt(0.19 * p.yx + 0.37, 1.0, dx.yx, dy.yx).g) - 1.0;
    if (kind > 4.5 && edge < 0.5 - 0.5 * s.x) discard;
    if (one.x + one.y + one.z > 0.5) skinG = vec3(2.0 * slopeAt(p.xy, dot(one.yz, vec2(1.0, 2.0)), dx.xy, dy.xy), 0.0);
    if (p.z > 0.01) s = fleshy(p, dx.xy, dy.xy, s, one.x > 0.5);
  }
  if (kind > 4.5 && kind < 5.5) c *= 1.0 + 0.35 * s.x;   /* the flowers are lighter than the branch between them */
  c *= (1.0 + dot(one, vec4(0.55, 0.55, 0.4, 0.6)) * s.x) * (1.0 + 0.3 * s.y) * mix(vec3(1.0), vec3(1.15, 0.84, 1.05), one.w * smoothstep(0.15, 0.55, s.y));
  skinG *= dot(one, vec4(0.004, 0.0035, 0.0015, 0.012));   /* heights of the patterns, m */
  vec3 A = cross(Y, n), B = cross(n, X);
  float D = dot(X, A), turn = D >= 0.0 ? 1.0 : -1.0;
  n = normalize(abs(D) * n - turn * (dot(skinG, pX) * A + dot(skinG, pY) * B));
  if (kind > 6.5){   /* the directions of the skin on the surface */
    vec3 T = A * pX.x + B * pY.x, S = A * pX.y + B * pY.y;
    float l = max(dot(T, T), dot(S, S));
    if (l > 0.0) n = normalize((T * ball.x + S * ball.y) * turn / sqrt(l) + n * ball.z);
  }
  return Own(max(c, vec3(0.0)), rough, n, vec3(0.0));
}
#endif
