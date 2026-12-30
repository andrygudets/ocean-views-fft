/* Is an object of the host seen at all? Two pixels an object, the first ones of OBJ_ROW objects, then their second ones, row by row. The first: how many times its image is above the threshold of the eye — through the surface (x) and in it (z), below 1 it is not seen; the way of
   the light from it to the eye, m (y, w). The second: the same for the object seen directly in the water; the smallest detail that is still noticed on it, m: through the surface, in it, directly; −1 — not counted in this frame (uFine).
     contrast — by how much the sides of the object that the eye sees, each in the light it is drawn in (sideLight, common/scene/frame.js) and in that of the lamps of the host, differ from what is behind it there, after the real water
       along the ray (scene/watermap.frag), by the law of the picture; over all the light that comes from that place: the reflected sky, the water, the haze, the flying spray;
     smear — the slopes finer than the image spread an image of size W over S, S² = W² + 2π·smear², and it pales as many times as its area grows;
     blur — the particles of the water scatter a part of the light of the object to aside, and the smaller it is and the longer the way in the water, the less of its contrast is left (imageKeep). So do they in the picture
       (scene/watersurface.glsl, softOf; webgl/scene/soften.js);
     threshold — that of the eye, by luminance or as another tint (common/noticed.glsl), for a small spot of S pixels 1 + (SPOT/S)² times higher: the smaller, the stronger it must be. A chaos of rays so raises the smallest size
       that is seen;
     variegation — waves of the size of the spot change the brightness of the water by themselves, and a spot weaker than maskAt times that is lost among them: a large one is seen on motley water, a small one is not.
   The sea is taken flat here with the mean reflection of its waves; where exactly the rays meet the object is found by the nodes */
uniform highp sampler2D uBoxes, uNodeP;
uniform int uBoxN;
const int OBJ_ROW = 128, BOX_W = 10;           /* as in webgl/scene/objects.js */
vec4 boxOf(int i, int k){ return texelFetch(uBoxes, ivec2((i % OBJ_ROW) * BOX_W + k, i / OBJ_ROW), 0); }   /* texel k of object i */
uniform vec3 uCam, uWhiteW, uWhiteA, uFloorC;
uniform vec4 uSideL[6];                      /* brightness of a white side turned along +x, −x, +y, −y, +z, −z, as in uBoxes */
uniform vec3 uLoss, uAhead;                  /* the mean water, for an eye in it: attenuation of the image, 1/m; how many times brighter it is along a horizontal ray than straight down */
uniform vec2 uTan;                           /* tangents of half the angles of the view */
uniform float uPixAng, uBottom, uFloorY, uMist, uHaze, uSide;   /* uFloorY — mean height of the floor, taken where uFloorMapH (common/scene.glsl) does not say that it has a map of heights: with a map it is that of the node where the ray enters the water; uHaze — attenuation of the light in clear air, 1/m; uSide: 0 — the camera is in the air, 1 — in the water, 2 — at the surface, both are counted */
uniform vec4 uFloorMapH;
uniform mat4 uVP;
uniform float uRipR, uLostK, uLostVar[16];
uniform sampler2DArray uHeights;              /* heights of the waves, for the spray; common/lighting.glsl */
uniform float uHs, uSprayOn;                 /* uSprayOn: 1 — there is spray in the air, 0 — none */
uniform vec3 uKdT;                           /* attenuation of the light by depth, 1/m, for the lamps */
/* The chunks common/bend.glsl and common/lamps.glsl stand right here (webgl/scene/programs.js): they need uKdT */
#define OBJSEE_LAMPS
uniform float uFine;                         /* 1 — the smallest details are counted too: only for an answer that is read, and not for every one (webgl/scene/objects.js) */
bool gFine = false;                          /* and only in the second pixel of an object */
out vec4 frag;
const float SPOT = 3.0;                      /* by eye */
/* A spot must differ from the water around it as many times more than the water itself does, by the distance: near the camera the eye follows a rock and finds it early, far away it is one of many specks.
   On frames without the threshold rocks at 1.25 changed a pixel by 13 of 255, less than the ripples beside them; from 2.5 they are plain */
