/* For every node of the water mesh: 1 — the light of a lamp of the host (common/scene/lamps.js) may be seen on the water there or through it, 0 — it is not. The cells at the marked nodes are drawn by the program of the
   water with lamps, all others by the usual one (scene/waterplace.vert, fromMesh in scene/water.frag): so the light costs nothing where nobody sees it. For the camera in the air.
   Seen — the lamps change the colour on the screen by SEEN or more on top of the darkest that the place can be, the body of its water. What they add is an estimate from above by the formulas of lampsOn, glintOf,
   throughOf, of the light on the floor and on the objects (scene/water.frag, scene/watersurface.glsl) and of lampRay (common/lamps.glsl): they change together. A node left out where the light is seen would show the edge of its cell */
uniform highp sampler2D uNodeP, uNodeS, uNodeO;   /* the nodes: place and height of the floor, slopes (scene/nodes.frag); where objects may be met (scene/mirror.frag) */
uniform vec3 uCam, uKdT, uEdUp, uFloorC;          /* attenuation of the light by depth, 1/m; irradiance that entered the water; mean colour of the floor */
uniform vec2 uGrid;
uniform float uObjOn, uBottom;
uniform vec3 uFloorSpan;                         /* lowest and highest level of the ground, m; 1 — it has a map of heights, 0 — none (floorSpan, common/scene/floor.js) */
/* The chunks common/bend.glsl and common/lamps.glsl stand right here (webgl/scene/programs.js): they need uKdT */
#define LAMPMARK_LAMPS
out vec4 frag;
const float SEEN = 2.0 / 255.0, WHITE = 0.92, TILT = 3.5;   /* TILT — how far from the wave a facet may be tilted, in shares of the spread of the slopes */
/* The slope between the unit directions n and h */
float slopeOf(vec3 n, vec3 h){ float c = dot(n, h); return c > 0.0 ? length(cross(n, h)) / max(c, 1e-4) : 1e4; }
/* The largest density of the facets (GGX) that miss the direction needed by the slope s, over all the roughness a that a pixel may have, a0 … v */
float lobeMost(float s, float a0, float v, out float a){
  float s2 = s * s / (1.0 + s * s);
  a = clamp(s2, a0, v);
  float r = a * (1.0 - s2) + s2;
  return a / (3.14159265 * r * r);
}
/* Brightness of a white matte surface turned to lamp i at the point p, z metres under the water, 0 and below — in the air. The waves may shift it by off metres: it is taken as much nearer to the lamp.
   thing — an object: the usual program shows it as the materials of three.js count the lamp, straight and without the water (lampsReal, common/lamps.glsl), and what is larger counts */
