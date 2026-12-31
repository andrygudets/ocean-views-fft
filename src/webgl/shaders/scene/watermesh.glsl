/* The place of a pixel in the mesh of the water, for what is drawn after the light pass of the mesh (scene/waterplace.frag): the water over the screen (scene/water.frag), its foam (scene/waterfoam.frag) and the bubbles under it (scene/waterbubbles.frag) */
/* The night glow of the plankton is compiled only into a program of its own (webgl/scene/programs.js): behind a uniform its code of 4 KB would stand in the water by day too */
const bool WATER_GLOW = true;
vec4 vLook;                   /* metres of the reflected (xy) and of the refracted ray (zw) between which an object may be met, by the waves at the vertices (scene/nodemarks.frag); from > to — nowhere */
vec3 vHaze;                   /* colour of the haze: the sky at the horizon in the direction of the view (water.vert) */
float vSee;                    /* counted at the vertices (water.vert) */
vec3 vWorld;
vec2 vRest;
vec2 vLip;   /* lip horizontal shift, m (water.vert) */
float vFloorY;   /* floor height under the vertex (water.vert): initial estimate of the path to the floor */
uniform highp usampler2D uPlace;
uniform highp sampler2D uNodes;   /* cell and triangle of the mesh at the pixel; the nodes: panels of uNodesW — place, rest point, look for objects, haze and floor, plankton (scene/waternodes.frag) */
uniform mat4 uVP; uniform float uNodesW; uniform vec2 uPxS;
vec4 nodeP(ivec2 a, int k){ return texelFetch(uNodes, ivec2(a.x + k * int(uNodesW), a.y), 0); }
bool gEx, gEy; vec2 gX, gY;
vec3 g1, g2, gN; float g11, g12, g22;
/* Shares of the sides of the triangle in a step s along its plane */
vec2 gShare(vec3 s){ float h1 = dot(s, g1), h2 = dot(s, g2); return vec2(g22 * h1 - g12 * h2, g11 * h2 - g12 * h1) / max(g11 * g22 - g12 * g12, 1e-12); }
/* The way to the next pixel in the same triangle, as the card itself continues it over its edge: d — to the point, dd — how the ray of the neighbour differs */
vec2 gStep(vec3 d, vec3 dd){ float a = dot(gN, d), b = dot(gN, d + dd); return gShare((d + dd) * (abs(b) > 0.1 * abs(a) && a * b > 0.0 ? a / b : 10.0) - d); }
/* 1 — the cells where the light of lamps may be seen are marked in this frame (scene/lampmark.frag): the program with lamps draws only them; + 2 — those that may show an object are (scene/nodemarks.frag): the program with the search for
   objects draws them, the one without it all the others. 0 — one program draws all */
uniform float uMarks;
/* What waits through the waves and the ripples, where every register counts, waits as four numbers. The cell: column, row and triangle, 12, 12 and 2 bits; the shares of the second and of the third corner, two of 16 bits; the depth of the
   point, m, from which and from the ray of the pixel eyeHere finds it anew */