float maskAt(float way){ return mix(0.4, 2.0, smoothstep(30.0, 250.0, way)); }
const float STEP = 0.1;                      /* the waves rock the estimate: it goes to the new value by this share per answer, or what is near the threshold would blink */
uniform vec3 uSun, uSunB;                    /* direction of the light and its direct beam */
uniform float uSpark;                        /* strength of the sparkles, 0 — none */
float lostAt(float side){
  float lm = clamp(log2(max(side * uLostK, 1e-4) / 0.05), 0.0, 15.0);
  int li = int(lm);
  return mix(uLostVar[li], uLostVar[min(li + 1, 15)], lm - float(li));
}
uniform float uScatB;                        /* scattering of the particles of the mean water, green, 1/m */
/* Share of the contrast of a detail of D metres that s metres of water leave: a copy of imageKeep of common/lighting.glsl, change them together */
float imageKeep(float b, float s, float D){
  float t = max(b * s, 1e-6), sharp = exp(-t), th = min(atan(0.5 * D, s) * sqrt(3.0 / max(t, 1.0)), 3.14159265);
  return sharp + (1.0 - sharp) / (1.0 + pow(0.06 / th, 0.9));
}
float most(vec3 a){ return max(a.r, max(a.g, a.b)); }
float schlick(float c){ float f = 1.0 - clamp(c, 0.0, 1.0); return 0.02 + 0.98 * f * f * f * f * f; }
float rough(float c, float sig){ return 0.02 + 0.98 * pow(1.0 - clamp(c, 0.0, 1.0), 5.0 * exp(-2.69 * sig)) / (1.0 + 22.7 * sig * sqrt(sig)); }   /* as in water.frag */
/* Half of the length of an object along the horizontal direction u */
float halfAlong(vec2 u, vec2 H, vec4 form){ return form.z > 0.0 ? length(vec2(dot(u, form.xy) * form.z, (u.y * form.x - u.x * form.y) * form.w)) : dot(abs(u), H); }
/* w — size of the image, b — smear on each axis, thin — thickness of a thin object: all in pixels. Returns the sides of the spot and what is left of the contrast in it; 0 — thinner than a pixel */
vec3 spotOf(vec2 w, vec2 b, float thin){
  if (thin > 0.0){
    float m = min(b.x, b.y), t = max(sqrt(thin * thin + 6.2832 * m * m), 1.0);
    return vec3(t, max(w.x, w.y), thin / t);
  }
  if (min(w.x, w.y) < 1.0) return vec3(max(w, vec2(0.01)), 0.0);
  vec2 S = sqrt(w * w + 6.2832 * b * b);
  return vec3(S, w.x * w.y / (S.x * S.y));
}
/* Times above the threshold, by luminance or as another tint, whichever is more: x — by how much the spot differs from what is behind it, there — all the light of that place, q — of spotOf, v — variegation of the water at the size
   of the spot, times maskAt; all of them brightness on the way to the screen, by colours */
float judge(vec3 x, vec3 there, vec3 q, vec3 v){
  float small = 1.0 + SPOT * SPOT / (q.x * q.y);
  vec3 t = small * vec3(tintOver(there.r), tintOver(there.g), tintOver(there.b));
  x *= q.z;
  return max(dot(LUMA, x) / length(vec2(small * leastOver(dot(LUMA, there)), dot(LUMA, v))), most(x / sqrt(t * t + v * v)));
}
/* The three sides of object i that are seen along v, the unit direction from it to the eye: lit — their brightness in the air, own — their colours, part — the share of each in the picture; fill — the share of its box that
   the object fills */
struct Sides { vec3 lit[3], own[3], part; float fill; };
Sides sidesOf(int i, vec3 v){
  Sides o;
  o.part = v * v; o.fill = 0.0;
  for (int k = 0; k < 3; k++){
    int n = 2 * k + (v[k] < 0.0 ? 1 : 0);
    vec4 q = boxOf(i, 4 + n);
    o.lit[k] = q.rgb; o.own[k] = q.rgb / max(uSideL[n].rgb, vec3(1e-9)); o.fill += o.part[k] * q.a;
  }
  return o;
}
/* By how much they differ from the brightness behind them, by colours. Each side by itself: a light top on light sand does not hide a dark flank. fade — what is left of the light of the day there, lamp — brightness of a white
   surface in the light of the lamps, glow — its own */
