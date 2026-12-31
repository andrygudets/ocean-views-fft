/* Is a thing seen at all, and how fine? A pixel a thing, by its number; the vertices of the things (scene/objects.vert) and of the marks (scene/objmarks.vert) read the answer in the same frame, JavaScript some frames later (webgl/scene/objects.js).
   The rule of the eye: how many times the image of the thing is above the threshold, through the surface or straight in the water; below 1 it is not drawn. A thing that reaches out of the water is judged by its size only.
     What the eye notices is asked of common/noticed.glsl and common/spots.glsl, which have the whole rule; here is found what they ask for: by how much the sides of the thing that the eye sees, each in the light it is drawn in (sideLight, common/scene/frame.js) and in that
     of the lamps, differ from what is behind it, after the real water along the ray (scene/watermap.frag), by the law of the picture; all the light that comes from that place; the size of the image and its smear.
   The sea is taken flat here with the mean reflection of its waves; where exactly the rays meet the thing is found by the nodes. The twin of webgpu/shaders/scene/objsee.wgsl: change them together */
uniform highp sampler2D uThings, uShapes, uNodeP;   /* 8 texels a thing (scene/objects.vert); 6 a form: its sides outward along +x, −x, +y, −y, +z, −z — colour, share of the box that it fills; the nodes */
uniform highp sampler2D uWasA, uWasB;        /* the last answer */
uniform vec4 uBases[16];
uniform vec3 uCam, uWhiteW, uWhiteA, uFloorC;
uniform vec4 uSideL[6];                      /* brightness of a white side turned along the same axes */
uniform vec3 uLoss, uAhead;                  /* the mean water, for an eye in it: attenuation of the image, 1/m; how many times brighter it is along a horizontal ray than straight down */
uniform vec2 uTan;                           /* tangents of half the angles of the view */
uniform float uBottom, uFloorY, uMist, uHaze, uSide, uDot2;   /* uFloorY — mean height of the floor, taken where uFloorMapH (common/scene.glsl) does not say that it has a map of heights: with a map it is that of the node where the ray enters the water; uHaze — attenuation of the light in clear air, 1/m;
                                                 uSide: 0 — the camera is in the air, 1 — in the water, 2 — at the surface, both are counted; −1, 3 — in the air, in the water, and no surface in the frame: only what is seen straight is judged; uDot2 — m that a pixel of the picture for the water takes a metre away */
