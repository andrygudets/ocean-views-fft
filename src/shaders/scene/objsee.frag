/* Is an object of the host seen at all? A pixel is an object (x). Row 0: how many times its image is above the threshold of the eye — through the surface (x) and in it (z), below 1 it is not seen; the way of
   the light from it to the eye, m (y, w). Row 1: the same for the object seen directly in the water; the contrast through the surface and in it; size of the first image, pixels.
     contrast — the light of the object by its own colour, that of the lamps of the host too, against what is behind it there, after the real water along the ray (scene/watermap.frag), over all the light that comes from that place: the
       reflected sky, the water, the haze, the flying spray;
     smear — the slopes finer than the image and the scattering in the water spread an image of size W over S, S² = W² + 2π·smear², and it pales as many times as its area grows;
     threshold — SEE_MIN for a large spot, for a small one of S pixels SEE_MIN·(1 + (SPOT/S)²): the smaller, the stronger it must be. Turbid water and chaos of rays so raise the smallest size that is seen;
     variegation — waves of the size of the spot change the brightness of the water by themselves, and a spot weaker than maskAt times that is lost among them: a large one is seen on motley water, a small one is not.
   The sea is taken flat here with the mean reflection of its waves; where exactly the rays meet the object is found by the nodes */
uniform highp sampler2D uBoxes, uNodeP;
uniform int uBoxN;
uniform vec3 uCam, uWhiteW, uWhiteA, uFloorC;
uniform vec2 uTan;                           /* tangents of half the angles of the view */
uniform float uPixAng, uBottom, uFloorY, uMist, uSide;   /* uFloorY — mean height of the floor; uSide: 0 — the camera is in the air, 1 — in the water, 2 — at the surface, both are counted */
uniform mat4 uVP;
uniform float uRipR, uLostK, uLostVar[16];
uniform sampler2D uAux1, uAux2;              /* G — height of the coarse and middle cascades, for the spray */
uniform float uHs, uSprayOn;                 /* uSprayOn: 1 — there is spray in the air, 0 — none */
uniform vec3 uKdT;                           /* attenuation of the light by depth, 1/m, for the lamps */
/* The chunks common/bend.glsl and common/lamps.glsl stand right here (js/scene/programs.js): they need uKdT */
#define OBJSEE_LAMPS
out vec4 frag;
const float SEE_MIN = 0.01, SPOT = 3.0;      /* SPOT — by eye */
/* A spot must differ from the water around it as many times more than the water itself does, by the distance: near the camera the eye follows a rock and finds it early, far away it is one of many specks.
   On frames without the threshold rocks at 1.25 changed a pixel by 13 of 255, less than the ripples beside them; from 2.5 they are plain */