vec3 unlike(Sides o, vec3 fade, vec3 lamp, float glow, vec3 behind){
  vec3 x = vec3(0.0);
  for (int k = 0; k < 3; k++) x += o.part[k] * abs(o.lit[k] * fade + o.own[k] * lamp + glow - behind);
  return x;
}
/* The smallest detail of an object that is still noticed, m: by it the host draws the object coarser (webgl/scene/objects.js). The same judge as for the whole of it, so all that hides the object hides its details too: the light at its depth and of the
   lamps, the water with all that floats in it, the reflection, the glints, the foam, the spray and the haze. x — by how much a large detail would differ from what is around it, there — all the light of that place, v — variegation of the water,
   pixel — m that a pixel takes on the object, b — smear on each axis, pixels, wet — way in the water, m, shrunk — size of the image of a metre there for the blur of the water, size — of the object, m. None is noticed — the size itself */
const float INNER = 0.35, EDGE_PART = 1.0;   /* by how much its parts differ among themselves, a share of its brightness; the share of its difference from what is behind it that a bump of its outline has: all of it, a coarse outline against bright water is seen as
   far as the object itself. The first by frames where one rock was drawn coarser */
vec3 innerOf(Sides o, vec3 fade, vec3 lamp){ vec3 x = vec3(0.0); for (int k = 0; k < 3; k++) x += o.part[k] * (o.lit[k] * fade + o.own[k] * lamp); return x; }
float detailOf(vec3 x, vec3 there, vec3 v, float pixel, vec2 b, float wet, float shrunk, float size){
  float lo = log2(pixel), hi = log2(max(size, 1.01 * pixel));
  for (int i = 0; i < 8; i++){
    float m = i == 0 ? hi : 0.5 * (lo + hi), D = exp2(m);
    bool seen = judge(wet > 0.0 ? x * imageKeep(uScatB, wet, D * shrunk) : x, there, spotOf(vec2(max(D / pixel, 1.0)), b, 0.0), v) >= 1.0;
    if (i == 0){ if (!seen) return size; } else if (seen) hi = m; else lo = m;
  }
  return exp2(hi);
}
/* Slope variance of all the waves shorter than l, m: those of the FFT and the ripples, 1.5–40 cm, equal per octave */
float slopesBelow(float l){ return lostAt(0.5 * l / uLostK) + uRipR * clamp(log2(max(l, 1e-3) / 0.015) / 4.74, 0.0, 1.0); }
/* Glint of the sun on water whose mean slope is m and whose finer slopes have the variance a: the same lobe as in watersurface.glsl. w — density of the slopes that shine, Gaussian, for the sparkles */
vec4 glintAt(vec3 V, vec2 m, float a){
  if (uSun.y <= 0.0) return vec4(0.0);
  vec3 N = normalize(vec3(-m.x, 1.0, -m.y)), h = normalize(V + uSun), x = cross(N, h);
  a = min(a + 0.0005, 0.5);
  float s2 = dot(x, x), g = a / (a * (1.0 - s2) + s2), nl = max(dot(N, uSun), 1e-3), nv = max(dot(N, V), 1e-3);
  return vec4(uSunB * schlick(dot(h, V)) * g * g / (3.1416 * a) * nl * 0.5 / (nl * sqrt(nv * nv * (1.0 - a) + a) + nv * sqrt(nl * nl * (1.0 - a) + a)), exp(-s2 / (max(1.0 - s2, 1e-4) * a)) / (3.1416 * a));
}
/* Brightness of the water where it is tilted by m: the sky and the sun in it and the water below */
vec3 tilted(vec3 V, vec2 m, float a, vec3 below){
  vec2 u = normalize(V.xz + 1e-5);
  float e = asin(clamp(V.y, 0.0, 1.0)) - dot(m, u), f = rough(sin(max(e, 0.02)), sqrt(0.5 * a)), r = sin(clamp(e - dot(m, u), 0.03, 1.5708));
  return f * skyAt(vec3(-u.x * sqrt(1.0 - r * r), r, -u.y * sqrt(1.0 - r * r))).rgb + (1.0 - f) * below + glintAt(V, m, a).rgb;
}
/* Variegation of the water at E in the eye of one who looks for a spot of q pixels: how much the brightness of such a spot differs from that of the water around it, by colours; way — from the eye, m.
     waves — only those about as long as the spot: the shorter ones are averaged in it, over the longer ones it is seen as over a slope. They tilt the mirror of the sky and the path of the sun. Weights — of the
       difference of two Gaussians, the spot and twice as wide, squared, for the lengths 1.4, 2.8, 5.7 and 11 of its size;
     sparkles — their number in the spot is random, as in glintCount of watersurface.glsl;
     patches — foam, bubbles, particles and plankton of the map of the water: the place against the ring around it */