vec3 whiteBy(int i, vec3 p, float z, float off, bool thing){
  bool deep = z > 0.0;
  vec3 v = uLampP[i].xyz - p, l;
  if (deep != (uLampC[i].a > 0.0)) v.y = 0.0;   /* it stays on its side of the water */
  v *= min(off / max(length(v), 1e-4), 1.0);
  float top = max(min(z, z - v.y), 0.0);
  vec3 E = lampTo(i, p + v, deep ? max(z - v.y, 1e-3) : min(z - v.y, -1e-3), l);
  if (thing){
    float d = max(distance(uLampP[i].xyz, p + v), 0.1);
    E = max(E, uLampC[i].rgb * (lampWin(d, uLampP[i].w) / (d * d)) * exp(-uKdT * top));
  }
  return WHITE * 0.31831 * E;
}
/* The same for an object that the ray from o along d may meet between the metres r: at the place nearest to the lamp. turn — metres of its shift by the waves per metre of the ray */
vec3 thingBy(int i, vec3 o, vec3 d, vec2 r, float turn, bool up){
  float s = clamp(dot(uLampP[i].xyz - o, d), r.x, r.y);
  return whiteBy(i, o + d * s, up ? min(-d.y * s, -1e-3) : max(-d.y * s, 1e-3), turn * s, true);
}
/* The most brightness that the lamps add at the node o for a wave with the normal n (xz) and the spread sig of the finer slopes on it, on an axis. look — of the node, foam — the largest share of foam in a pixel here */
vec3 lampsAdd(vec4 o, vec3 I, vec2 n, float sig, vec4 look, WaterHere w, float foam){
  vec3 N = vec3(n.x, sqrt(max(1.0 - dot(n, n), 0.0)), n.y), V = -I, sum = vec3(0.0);
  float low = max(0.35 * abs(V.y), 0.02), c = dot(N, V);
  if (c < low){ N = normalize(N + V * (low - c)); c = dot(N, V); }   /* on the top of a crest, as in water.frag */
  float reach = TILT * sig, v = min(2.0 * sig * sig + 0.0005, 0.5), cn = max(c - reach, low);   /* cn — of the facet seen at the lowest angle */
  vec3 T = refract(I, N, 0.75), R = reflect(I, N), ct = min(w.up, w.low), E, G, l;
  float turn = reach * abs(1.0 - 0.75 * c / max(-dot(T, N), 0.2)), f = 1.0 - cn, F = 0.02 + 0.98 * f * f * f * f * f, a, d;   /* turn — of the refracted ray by such a facet; F — mirrored by it at most */
  for (int i = 0; i < uLampN; i++){
    bool wet = uLampC[i].a > 0.0;
    E = lampRay(i, o.xyz, wet ? 1e-3 : -1e-3, l, d);
    G = E * lampWin(d, uLampG[i]);
    E *= lampWin(d, uLampP[i].w);
    float lV = dot(l, V);
    if (!wet){
      /* mirrored, and what enters the water and comes back from its body: straight down it answers as to the light of the day, aside up to 3 times stronger (waterRad, common/lighting.glsl) */
      vec3 h = l + V;
      float D = lobeMost(max(slopeOf(N, h / max(length(h), 1e-4)) - reach, 0.0), 0.0005, v, a), x = 1.0 - sqrt(max(0.5 + 0.5 * lV, 0.0)), x2 = x * x;
      sum += G * (D * (0.02 + 0.98 * x2 * x2 * x) * 0.5 / sqrt(cn * cn * (1.0 - a) + a)) + 3.0 * w.body / max(uEdUp, vec3(1e-6)) * E * (max(l.y, 0.0) * 0.97);
    } else if (lV < -1.0 / 1.33){
      /* through the surface */
      vec3 h = -normalize(1.33 * l + V);
      if (dot(h, N) > 0.0) h = -h;
      float D = lobeMost(max(slopeOf(-N, h) - reach, 0.0), 0.002, max(v, 0.002), a), oH = abs(dot(V, h)), iH = abs(dot(l, h)), den = oH - 1.33 * iH;
      sum += G * (smoothstep(1.0 / 1.33, 1.0 / 1.33 + 0.08, -lV) * min(oH * iH * 0.97 * D / (max(den * den, 0.01) * (cn + 0.08)), 400.0));
    }
    sum += E * (foam * WHITE * 0.55 * clamp((dot(N, l) + reach + 0.4) / 1.4, 0.0, 1.0));
    /* through the surface: the floor where the refracted ray meets it, in places twice as light as its mean colour, and the objects in the water */
    if (uBottom > 0.5 && o.y > o.w){
      float ty = max(-T.y, 0.1), len = (o.y - o.w) / ty, z = max(-o.w, 1e-3), way = len;
      if (uFloorSpan.z > 0.5){   /* on the slopes of a map the ray may meet the ground anywhere between its levels: the place nearest to the lamp counts, seen from the highest one */
        vec2 to = max(o.y - uFloorSpan.yx, 0.0) / ty;
        len = clamp(dot(uLampP[i].xyz - o.xyz, T), to.x, to.y); z = max(ty * len - o.y, 1e-3); way = to.x;
      }
      sum += min(2.0 / WHITE * uFloorC, 1.0) * whiteBy(i, o.xyz + T * len, z, turn * len, false) * exp(-ct * way) / 1.7689;
    }
    if (look.z <= look.w) sum += thingBy(i, o.xyz, T, look.zw, turn, false) * exp(-ct * look.z) / 1.7689;
    /* and in it: when the lamp and the object are both in the air, three.js counts the light right, and both programs show the same */
    if (wet && look.x <= look.y) sum += F * thingBy(i, o.xyz, R, look.xy, 2.0 * reach, true);
  }
  return sum;
}
void main(){
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec4 o = texelFetch(uNodeP, at, 0), q = texelFetch(uNodeS, at, 0), look = uObjOn > 0.5 ? texelFetch(uNodeO, at, 0) : vec4(1.0, 0.0, 1.0, 0.0);
  vec3 I = normalize(o.xyz - uCam);
  vec2 g = vec2(at) / uGrid, one = 1.0 / vec2(textureSize(uWmU, 0) - 1), m = vec2(0.0), d = vec2(0.0);
  WaterHere w = waterAtFan(g);
  /* Foam at the node and around it. The map holds the mean of a patch, and the foam may lie in a small part of it; foam thinner than 0.04 is not drawn at all (foamLook, scene/water.frag) */
  float hid = w.hidden;
  for (int k = 0; k < 4; k++) hid = max(hid, waterAtFan(g + one * vec2(k < 2 ? -1.0 : 1.0, (k & 1) == 0 ? -1.0 : 1.0)).hidden);
  float foam = smoothstep(0.01, 0.05, hid);
  /* by the wave at the node itself and by the larger one it stands on, as in scene/mirror.frag */
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++){
    vec2 n = texelFetch(uNodeS, clamp(at + ivec2(i, j), ivec2(0), ivec2(uGrid)), 0).xy;
    m += n / 25.0; d += n * n / 25.0;
  }
  vec3 most = max(lampsAdd(o, I, q.xy, q.z, look, w, foam), lampsAdd(o, I, m, sqrt(q.z * q.z + 0.5 * max(d.x + d.y - dot(m, m), 0.0)), look, w, foam));
  vec3 more = toneCurve(w.body + most) - toneCurve(w.body);
  frag = vec4(max(more.r, max(more.g, more.b)) >= SEEN ? 1.0 : 0.0);
}