uint gCell, gShares;
float gDepth;
vec2 gPx;      /* the pixel, its middle */
/* The same number, but the compiler cannot know it (Hs is never below 0): what it recognises it counts once and keeps from the start of the shader to the end */
uint again(uint v){ return v + (uHs < -5.0 ? 1u : 0u); }
/* The corners of the triangle, all four go around the same way */
void cornersOf(uint q, out ivec2 A, out ivec2 B, out ivec2 C){
  ivec2 c0 = ivec2(q & 0xFFFu, q >> 12 & 0xFFFu), ex = ivec2(1, 0), ey = ivec2(0, 1);
  int tri = int(q >> 24);   /* scene/waterplace.frag */
  A = c0; B = c0 + ex; C = c0 + ey;
  if (tri == 1){ A = c0 + 1; B = c0 + ey; C = c0 + ex; }
  else if (tri == 2){ A = c0 + ex; B = c0 + 1; C = c0; }
  else if (tri == 3){ A = c0 + ey; B = c0; C = c0 + 1; }
}
bool gMine = true;   /* the pixel belongs to this program */
bool mineAt(uvec2 g){   /* scene/waterplace.frag */
  bool lamp = mod(uMarks, 2.0) > 0.5 && (g.r & 0x4000u) != 0u;
  return g.r >= 0x8000u && lamp == (WATER_LAMPS > 0) && (lamp || uMarks < 1.5 || (g.g >= 0x8000u) == WATER_OBJECTS);
}
/* The ray of the pixel, as long as reaches the depth 1 */
vec3 rayAt(vec2 px){ vec2 sc = px * uPxS - 1.0; return uCamF + uCamR * sc.x + uCamU * sc.y; }
void eyeHere(){
  vec3 ray = rayAt(vec2(ivec2(gPx) + int(again(0u))) + 0.5);
  dist = length(ray); V = -ray / dist; dist *= gDepth;
  vWorld = uCam - V * dist;
}
/* What else the vertices give, for what comes after the waves and the ripples */
void nodesHere(){
  ivec2 A, B, C;
  cornersOf(again(gCell), A, B, C);
  vec2 f = unpackUnorm2x16(gShares);
  vec3 k = vec3(1.0 - f.x - f.y, f);
  vec4 H4 = k.x * nodeP(A, 3) + k.y * nodeP(B, 3) + k.z * nodeP(C, 3);
  vHaze = H4.xyz; vSee = H4.w;
  vLook = vec4(1.0, 0.0, 1.0, 0.0);
  if (uObjOn > 0.5) vLook = k.x * nodeP(A, 2) + k.y * nodeP(B, 2) + k.z * nodeP(C, 2);
  if (uPlkQ.z > 0.5) gPlk = exp(dot(k, vec3(nodeP(A, 4).x, nodeP(B, 4).x, nodeP(C, 4).x)));   /* its clouds, seen through the surface */
}
/* What the vertices give the pixel in the other variant. false — there is no water here, or another program draws it */
/* px — the pixel, its middle: that of this point, or for the bubbles (scene/waterbubbles.frag) one of 4 × 4 */
bool fromMesh(vec2 px){
  ivec2 at = ivec2(px);
  gPx = px;
  uvec2 g4 = texelFetch(uPlace, at, 0).rg;
  if (uMarks > 0.5){
    /* A pixel of the other program is counted on up to the last derivative if it stands in one quad of 2 × 2 with a pixel of this one: else the edge of the marks would show. Each pixel looks at itself and across the
       quad, so the two of a row know all four. No more fetches and no waiting for one after another: all the pixels of the screen come here twice */
    uvec2 h4 = texelFetch(uPlace, at ^ 1, 0).rg;
    gMine = mineAt(g4);
    float quad = float(gMine) + float(mineAt(h4));
    if (quad + abs(dFdx(quad)) < 0.5) return false;
  }
  if (g4.r < 0x8000u) return false;
  gFoamy = (g4.g & 0x4000u) != 0u;
  gCell = (g4.r & 0xFFFu) | (g4.g & 0xFFFu) << 12 | (g4.r >> 12 & 3u) << 24;
  ivec2 A, B, C;
  cornersOf(gCell, A, B, C);
  vec4 pA = nodeP(A, 0), pB = nodeP(B, 0), pC = nodeP(C, 0), rA = nodeP(A, 1), rB = nodeP(B, 1), rC = nodeP(C, 1);
  g1 = pB.xyz - pA.xyz; g2 = pC.xyz - pA.xyz; gN = cross(g1, g2); g11 = dot(g1, g1); g12 = dot(g1, g2); g22 = dot(g2, g2);
  /* the ray of the pixel meets the plane of its triangle */
  vec3 o = pA.xyz - uCam, ray = rayAt(px);
  float down = dot(gN, ray);
  vec2 f = gShare(ray * (dot(gN, o) / (abs(down) > 1e-12 ? down : 1e-12)) - o);
  f = clamp(f, 0.0, 1.0); f /= max(f.x + f.y, 1.0);
  vec3 k = vec3(1.0 - f.x - f.y, f);
  gShares = packUnorm2x16(f);
  vec4 P4 = k.x * pA + k.y * pB + k.z * pC, R4 = k.x * rA + k.y * rB + k.z * rC;
  vFloorY = P4.w; vRest = R4.xy; vLip = R4.zw;
  vec3 d = P4.xyz - uCam;
  float z = dot(d, uCamF);
  gDepth = z;
  vec2 stX = gStep(d, uCamR * z * uPxS.x), stY = gStep(d, uCamU * z * uPxS.y), r1 = rB.xy - rA.xy, r2 = rC.xy - rA.xy;
  gX = stX.x * r1 + stX.y * r2; gY = stY.x * r1 + stY.y * r2;
  /* over the edge of a crest the neighbour is another wave: its step does not agree */
  gEx = distance(dFdx(R4.xy), gX) > 0.6 * length(gX); gEy = distance(dFdy(R4.xy), gY) > 0.6 * length(gY);
  return true;
}
/* A number of 0…1 in n bits, for the foam and the bubbles. Rounded by a noise of the pixel, or the haze and the bubbles end in contours, as on a map. 0 and 1 stay as they are */
float dust = 0.0;
uint bits(float v, int n){ return uint(clamp(v, 0.0, 1.0) * float((1 << n) - 1) + dust); }
/* Bicubic sampling of the channels R and G (B-spline over 4 taps): without cells when magnified. size — side of
   the texture level lod */
vec2 bicubicRG(sampler2D tex, vec2 uv, float size, float lod){
  uv = uv * size - 0.5;
  vec2 f = fract(uv);
  uv -= f;
  vec4 xc = cubicW(f.x), yc = cubicW(f.y);
  vec4 c = uv.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 o = (c + vec4(xc.yw, yc.yw) / s) / size;
  vec2 s0 = textureLod(tex, o.xz, lod).rg, s1 = textureLod(tex, o.yz, lod).rg;
  vec2 s2 = textureLod(tex, o.xw, lod).rg, s3 = textureLod(tex, o.yw, lod).rg;
  return mix(mix(s3, s2, s.x), mix(s1, s0, s.x), s.z);   /* s.x + s.y = 1, s.z + s.w = 1: B-spline pair weights */
}