vec3 variegation(vec3 V, vec3 E, float way, vec2 q, vec3 below, WaterHere here){
  float px = way * uPixAng / sqrt(max(V.y, 0.02)), D = px * sqrt(q.x * q.y), a = slopesBelow(D), all = a, v = 0.0;
  const vec4 G = vec4(0.042, 0.218, 0.053, 0.005);
  for (int k = 0; k < 4; k++){ float b = slopesBelow(D * exp2(float(k + 1))); v += G[k] * (b - a); a = b; }
  float m = sqrt(0.5 * v);
  vec2 u = normalize(V.xz + 1e-5) * m, n = vec2(-u.y, u.x);
  vec3 p = 0.5 * (tilted(V, u, all, below) - tilted(V, -u, all, below)), s = 0.5 * (glintAt(V, n, all).rgb - glintAt(V, -n, all).rgb), r = vec3(0.0);
  float fine = slopesBelow(2.0 * uLostK * way * uPixAng / max(V.y, 0.02)), oct = max(log2(2.2 * px / 0.017), 1.0);   /* what a pixel does not show */
  if (uSpark > 0.0){
    vec4 g = glintAt(V, vec2(0.0), fine);
    float lam = 2.4 * g.w * fine / oct;
    if (lam > 1e-3 && lam < 50.0) r = g.rgb * uSpark * fine / (fine + 0.0005) / oct * sqrt(0.225 / (lam * q.x * q.y));
  }
  vec3 ring = vec3(0.0); float hid = 0.0;
  for (int k = 0; k < 4; k++){
    WaterHere w = waterAtFan(fanOf(E.xz + 1.5 * D * vec2(k < 2 ? 1.0 : -1.0, (k & 1) == 0 ? 1.0 : -1.0)));
    ring += 0.25 * w.body; hid += 0.25 * w.hidden;
  }
  vec3 w = (1.0 - schlick(V.y)) * abs(ring - here.body) + abs(hid - here.hidden) * 0.6 * uWhiteA;
  return sqrt(p * p + s * s + r * r + w * w);
}
/* The same for an object in the water seen from the air, where the angle at which the ray meets the surface decides. V — unit direction to the eye, E — the place on the surface, s0, s — the way in the air and in the water, m, ci, ct — cosines of
   the ray to the vertical there, below, here — of the light of the water there, e — what the air leaves.
     size — across a detail takes the angle D / way; up and down the refraction squeezes it: J — m of the ground for a radian of the tilt of the view;
     smear — not only by the waves that a pixel hides: all those shorter than the detail, D · s0 / way on the surface, twice for the half that rises, tear its image. A tilt of the surface turns the ray the more, the lower the view;
     variegation — the detail is lost among the ripples, the glints and the patches of its size, as the whole object is.
   Checked by a model with real rays through waves and by frames where one rock was drawn coarser */