uniform vec4 uFloorMapH;
uniform mat4 uVP;
uniform sampler2DArray uHeights;             /* heights of the waves, for the spray; common/lighting.glsl */
uniform float uHs, uSprayOn;                 /* uSprayOn: 1 — there is spray in the air, 0 — none */
uniform vec3 uKdT;                           /* attenuation of the light by depth, 1/m, for the lamps */
/* The chunks common/bend.glsl and common/lamps.glsl stand right here (webgl/scene/programs.js): they need uKdT */
#define OBJSEE_LAMPS
flat in ivec3 vAsk;
layout(location = 0) out vec4 oTimes;        /* times above the threshold and the way of the light, m: through the surface, in it */
layout(location = 1) out vec4 oFine;         /* times straight in the water; the smallest detail that is noticed, m, −1 — not known: through the surface, in it, straight */
layout(location = 2) out vec4 oLevel;        /* level of the water at the thing, m; 1 — it reaches out of it */
bool gFine = false;
vec4 m0, m1, m2;
int gShape;
/* The three sides of the thing that are seen along v, the unit direction from it to the eye: lit — their brightness in the air, own — their colours, part — the share of each in the picture; fill — the share of its box that the thing fills */
struct Sides { vec3 lit[3], own[3], part; float fill; };
Sides sidesOf(vec3 v){
  Sides o;
  o.part = v * v; o.fill = 0.0;
  vec3 far = max(vec3(length(vec3(m0.x, m1.x, m2.x)), length(vec3(m0.y, m1.y, m2.y)), length(vec3(m0.z, m1.z, m2.z))), vec3(1e-9));
  for (int k = 0; k < 3; k++){   /* the sides of the world from the sides of the form, by how much each of its axes looks there */
    float s = v[k] < 0.0 ? -1.0 : 1.0;
    vec3 a = s * (k == 0 ? m0.xyz : k == 1 ? m1.xyz : m2.xyz) / far;
    vec4 q = vec4(0.0);
    for (int n = 0; n < 3; n++) q += a[n] * a[n] * texelFetch(uShapes, ivec2(2 * n + (a[n] < 0.0 ? 1 : 0), gShape), 0);
    o.own[k] = q.rgb; o.lit[k] = q.rgb * uSideL[2 * k + (s < 0.0 ? 1 : 0)].rgb; o.fill += o.part[k] * q.a;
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
vec3 innerOf(Sides o, vec3 fade, vec3 lamp){ vec3 x = vec3(0.0); for (int k = 0; k < 3; k++) x += o.part[k] * (o.lit[k] * fade + o.own[k] * lamp); return x; }
/* Half of the length of a thing along the horizontal direction u */
float halfAlong(vec2 u, vec2 H, vec4 form){ return form.z > 0.0 ? length(vec2(dot(u, form.xy) * form.z, (u.y * form.x - u.x * form.y) * form.w)) : dot(abs(u), H); }
/* Where on the surface the ray between heights h and d on its two sides, L apart, turns: n — ratio of the sines, first to second */
float turnAt(float h, float d, float L, float n){
  float a = 0.0, b = L;
  for (int i = 0; i < 14; i++){
    float m = 0.5 * (a + b);
    if (m / sqrt(m * m + h * h) > n * (L - m) / sqrt((L - m) * (L - m) + d * d)) b = m; else a = m;
  }
  return 0.5 * (a + b);
}
/* Is a place of the surface in the frame, with a margin of m pixels on each axis? And a quarter of its half more: JavaScript makes the lists by an answer some frames old, so a thing has to be known before it comes into the frame (on WebGPU 1.05) */
bool inFrame(vec3 p, vec2 m){
  vec4 q = uVP * vec4(p, 1.0);
  return q.w > 0.0 && all(lessThan(abs(q.xy), (1.25 + m * uPixAng / uTan) * q.w));
}
bool onMesh(vec2 at){ return all(greaterThan(at, vec2(0.0))) && all(lessThan(at, vec2(1.0))); }
/* Place of the node of the water nearest to at, 0…1 over the mesh, and the height of the ground under it */
vec4 nodeAt(vec2 at){ return texelFetch(uNodeP, ivec2(at * uGrid + 0.5), 0); }
/* Light of the lamps on a thing: brightness of a white matte surface in it. The lamps are here at their full power, also those dark now (F.sources, common/scene/lamps.js): a flash must not switch things on and off.
   lo, hi — the box of the thing, y0 — height of the water, wet — the thing is looked for in the water: only the part of the box on that side counts. The light is taken at its middle, in a long box — at the point
   of its axis nearest to the lamp; a lamp inside the thing lights it as from its surface */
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
/* under — the camera is in the water; down — through the surface, else in it. Returns times above the threshold, way, the smallest detail that is noticed */
vec3 through(vec3 lo, vec3 hi, float glow, float thin, vec4 form, bool under, bool down){
  vec3 C = 0.5 * (lo + hi), H = 0.5 * (hi - lo), none = vec3(0.0, 0.0, -1.0);
  vec2 to = clamp(uCam.xz, lo.xz, hi.xz) - uCam.xz;
  float L = max(length(to), 0.05);
  vec2 u = length(to) > 0.05 ? to / L : normalize(C.xz - uCam.xz + 1e-3);
  bool wet = under != down;                    /* the thing looked for is in the water */
  float y0 = 0.0, x = 0.0, h = 1.0, d = 1.0, yF = uFloorY;
  for (int k = 0; k < 2; k++){                 /* the second time — with the height of the wave where the ray meets it */
    if (wet ? lo.y > y0 - 0.05 : hi.y < y0 + 0.05) return none;
    h = max(abs(uCam.y - y0), 0.2);
    d = wet ? max(y0 - min(hi.y, y0), 0.05) : max(0.5 * (max(lo.y, y0) + hi.y) - y0, 0.05);
    x = down ? turnAt(h, d, L, under ? 0.75 : 1.33) : L * h / (h + d);
    vec2 at = fanOf(uCam.xz + u * x);
    if (k == 0 && onMesh(at)){
      vec4 o = nodeAt(at);
      y0 = clamp(o.y, -0.5 * h, 0.5 * h);
      if (uFloorMapH.w > 0.5) yF = o.w;
    }
  }
  vec3 E = vec3(uCam.x + u.x * x, y0, uCam.z + u.y * x);
  float s0 = sqrt(h * h + x * x), s = sqrt(d * d + (L - x) * (L - x)), ci = h / s0, ct = d / s;
  WaterHere w0 = waterAtFan(fanOf(E.xz)), w1 = waterAtFan(fanOf(uCam.xz + to));
  vec3 c = under ? min(0.5 * (w0.up + w1.low), uLoss) : 0.5 * (w0.up + (wet ? w1.low : w0.up)), kd = 0.5 * (w0.light + w1.light), body = w0.body;
  Sides o = sidesOf(vec3(-u.x * (L - x), wet ? d : -d, -u.y * (L - x)) / s);   /* the ray leaves the thing toward the surface */
  /* size of the image and its smear, pixels */
  float tot = s0 + s, lat = 2.0 * halfAlong(vec2(-u.y, u.x), H.xz, form), lon = 2.0 * halfAlong(u, H.xz, form), hgt = hi.y - max(lo.y, min(yF, hi.y)), flat_ = sqrt(max(1.0 - ct * ct, 0.0)), tan1 = flat_ / max(ct, 0.05);
  float cut = max(lat, lon), sig = sqrt(0.5 * (uRipR + lostAt(cut))), all = sqrt(0.5 * (uRipR + lostAt(1e4)));   /* waves longer than the thing move its image, they do not tear it */
  float nr = under ? 1.33 : 0.75, turn = down ? min(abs(1.0 - nr * ci / max(ct, 0.05)), 4.0) : 2.0, side = down ? abs(ct - nr * ci) : 2.0 * ci, b1 = sig * turn * s, b2 = sig * side * s;
  vec2 w = vec2(lat / tot, down && !under ? (lon + hgt * min(tan1, 1.2)) * ci / s0 : (lon * ct + hgt * flat_) / tot) / uPixAng;
  vec2 b = vec2(b2 / tot, b1 * (down && !under ? ci / (max(ct, 0.05) * s0) : 1.0 / tot)) / uPixAng;
  float spot = 2.0 * s0 * uPixAng / max(ci, 0.05), sigF = sqrt(0.5 * (lostAt(spot) + uRipR * smoothstep(0.01, 0.3, spot)));   /* the slopes that a pixel of the surface hides */
  /* the water reads the picture of what lies in it from a mip whose texel is as large as this smear, at least from its finest one (objMeet, scene/watersurface.glsl): alike across and up, so what is flat on the screen is lost */
  if (down && !under) b = max(b, vec2(0.4 * max(uDot2, (s0 * uPixAng + max(uPixAng, (1.0 - 0.75 * ci / max(ct, 0.05)) * sigF) * s) / tot) / uPixAng));
  if (s0 > cut && !inFrame(E, 0.5 * w + 2.0 * b * all / max(sig, 1e-4))) return none;   /* half of the image and as far as the waves throw it, on each axis */
  vec3 q = spotOf(w * sqrt(o.fill), b, thin / (tot * uPixAng)), mask = vec3(0.0);
  Place place = Place(vec3(0.0), vec3(0.0), vec3(0.0), 0.0);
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
    vec3 glint = glintOn(V, vec3(0.0, 1.0, 0.0), 2.0 * all * all), sun = glint * pathDense(s0 * uPixAng / sqrt(max(ci, 0.02)));
    e0 = e;
    if (down){
      /* The light and the water are those of the middle of what is seen of the thing: at its top the red is still alive, and the whole of it was promised a tint. Behind it — the water farther along the ray and the floor */
      float zm = max(y0 - 0.5 * (min(hi.y, y0) + max(lo.y, min(yF, hi.y))), 0.05), sm = s * zm / d, rest = uBottom > 0.5 ? max(y0 - zm - yF, 0.0) / max(ct, 0.05) : 1e3;
      vec3 k = c + kd * ct, lit = exp(-kd * zm), t = exp(-k * rest), behind = body * (1.0 - t) + (uBottom > 0.5 ? uFloorC * uWhiteW / 1.7689 : vec3(0.0)) * t;
      vec3 left = exp(-c * sm) * (1.0 - F) * (1.0 - w0.hidden) * e / 1.7689;
      diff = unlike(o, lit, lamp, glow, 1.7689 * behind * lit) * left;
      in3 = innerOf(o, lit, lamp) * left;
      below = behind * exp(-k * sm) + body * (1.0 - exp(-k * sm));
    } else {
      diff = unlike(o, vec3(1.0), lamp, glow, sky) * F * (1.0 - w0.hidden) * e;
      in3 = innerOf(o, vec3(1.0), lamp) * F * (1.0 - w0.hidden) * e;
    }
    place = Place(F * sky + glint + (1.0 - F) * below, (1.0 - F) * below, glint, w0.hidden);
    bg = (F * sky + sun + place.inside) * e + veil;
    mask = motley(place, sizeOn(s0, ci, q.xy)) * e;
  } else {
    vec3 in1 = 1.7689 * body, e = exp(-c * s0);
    float sa = 1.33 * sqrt(max(1.0 - ci * ci, 0.0));
    F = down ? schlick(ct) : sa >= 1.0 ? 1.0 : schlick(sqrt(1.0 - sa * sa));
    vec3 sky = F >= 1.0 ? in1 : 1.7689 * skyAt(normalize(dir + vec3(0.0, down ? ct : sqrt(max(1.0 - sa * sa, 0.0)) + 0.01, 0.0))).rgb;
    if (down){ vec3 left = 1.7689 * (1.0 - F) * (1.0 - w0.hidden) * e; diff = unlike(o, vec3(1.0), lamp, glow, sky / 1.7689) * left; in3 = innerOf(o, vec3(1.0), lamp) * left; }
    else { vec3 lit = exp(-kd * d), left = F * exp(-c * s) * e; in3 = innerOf(o, lit, lamp) * left; diff = unlike(o, lit, lamp, glow, in1 * lit) * left; }
    bg = ((1.0 - F) * sky + F * in1) * e + in1 * (1.0 - e);
  }
  /* the blur of the water between the thing and the surface or the eye */
  float inWater = under ? (down ? s0 : tot) : wet ? s : 0.0, shrunk = under ? inWater / tot : 1.0, keep = inWater > 0.0 ? imageKeep(uScatB, inWater, thin > 0.0 ? thin : min(lat, lon * ct + hgt * flat_) * shrunk) : 1.0, fine = -1.0;
  bg = max(bg, vec3(1e-7));
  float times = judge(diff * keep, bg, q, mask);
  if (!gFine || times < 1.0) return vec3(times, tot, fine);   /* the details of what is not drawn are not looked for */
  if (down && !under) fine = detailAir(detailDiff(in3, diff), bg, s0, s, ci, max(ct, 0.05), length(hi - lo), place, e0);
  else if (under && !down) fine = length(hi - lo);   /* the reflection in the surface from below is torn by the waves: always the coarsest */
  else fine = detailOf(detailDiff(in3, diff), bg, vec3(0.0), tot * uPixAng, b * sigF / max(sig, 1e-4), inWater, shrunk, length(hi - lo));   /* from the water and in the surface only the slopes that a pixel of the surface hides are a smear */
  return vec3(times, tot, fine);
}
/* The thing straight through the water, against the water behind it and against the mean floor right behind it, whichever it differs from more */
vec2 direct(vec3 lo, vec3 hi, float glow, float thin, bool sees){   /* times above the threshold; the smallest detail */
  vec3 p = clamp(uCam, lo, hi), H = hi - lo, v = uCam - 0.5 * (lo + hi);
  float s = max(distance(p, uCam), 0.1), yF = uFloorY;
  v /= max(length(v), 1e-3);
  vec2 at = fanOf(p.xz);
  WaterHere w0 = waterAtFan(at);
  if (sees && uFloorMapH.w > 0.5 && onMesh(at)) yF = nodeAt(at).w;
  H.y = hi.y - max(lo.y, min(yF, hi.y));   /* the foot in the sand is not seen */
  Sides o = sidesOf(v);
  vec3 lit = exp(-w0.light * max(-p.y, 0.0)), lamp = lampsUpon(lo, hi, 0.0, true), left = exp(-min(w0.low, uLoss) * s), e = left * imageKeep(uScatB, s, thin > 0.0 ? thin : min(max(H.x, H.z), max(H.y, 0.5 * min(H.x, H.z))));   /* the picture hazes it by the mean water, with the plankton along the ray (underFog): where the water of the place is clearer, by that */
  vec3 water = 1.7689 * w0.body * lit * mix(uAhead, vec3(1.0), clamp(v.y, 0.0, 1.0));   /* the brighter the nearer the ray is to the horizon */
  vec3 q = spotOf(vec2(max(H.x, H.z), max(H.y, 0.5 * min(H.x, H.z))) * sqrt(o.fill) / (s * uPixAng), vec2(0.0), thin / (s * uPixAng));
  float a = judge(unlike(o, lit, lamp, glow, water) * e, max(water, vec3(1e-7)), q, vec3(0.0));
  if (uBottom > 0.5){
    vec3 ground = uFloorC * uWhiteW * exp(-w0.light * max(-yF, 0.0));
    a = max(a, judge(unlike(o, lit, lamp, glow, ground) * e, max(ground * e + water * (1.0 - e), vec3(1e-7)), q, vec3(0.0)));
  }
  if (!gFine || a < 1.0) return vec2(a, -1.0);
  vec3 in3 = innerOf(o, lit, lamp) * left;
  return vec2(a, detailOf(detailDiff(in3, unlike(o, lit, lamp, glow, water) * left), max(in3 + water * (1.0 - left), vec3(1e-7)), vec3(0.0), s * uPixAng, vec2(0.0), s, 1.0, length(H)));
}
/* The new judgement q — times above the threshold, metres, detail — over the last one: smoothly, so that a wave does not switch things on and off */
vec3 judged(vec3 was, vec3 q){ return vec3(was.x > 0.0 && q.x > 0.0 ? mix(was.x, q.x, SPOT_EASE) : q.x, q.y, q.z < 0.0 ? was.z : q.z); }
void main(){
  ivec2 here = ivec2(gl_FragCoord.xy), at = ivec2(8 * (vAsk.x & 127), vAsk.x >> 7);
  vec4 A = texelFetch(uThings, at + ivec2(3, 0), 0), B = texelFetch(uThings, at + ivec2(4, 0), 0), form = texelFetch(uThings, at + ivec2(5, 0), 0), g = texelFetch(uThings, at + ivec2(6, 0), 0);
  m0 = texelFetch(uThings, at, 0); m1 = texelFetch(uThings, at + ivec2(1, 0), 0); m2 = texelFetch(uThings, at + ivec2(2, 0), 0); gShape = int(B.w);
  vec3 base = uBases[int(A.w)].xyz, lo = A.xyz + base, hi = B.xyz + base, down = vec3(0.0, 0.0, -1.0), up = down, dir = down;
  float glow = most(g.rgb), size = length(hi - lo), near = max(length(max(max(lo - uCam, uCam - hi), 0.0)), 0.1), level = 0.0;
  bool sees = uSide >= 0.0 && uSide < 3.0, wet = uSide > 0.5, dry = uSide < 0.5 || uSide == 2.0;
  if (vAsk.y == 0){ vec4 a = texelFetch(uWasA, here, 0), b = texelFetch(uWasB, here, 0); down = vec3(a.xy, b.y); up = vec3(a.zw, b.z); dir = vec3(b.x, 0.0, b.w); }
  vec2 mid = fanOf(0.5 * (lo.xz + hi.xz));
  if (sees && onMesh(mid)) level = clamp(nodeAt(mid).y, -2.0 * uHs, 2.0 * uHs);
  bool sticks = hi.y > level - 0.25, sinks = lo.y < level + 0.25, turn = vAsk.z > 0;
  if (size < SPOT_PIXELS * uPixAng * near){ oTimes = vec4(0.0); oFine = vec4(0.0, -1.0, -1.0, -1.0); oLevel = vec4(level, 0.0, 0.0, 0.0); return; }
  if (wet && !sticks){ gFine = turn || dir.z < 0.0 || dir.x < 1.0; vec2 q = direct(lo, hi, glow, g.w, sees); dir = judged(dir, vec3(q.x, 0.0, q.y)); }
  else dir = vec3(0.0, 0.0, -1.0);
  for (int k = 0; k < (REFLECTED == 1 ? 2 : 1); k++){   /* through the surface, in it */
    bool through_ = k == 0;
    vec3 was = through_ ? down : up, a = vec3(0.0, 0.0, -1.0);
    gFine = turn || was.z < 0.0 || was.x < 1.0;
    if (sees && dry && (through_ ? sinks : sticks)) a = through(lo, hi, glow, g.w, form, false, through_);
    if (sees && wet && (through_ ? sticks : sinks)){ vec3 b = through(lo, hi, glow, g.w, form, true, through_); if (b.x > a.x) a = b; }
    a = a.x > 0.0 ? judged(was, a) : vec3(0.0, 0.0, -1.0);
    if (through_) down = a; else up = a;
  }
  if (REFLECTED == 0) up = vec3(0.0, 0.0, -1.0);
  oTimes = vec4(down.xy, up.xy); oFine = vec4(dir.x, down.z, up.z, dir.z); oLevel = vec4(level, sticks ? 1.0 : 0.0, 0.0, 0.0);
}