float maskAt(float way){ return mix(0.4, 2.0, smoothstep(30.0, 250.0, way)); }
const float STEP = 0.1;                      /* the waves rock the estimate: it goes to the new value by this share per answer, or what is near the threshold would blink */
uniform vec3 uSun, uSunB;                    /* direction of the light and its direct beam */
uniform float uSpark;                        /* strength of the sparkles, 0 — none */
const float BLUR = 0.008;                    /* scattering, m of blur per metre: FLOOR_BLUR_K of common/lighting.glsl */
float lostAt(float side){
  float lm = clamp(log2(max(side * uLostK, 1e-4) / 0.05), 0.0, 15.0);
  int li = int(lm);
  return mix(uLostVar[li], uLostVar[min(li + 1, 15)], lm - float(li));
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
/* Times above the threshold: c — contrast by colours, q — of spotOf, v — variegation of the water by colours at the size of the spot, times maskAt */
float judge(vec3 c, vec3 q, vec3 v){
  vec3 t = vec3(SEE_MIN * (1.0 + SPOT * SPOT / (q.x * q.y)));
  return most(c * q.z / sqrt(t * t + v * v));
}
/* Slope variance of all the waves shorter than l, m: those of the FFT and the ripples, 1.5–40 cm, equal per octave */
float slopesBelow(float l){ return lostAt(0.5 * l / uLostK) + uRipR * clamp(log2(max(l, 1e-3) / 0.015) / 4.74, 0.0, 1.0); }
/* Glint of the sun on water whose mean slope is m and whose finer slopes have the variance a: the same lobe as in water.frag. w — density of the slopes that shine, Gaussian, for the sparkles */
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
     sparkles — their number in the spot is random, as in glintCount of water.frag;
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
/* Light of the lamps on an object: brightness of a white matte surface in it. The lamps are here at their full power, also those dark now (F.sources, js/scene/lamps.js): a flash must not switch objects on and off.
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
/* under — the camera is in the water; down — through the surface, else in it. Returns times above the threshold, way, contrast, size */
vec4 seen(vec3 lo, vec3 hi, float glow, float thin, vec4 tint4, vec4 form, bool under, bool down){
  vec3 tint = tint4.rgb, C = 0.5 * (lo + hi), H = 0.5 * (hi - lo);
  vec2 to = clamp(uCam.xz, lo.xz, hi.xz) - uCam.xz;
  float L = max(length(to), 0.05);
  vec2 u = length(to) > 0.05 ? to / L : normalize(C.xz - uCam.xz + 1e-3);
  bool wet = under != down;                    /* the object looked for is in the water */
  float y0 = 0.0, x = 0.0, h = 1.0, d = 1.0;
  ivec2 n = ivec2(uGrid);
  for (int k = 0; k < 2; k++){                 /* the second time — with the height of the wave where the ray meets it */
    if (wet ? lo.y > y0 - 0.05 : hi.y < y0 + 0.05) return vec4(0.0);
    h = max(abs(uCam.y - y0), 0.2);
    d = wet ? max(y0 - min(hi.y, y0), 0.05) : max(0.5 * (max(lo.y, y0) + hi.y) - y0, 0.05);
    x = down ? turnAt(h, d, L, under ? 0.75 : 1.33) : L * h / (h + d);
    vec2 at = fanOf(uCam.xz + u * x);
    if (k == 0 && all(greaterThan(at, vec2(0.0))) && all(lessThan(at, vec2(1.0)))) y0 = clamp(texelFetch(uNodeP, ivec2(at * uGrid + 0.5), 0).y, -0.5 * h, 0.5 * h);
  }
  vec3 E = vec3(uCam.x + u.x * x, y0, uCam.z + u.y * x);
  float s0 = sqrt(h * h + x * x), s = sqrt(d * d + (L - x) * (L - x)), ci = h / s0, ct = d / s;
  WaterHere w0 = waterAtFan(fanOf(E.xz)), w1 = waterAtFan(fanOf(uCam.xz + to));
  vec3 c = 0.5 * (w0.up + (wet || under ? w1.low : w0.up)), kd = 0.5 * (w0.light + w1.light), body = w0.body;
  /* size of the image and its smear, pixels */
  float tot = s0 + s, lat = 2.0 * halfAlong(vec2(-u.y, u.x), H.xz, form), lon = 2.0 * halfAlong(u, H.xz, form), hgt = hi.y - lo.y, tan1 = sqrt(max(1.0 - ct * ct, 0.0)) / max(ct, 0.05);
  float cut = max(lat, lon), sig = sqrt(0.5 * (uRipR + lostAt(cut))), all = sqrt(0.5 * (uRipR + lostAt(1e4)));   /* waves longer than the object move its image, they do not tear it */
  float nr = under ? 1.33 : 0.75, turn = down ? min(abs(1.0 - nr * ci / max(ct, 0.05)), 4.0) : 2.0, side = down ? abs(ct - nr * ci) : 2.0 * ci, b1 = sig * turn * s, b2 = sig * side * s, b0 = wet ? BLUR * s : 0.0;
  vec2 w = vec2(lat / tot, down && !under ? (lon + hgt * min(tan1, 1.2)) * ci / s0 : (lon * ct + hgt * sqrt(max(1.0 - ct * ct, 0.0))) / tot) / uPixAng;
  vec2 b = vec2(sqrt(b2 * b2 + b0 * b0) / tot, sqrt(b1 * b1 + b0 * b0) * (down && !under ? ci / (max(ct, 0.05) * s0) : 1.0 / tot)) / uPixAng;
  if (s0 > cut && !inFrame(E, (max(w.x, w.y) + 3.0 * max(b.x, b.y)) * uPixAng / uTan.y)) return vec4(0.0);
  vec3 q = spotOf(w * sqrt(tint4.w), b, thin / (tot * uPixAng)), mask = vec3(0.0);
  /* light */
  vec3 dir = vec3(u.x * sqrt(1.0 - ci * ci), 0.0, u.y * sqrt(1.0 - ci * ci)), lamp = tint * lampsUpon(lo, hi, y0, wet), lit0 = tint * uWhiteW + glow, air = tint * uWhiteA + glow + lamp, veil, bg, diff;
  float F;
  if (!under){
    float e = exp(-s0 * (1.7e-4 + 0.005 * uMist * (1.0 - exp(-h / 4.0)) * 4.0 / h));
    if (uSprayOn > 0.5) e *= sprayLeft(uAux1, uAux2, uCam, E, uHs);   /* the flying plumes before the water, as in scene/nodes.frag */
    vec3 sky = skyAt(normalize(dir + vec3(0.0, ci + all, 0.0))).rgb;
    F = rough(ci, all);
    veil = skyAt(vec3(u.x, 0.0, u.y)).rgb * (1.0 - e);
    vec3 V = vec3(-dir.x, ci, -dir.z), sun = glintAt(V, vec2(0.0), 2.0 * all * all).rgb, below = body;
    if (down){
      /* behind the object — the water farther along the ray and the floor */
      float rest = uBottom > 0.5 ? max(y0 - d - uFloorY, 0.0) / max(ct, 0.05) : 1e3;
      vec3 k = c + kd * ct, lit = exp(-kd * d), t = exp(-k * rest), behind = body * (1.0 - t) + (uBottom > 0.5 ? uFloorC * uWhiteW / 1.7689 : vec3(0.0)) * t;
      vec3 o = (tint * uWhiteW * lit + glow + lamp) / 1.7689;
      diff = max(abs(o - behind * lit), 0.2 * o) * exp(-c * s) * (1.0 - F) * (1.0 - w0.hidden) * e;   /* its lit and shaded sides differ even where the mean is that of the water */
      below = behind * exp(-k * s) + body * (1.0 - exp(-k * s));
    } else {
      diff = max(abs(air - sky), 0.2 * air) * F * (1.0 - w0.hidden) * e;
    }
    bg = (F * sky + sun + (1.0 - F) * below) * e + veil;
    mask = variegation(V, E, s0, q.xy, below, w0) * e * maskAt(s0);
  } else {
    vec3 in1 = 1.7689 * body, e = exp(-c * s0);
    float sa = 1.33 * sqrt(max(1.0 - ci * ci, 0.0));
    F = down ? schlick(ct) : sa >= 1.0 ? 1.0 : schlick(sqrt(1.0 - sa * sa));
    vec3 sky = F >= 1.0 ? in1 : 1.7689 * skyAt(normalize(dir + vec3(0.0, down ? ct : sqrt(max(1.0 - sa * sa, 0.0)) + 0.01, 0.0))).rgb;
    if (down) diff = max(abs(1.7689 * air - sky), 0.2 * air) * (1.0 - F) * (1.0 - w0.hidden) * e;
    else { vec3 o = lit0 * exp(-kd * d) + lamp; diff = max(abs(o - in1 * exp(-kd * d)), 0.2 * o) * F * exp(-c * s) * e; }
    bg = ((1.0 - F) * sky + F * in1) * e + in1 * (1.0 - e);
  }
  bg = max(bg, vec3(1e-7));
  return vec4(judge(diff / bg, q, mask / bg), tot, most(diff / bg), sqrt(q.x * q.y));
}
/* The object straight through the water */
float direct(vec3 lo, vec3 hi, float glow, float thin, vec4 tint4, vec4 form){
  vec3 tint = tint4.rgb, p = clamp(uCam, lo, hi), H = hi - lo;
  float s = max(distance(p, uCam), 0.1);
  WaterHere w0 = waterAtFan(fanOf(p.xz));
  vec3 lit = exp(-w0.light * max(-p.y, 0.0)), in1 = 1.7689 * w0.body * lit, o = tint * (uWhiteW * lit + lampsUpon(lo, hi, 0.0, true)) + glow;
  vec2 w = vec2(max(H.x, H.z), max(H.y, 0.5 * min(H.x, H.z))) * sqrt(tint4.w) / (s * uPixAng);
  return judge(max(abs(o - in1), 0.2 * o) * exp(-w0.low * s) / max(in1, vec3(1e-7)), spotOf(w, vec2(BLUR / uPixAng), thin / (s * uPixAng)), vec3(0.0));
}
void main(){
  int i = int(gl_FragCoord.x);
  frag = vec4(0.0);
  if (i >= uBoxN) return;
  vec4 A = texelFetch(uBoxes, ivec2(0, i), 0), B = texelFetch(uBoxes, ivec2(1, i), 0);
  vec4 tint = texelFetch(uBoxes, ivec2(2, i), 0), form = texelFetch(uBoxes, ivec2(3, i), 0);
  vec4 a = vec4(0.0), r = vec4(0.0);
  for (int k = 0; k < 2; k++){
    if (uSide != 2.0 && uSide != float(k)) continue;
    vec4 p = seen(A.xyz, B.xyz, A.w, B.w, tint, form, k == 1, true), q = REFLECTED == 1 ? seen(A.xyz, B.xyz, A.w, B.w, tint, form, k == 1, false) : vec4(0.0);
    if (p.x > a.x) a = p;
    if (q.x > r.x) r = q;
  }
  vec2 was = texelFetch(uBoxes, ivec2(4, i), 0).xy;   /* the last answer, 0 — none */
  if (was.x > 0.0 && a.x > 0.0) a.x = mix(was.x, a.x, STEP);
  if (was.y > 0.0 && r.x > 0.0) r.x = mix(was.y, r.x, STEP);
  frag = gl_FragCoord.y < 1.0 ? vec4(a.xy, r.xy) : vec4(uSide > 0.5 ? direct(A.xyz, B.xyz, A.w, B.w, tint, form) : 0.0, a.z, r.z, a.w);
}