float detailAir(vec3 x, vec3 there, vec3 V, vec3 E, float s0, float s, float ci, float ct, float size, vec3 below, WaterHere here, float e){
  float tot = s0 + s, J = s0 / ci + s * ci / (1.33 * ct * ct * ct), pixel = tot * uPixAng, lo = log2(pixel), hi = log2(max(size, 1.01 * pixel));
  vec2 turn = vec2(abs(ct - 0.75 * ci) / tot, abs(1.0 - 0.75 * ci / ct) / (ct * J)) * s / uPixAng;
  for (int i = 0; i < 8; i++){
    float m = i == 0 ? hi : 0.5 * (lo + hi), D = exp2(m);
    vec2 w = vec2(D / tot, D / (ct * J)) / uPixAng, b = sqrt(0.5 * slopesBelow(2.0 * s0 * max(D / tot, uPixAng / ci))) * turn, S = max(sqrt(w * w + 6.2832 * b * b), 1.0);
    bool seen = judge(x * imageKeep(uScatB, s, D), there, vec3(S, w.x * w.y / (S.x * S.y)), variegation(V, E, s0, S, below, here) * e * maskAt(s0)) >= 1.0;
    if (i == 0){ if (!seen) return size; } else if (seen) hi = m; else lo = m;
  }
  return exp2(hi);
}
/* Where on the surface the ray between heights h and d on its two sides, L apart, turns: n — ratio of the sines, first to second */
float turnAt(float h, float d, float L, float n){
  float a = 0.0, b = L;
  for (int i = 0; i < 14; i++){
    float m = 0.5 * (a + b);
    if (m / sqrt(m * m + h * h) > n * (L - m) / sqrt((L - m) * (L - m) + d * d)) b = m; else a = m;
  }
  return 0.5 * (a + b);
}
/* Is a place of the surface in the frame, with a margin m in shares of its half? */
bool inFrame(vec3 p, float m){
  vec4 q = uVP * vec4(p, 1.0);
  return q.w > 0.0 && max(abs(q.x), abs(q.y)) < (1.15 + m) * q.w;
}
/* Light of the lamps on an object: brightness of a white matte surface in it. The lamps are here at their full power, also those dark now (F.sources, common/scene/lamps.js): a flash must not switch objects on and off.
   lo, hi — the box of the object, y0 — height of the water, wet — the object is looked for in the water: only the part of the box on that side counts. The light is taken at its middle, in a long box — at the point
   of its axis nearest to the lamp; a lamp inside the object lights it as from its surface */
vec3 lampsUpon(vec3 lo, vec3 hi, float y0, bool wet){
  if (wet) hi.y = min(hi.y, y0); else lo.y = max(lo.y, y0);
  lo.y = min(lo.y, hi.y);
  vec3 C = 0.5 * (lo + hi), H = 0.5 * (hi - lo), E = vec3(0.0), l;
  float least = min(H.x, min(H.y, H.z)), r = max(least, 0.01);
  H = max(H - (H.x + H.y + H.z - least - max(H.x, max(H.y, H.z))), 0.0);   /* less the middle one of the three sizes: only a long box has something left */
  for (int i = 0; i < uLampN; i++){
    vec3 p = clamp(uLampP[i].xyz, C - H, C + H), v = uLampP[i].xyz - p;
    E += lampTo(i, p, wet ? max(y0 - p.y, 1e-3) : min(y0 - p.y, -1e-3), l) * min(max(dot(v, v), 1e-4) / (r * r), 1.0);
  }
  return E * 0.31831;
}
/* under — the camera is in the water; down — through the surface, else in it. Returns times above the threshold, way, the smallest detail that is noticed, size of the image */
vec4 seen(int i, vec3 lo, vec3 hi, float glow, float thin, vec4 form, bool under, bool down){
  vec3 C = 0.5 * (lo + hi), H = 0.5 * (hi - lo);
  vec2 to = clamp(uCam.xz, lo.xz, hi.xz) - uCam.xz;
  float L = max(length(to), 0.05);
  vec2 u = length(to) > 0.05 ? to / L : normalize(C.xz - uCam.xz + 1e-3);
  bool wet = under != down;                    /* the object looked for is in the water */
  float y0 = 0.0, x = 0.0, h = 1.0, d = 1.0, yF = uFloorY;
  ivec2 n = ivec2(uGrid);
  for (int k = 0; k < 2; k++){                 /* the second time — with the height of the wave where the ray meets it */
    if (wet ? lo.y > y0 - 0.05 : hi.y < y0 + 0.05) return vec4(0.0);
    h = max(abs(uCam.y - y0), 0.2);
    d = wet ? max(y0 - min(hi.y, y0), 0.05) : max(0.5 * (max(lo.y, y0) + hi.y) - y0, 0.05);
    x = down ? turnAt(h, d, L, under ? 0.75 : 1.33) : L * h / (h + d);
    vec2 at = fanOf(uCam.xz + u * x);
    if (k == 0 && all(greaterThan(at, vec2(0.0))) && all(lessThan(at, vec2(1.0)))){
      vec4 o = texelFetch(uNodeP, ivec2(at * uGrid + 0.5), 0);
      y0 = clamp(o.y, -0.5 * h, 0.5 * h);
      if (uFloorMapH.w > 0.5) yF = o.w;
    }
  }
  vec3 E = vec3(uCam.x + u.x * x, y0, uCam.z + u.y * x);
  float s0 = sqrt(h * h + x * x), s = sqrt(d * d + (L - x) * (L - x)), ci = h / s0, ct = d / s;
  WaterHere w0 = waterAtFan(fanOf(E.xz)), w1 = waterAtFan(fanOf(uCam.xz + to));
  vec3 c = under ? min(0.5 * (w0.up + w1.low), uLoss) : 0.5 * (w0.up + (wet ? w1.low : w0.up)), kd = 0.5 * (w0.light + w1.light), body = w0.body;
  Sides o = sidesOf(i, vec3(-u.x * (L - x), wet ? d : -d, -u.y * (L - x)) / s);   /* the ray leaves the object toward the surface */
  /* size of the image and its smear, pixels */
  float tot = s0 + s, lat = 2.0 * halfAlong(vec2(-u.y, u.x), H.xz, form), lon = 2.0 * halfAlong(u, H.xz, form), hgt = hi.y - lo.y, tan1 = sqrt(max(1.0 - ct * ct, 0.0)) / max(ct, 0.05);
  float cut = max(lat, lon), sig = sqrt(0.5 * (uRipR + lostAt(cut))), all = sqrt(0.5 * (uRipR + lostAt(1e4)));   /* waves longer than the object move its image, they do not tear it */
  float nr = under ? 1.33 : 0.75, turn = down ? min(abs(1.0 - nr * ci / max(ct, 0.05)), 4.0) : 2.0, side = down ? abs(ct - nr * ci) : 2.0 * ci, b1 = sig * turn * s, b2 = sig * side * s;
  vec2 w = vec2(lat / tot, down && !under ? (lon + hgt * min(tan1, 1.2)) * ci / s0 : (lon * ct + hgt * sqrt(max(1.0 - ct * ct, 0.0))) / tot) / uPixAng;
  vec2 b = vec2(b2 / tot, b1 * (down && !under ? ci / (max(ct, 0.05) * s0) : 1.0 / tot)) / uPixAng;
  if (s0 > cut && !inFrame(E, (max(w.x, w.y) + 3.0 * max(b.x, b.y)) * uPixAng / uTan.y)) return vec4(0.0);
  vec3 q = spotOf(w * sqrt(o.fill), b, thin / (tot * uPixAng)), mask = vec3(0.0);
  /* light */
  vec3 dir = vec3(u.x * sqrt(1.0 - ci * ci), 0.0, u.y * sqrt(1.0 - ci * ci)), lamp = lampsUpon(lo, hi, y0, wet), veil, bg, diff, in3;
  vec3 V = vec3(-dir.x, ci, -dir.z), below = body;
  float F, e0 = 1.0;
  if (!under){
    float e = exp(-s0 * (uHaze + 0.005 * uMist * (1.0 - exp(-h / 4.0)) * 4.0 / h));
    if (uSprayOn > 0.5) e *= sprayLeft(uHeights, uCam, E, uHs);   /* the flying plumes before the water, as in scene/nodes.frag */
    vec3 sky = skyAt(normalize(dir + vec3(0.0, ci + all, 0.0))).rgb;
    F = rough(ci, all);
    veil = skyAt(vec3(u.x, 0.0, u.y)).rgb * (1.0 - e);
    vec3 sun = glintAt(V, vec2(0.0), 2.0 * all * all).rgb * pathDense(s0 * uPixAng / sqrt(max(ci, 0.02)));
    e0 = e;
    if (down){
      /* behind the object — the water farther along the ray and the floor */
      float rest = uBottom > 0.5 ? max(y0 - d - yF, 0.0) / max(ct, 0.05) : 1e3;
      vec3 k = c + kd * ct, lit = exp(-kd * d), t = exp(-k * rest), behind = body * (1.0 - t) + (uBottom > 0.5 ? uFloorC * uWhiteW / 1.7689 : vec3(0.0)) * t;
      diff = unlike(o, lit, lamp, glow, 1.7689 * behind * lit) / 1.7689 * exp(-c * s) * (1.0 - F) * (1.0 - w0.hidden) * e;
      in3 = innerOf(o, lit, lamp) / 1.7689 * exp(-c * s) * (1.0 - F) * (1.0 - w0.hidden) * e;
      below = behind * exp(-k * s) + body * (1.0 - exp(-k * s));
    } else {
      diff = unlike(o, vec3(1.0), lamp, glow, sky) * F * (1.0 - w0.hidden) * e;
      in3 = innerOf(o, vec3(1.0), lamp) * F * (1.0 - w0.hidden) * e;
    }
    bg = (F * sky + sun + (1.0 - F) * below) * e + veil;
    mask = variegation(V, E, s0, q.xy, below, w0) * e * maskAt(s0);
  } else {
    vec3 in1 = 1.7689 * body, e = exp(-c * s0);
    float sa = 1.33 * sqrt(max(1.0 - ci * ci, 0.0));
    F = down ? schlick(ct) : sa >= 1.0 ? 1.0 : schlick(sqrt(1.0 - sa * sa));
    vec3 sky = F >= 1.0 ? in1 : 1.7689 * skyAt(normalize(dir + vec3(0.0, down ? ct : sqrt(max(1.0 - sa * sa, 0.0)) + 0.01, 0.0))).rgb;
    if (down){ diff = 1.7689 * unlike(o, vec3(1.0), lamp, glow, sky / 1.7689) * (1.0 - F) * (1.0 - w0.hidden) * e; in3 = 1.7689 * innerOf(o, vec3(1.0), lamp) * (1.0 - F) * (1.0 - w0.hidden) * e; }
    else { vec3 lit = exp(-kd * d); in3 = innerOf(o, lit, lamp) * F * exp(-c * s) * e; diff = unlike(o, lit, lamp, glow, in1 * lit) * F * exp(-c * s) * e; }
    bg = ((1.0 - F) * sky + F * in1) * e + in1 * (1.0 - e);
  }
  /* the blur of the water between the object and the surface or the eye */
  float inWater = under ? (down ? s0 : tot) : wet ? s : 0.0;
  float fine = -1.0;
  if (gFine && down && !under) fine = detailAir(INNER * in3 + EDGE_PART * diff, max(bg, vec3(1e-7)), V, E, s0, s, ci, max(ct, 0.05), length(hi - lo), below, w0, e0);
  else if (gFine && under && !down) fine = length(hi - lo);   /* the reflection in the surface from below is torn by the waves: always the coarsest (webgl/scene/objects.js) */
  else if (gFine){   /* from the water and in the surface only the slopes that a pixel of the surface hides are a smear */
    float spot = 2.0 * s0 * uPixAng / max(ci, 0.05), sigF = sqrt(0.5 * (lostAt(spot) + uRipR * smoothstep(0.01, 0.3, spot)));
    fine = detailOf(INNER * in3 + EDGE_PART * diff, max(bg, vec3(1e-7)), vec3(0.0), tot * uPixAng, b * sigF / max(sig, 1e-4), inWater, under ? inWater / tot : 1.0, length(hi - lo));
  }
  if (inWater > 0.0) diff *= imageKeep(uScatB, inWater, thin > 0.0 ? thin : min(lat, lon * ct + hgt * sqrt(max(1.0 - ct * ct, 0.0))) * (under ? inWater / tot : 1.0));
  bg = max(bg, vec3(1e-7));
  return vec4(judge(diff, bg, q, mask), tot, fine, sqrt(q.x * q.y));
}
/* The object straight through the water, against the water behind it and against the mean floor right behind it, whichever it differs from more */
vec2 direct(int i, vec3 lo, vec3 hi, float glow, float thin){   /* times above the threshold; the smallest detail */
  vec3 p = clamp(uCam, lo, hi), H = hi - lo, v = uCam - 0.5 * (lo + hi);
  float s = max(distance(p, uCam), 0.1), yF = uFloorY;
  v /= max(length(v), 1e-3);
  vec2 at = fanOf(p.xz);
  WaterHere w0 = waterAtFan(at);
  if (uFloorMapH.w > 0.5 && all(greaterThan(at, vec2(0.0))) && all(lessThan(at, vec2(1.0)))) yF = texelFetch(uNodeP, ivec2(at * uGrid + 0.5), 0).w;
  Sides o = sidesOf(i, v);
  vec3 lit = exp(-w0.light * max(-p.y, 0.0)), lamp = lampsUpon(lo, hi, 0.0, true), e = exp(-min(w0.low, uLoss) * s) * imageKeep(uScatB, s, thin > 0.0 ? thin : min(max(H.x, H.z), max(H.y, 0.5 * min(H.x, H.z))));   /* the picture hazes it by the mean water, with the plankton along the ray (underFog): where the water of the place is clearer, by that */
  vec3 water = 1.7689 * w0.body * lit * mix(uAhead, vec3(1.0), clamp(v.y, 0.0, 1.0));   /* the brighter the nearer the ray is to the horizon */
  vec3 q = spotOf(vec2(max(H.x, H.z), max(H.y, 0.5 * min(H.x, H.z))) * sqrt(o.fill) / (s * uPixAng), vec2(0.0), thin / (s * uPixAng));
  float a = judge(unlike(o, lit, lamp, glow, water) * e, max(water, vec3(1e-7)), q, vec3(0.0));
  vec3 left = exp(-min(w0.low, uLoss) * s), in3 = innerOf(o, lit, lamp) * left;
  float fine = !gFine ? -1.0 : detailOf(INNER * in3 + EDGE_PART * unlike(o, lit, lamp, glow, water) * left, max(in3 + water * (1.0 - left), vec3(1e-7)), vec3(0.0), s * uPixAng, vec2(0.0), s, 1.0, length(H));
  if (uBottom < 0.5) return vec2(a, fine);
  vec3 ground = uFloorC * uWhiteW * exp(-w0.light * max(-yF, 0.0));
  return vec2(max(a, judge(unlike(o, lit, lamp, glow, ground) * e, max(ground * e + water * (1.0 - e), vec3(1e-7)), q, vec3(0.0))), fine);
}
void main(){
  ivec2 at = ivec2(gl_FragCoord.xy);
  int i = at.x % OBJ_ROW + at.y * OBJ_ROW;
  frag = vec4(0.0);
  if (i >= uBoxN) return;
  vec4 A = boxOf(i, 0), B = boxOf(i, 1);
  vec4 form = boxOf(i, 2);
  vec4 a = vec4(0.0), r = vec4(0.0);
  bool second = at.x >= OBJ_ROW;
  gFine = second && uFine > 0.5;
  if (second && !gFine) a.z = r.z = -1.0;
  for (int k = 0; k < 2 && (!second || gFine); k++){
    if (uSide != 2.0 && uSide != float(k)) continue;   /* 0 — the eye is in the air, 1 — in the water, 2 — at the surface; −1, 3 — in the air, in the water, and no surface in the frame: only what is seen straight is judged */
    vec4 p = seen(i, A.xyz, B.xyz, A.w, B.w, form, k == 1, true), q = REFLECTED == 1 ? seen(i, A.xyz, B.xyz, A.w, B.w, form, k == 1, false) : vec4(0.0);
    if (p.x > a.x) a = p;
    if (q.x > r.x) r = q;
  }
  vec2 dir = uSide > 0.5 && at.x >= OBJ_ROW ? direct(i, A.xyz, B.xyz, A.w, B.w) : vec2(0.0);
  vec2 was = boxOf(i, 3).xy;   /* the last answer, 0 — none */
  if (was.x > 0.0 && a.x > 0.0) a.x = mix(was.x, a.x, STEP);
  if (was.y > 0.0 && r.x > 0.0) r.x = mix(was.y, r.x, STEP);
  frag = at.x < OBJ_ROW ? vec4(a.xy, r.xy) : vec4(dir.x, a.z, r.z, dir.y);
}
