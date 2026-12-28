/* The water seen from the air: over the screen, the place in the mesh is read from a picture of it (scene/waterplace.frag). The surface itself — scene/watersurface.glsl; from under the water — scene/waterbelow.frag */
uniform float uCamAbove;   /* camera height above the water under it, m (probe, ≥ 0): the near end of the haze layer */
/* The patches and the glow of the plankton are compiled only into a program of their own (js/scene/programs.js): switched off by a uniform, they still cost 1.0–1.5 ms per frame at 2880×1620 */
const bool WATER_PLANKTON = true;
uniform float uAgeK, uLaceK, uHoleOn;   /* the «Foam breakup» slider: multipliers of the age and lace thresholds, switch for gaps */
uniform float uPixAng;   /* angle of one pixel at the frame centre, rad: 2·tan(fov/2) / H */
vec4 vLook;                   /* metres of the reflected (xy) and of the refracted ray (zw) between which an object may be met, by the waves at the vertices (scene/mirror.frag); from > to — nowhere */
vec3 vHaze;                   /* colour of the haze: the sky at the horizon in the direction of the view (water.vert) */
float vSee;                    /* counted at the vertices (water.vert) */
vec3 vWorld;
vec2 vRest;
vec2 vLip;   /* lip horizontal shift, m (water.vert) */
float vFloorY;   /* floor height under the vertex (water.vert): initial estimate of the path to the floor */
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
/* Cubic B-spline of level 0, all 4 channels, in 4 bilinear fetches (like bspline in water.vert,
   here — hardware textureLod weights). textureLod only: can also be called inside branches. */
vec4 bspline4(sampler2D tex, vec2 uv){
  vec4 o; vec2 w;
  bsplineTaps(uv, o, w);
  return bsplineAt(tex, o, w);
}

/* Whether the crest breaks at point p: the smoothed Jacobian is below the foam birth threshold uJT (the same as
   in foam.frag), with a smooth ramp. Not the foam birth field: that one has a sharp crest mask and ~1 m cells,
   and the white water edge would jump along it while the crest runs through the cells. */
/* Smoothed Jacobian: large waves in full, the middle cascade — only details larger than ~14 m (mip level LODJ,
   already in jacTex). Foam, breaking and spray follow it: wave crests foam, not every ripple.
   Where a jacTex cell (~3.9 m) is larger than a pixel — a cubic B-spline of the components, as for slopes: with bilinear
   sampling the kinks sit on the cell grid, and the white water edge would step along them while the crest runs.
   The level of the normal fetch is the same as of the implicit fetch of the coarse cascade (same tile): from the derivatives gx, gy
   of the tile coordinates, computed in main outside branches (textureGrad), so the function can be called in a branch.
   fp — metres per pixel. */
float jacLow(vec2 p, float fp, vec2 gx, vec2 gy){
  float tJ = TILE1_M / TEX_N;
  float wJ = 1.0 - smoothstep(0.5 * tJ, tJ, fp);
  vec3 j = (wJ < 1.0) ? textureGrad(uJac, p / TILE1_M, gx, gy).xyz : vec3(0.0);
  if (wJ > 0.0) j = mix(j, bspline4(uJac, p / TILE1_M).xyz, wJ);
  return (1.0 - j.x) * (1.0 - j.y) - j.z * j.z;
}
float breakAt(vec2 p, float fp, vec2 gx, vec2 gy){
  return 1.0 - smoothstep(uJT - 0.15, uJT + 0.02, jacLow(p, fp, gx, gy));
}

/* Accumulated foam density: bicubic up close (texture cells do not show), normal mip sampling far away.
   texel — cell size in metres, fp — metres per pixel. Call only outside branches. */
float foamDens(sampler2D tex, vec2 uv, vec2 gx, vec2 gy, float texel, float fp){
  float wN = 1.0 - smoothstep(0.5 * texel, texel, fp);
  float mipped = (wN < 1.0) ? textureGrad(tex, uv, gx, gy).r : 0.0;   /* at wN = 1 the bicubic fully replaces it */
  return (wN > 0.0) ? mix(mipped, bicubicRG(tex, uv, uFoamN, 0.0).r, wN) : mipped;
}

/* Foam texture coordinates: along the wave direction wd stretched by 1.15 (stronger stretch gave "combs")
   and warped by swirls.
   The pattern is static: it moves only with the foam (p — coordinates already shifted by the drift, see pT in main),
   and changes only because the thresholds depend on density and age. Shared by fibres (foamLook),
   clumps (foamClumpsD) and bubbles: they lie the same way. 4 noise fetches. fp — metres per pixel. */
vec2 foamWarp(vec2 p, vec2 wd, float fp){
  vec2 q = vec2(dot(p, wd) / 1.15, dot(p, vec2(-wd.y, wd.x)));
  float l = noiseLod(fp), l1 = l + log2(0.23), l2 = l + log2(0.9);
  return q + 0.9  * vec2(fnoiseL(q * 0.23, l1), fnoiseL(q * 0.23 + vec2(31.7, 11.3), l1))
           + 0.25 * vec2(fnoiseL(q * 0.9 + vec2(5.1, 0.0), l2), fnoiseL(q * 0.9 + vec2(17.9, 7.7), l2));
}

/* Copies of the foam pattern against its stretch. The pattern is laid out in rest coordinates and moves with the water, but
   on a crest the surface is compressed along the wave and the pattern flattens into streaks. A copy of the pattern shrunk
   2^L times along a fixed axis e, q = p + (2^−L − 1)·e·(e·p), restores its proportions there: finer detail appears in
   place. The axes (−35°, 0, +35° from the wind) and the levels L = 0, 1, 2, 3 are the same over the whole sea, so a copy never
   moves over the water; the surface only sets the weights of the copies.
   G — metric of the drawn surface in rest coordinates (xx, zz, xz), p — pattern point; q, w — up to four copies and their
   weights (the sum is 1), copy 0 is the pattern itself wherever a level is 0. */
const float FOAM_AXIS = 0.6109;   /* angle between the axes, rad (35°) */
void foamCopies(vec3 G, vec2 p, out vec2 q[4], out float w[4]){
  for (int k = 0; k < 4; k++){ q[k] = p; w[k] = 0.0; }
  float m = 0.5 * (G.x + G.y), h = 0.5 * (G.x - G.y), r = sqrt(h * h + G.z * G.z);
  float R = 0.5 * log2((m + r) / max(m - r, 1e-4));   /* octaves between the largest and the smallest stretch */
  /* axis of the strongest compression, relative to the wind, in (−π/2, π/2]; at r = 0 there is no axis and R = 0 */
  float ph = (r > 1e-6 ? 0.5 * atan(-G.z, -h) : 0.0) - uWindAng;
  ph -= 3.14159265 * floor(ph / 3.14159265 + 0.5);
  float x = clamp(ph / FOAM_AXIS, -1.0, 1.0), i0 = min(floor(x), 0.0);
  float wa = smoothstep(0.3, 0.7, x - i0);
  for (int j = 0; j < 2; j++){
    float wj = (j == 0) ? 1.0 - wa : wa;
    if (wj <= 0.0) continue;
    float al = (i0 + float(j)) * FOAM_AXIS;
    float L = min(R * max(cos(2.0 * (ph - al)), 0.0), 3.0), l0 = min(floor(L), 2.0), wl = smoothstep(0.3, 0.7, L - l0);
    vec2 e = vec2(cos(uWindAng + al), sin(uWindAng + al)), ed = e * dot(e, p);
    q[2 * j] = p + (exp2(-l0) - 1.0) * ed;            w[2 * j] = wj * (1.0 - wl);
    q[2 * j + 1] = p + (exp2(-l0 - 1.0) - 1.0) * ed;  w[2 * j + 1] = wj * wl;
    if (j == 1 && l0 < 0.5 && q[0] == p){ w[0] += w[2]; w[2] = 0.0; }   /* level 0 is the same copy on both axes */
  }
}

/* Foam appearance by density dens (0..1). The formula was checked on images in numpy before porting here.
   x: opacity, y: brightness, z: fibre texture.
   - large unevenness (19 m and 7 m): sparse foam lies in patches, not an even layer;
   - fibres stretched along the wave direction wd and warped by slow swirls;
   - smooth transparency: dense foam is solid, sparse foam is a translucent veil of fibres;
   - fine octaves (4 cm .. 9 mm) give only soft brightness grain.
   fp — metres per pixel: an octave turns on when its detail is larger than ~3 pixels.
   p — texture coordinates (shifted by the drift), w — the same after foamWarp (computed once in main). */
vec3 foamLook(vec2 p, vec2 w, float dens, float fp){
  float wM = 1.0 - smoothstep(1.0, 3.0, fp), lf = noiseLod(fp), ls = lf + log2(0.45);
  float M = clamp(0.5 + wM * 1.6 * (0.6 * fnoiseL(p / 19.0 + vec2(3.3, -1.7), lf - log2(19.0))
            + 0.4 * fnoiseL(vec2(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y) / 7.0 + vec2(9.1, 4.2), lf - log2(7.0))), 0.0, 1.0);
  float d = clamp(dens * mix(0.25 + 1.5 * M, 1.0, dens * dens), 0.0, 1.0);

  float s = 0.45, a = 1.0, tot = 0.0, fine = 0.0, fa = 1.0;
  vec2 x = w * s;
  for (int i = 0; i < 8; i++){
    float wgt = 1.0 - smoothstep(0.12, 0.35, s * fp);
    if (wgt <= 0.0) break;                               /* finer octaves are even less visible */
    float n = fnoiseL(x + vec2(float(i) * 17.3, -float(i) * 9.1), ls);
    if (i < 5) tot += wgt * a * n;
    else { fine += wgt * fa * n; fa *= 0.6; }
    x = mat2(0.8, 0.6, -0.6, 0.8) * x * 2.2;             /* rotation of each octave: the lattice does not show */
    s *= 2.2;
    ls += log2(2.2);
    a *= 0.6;
  }
  float T = clamp(0.5 + 1.1 * tot, 0.0, 1.0);
  /* texture only tears existing foam: its contribution fades with density, at d = 0 there is no foam */
  float al = smoothstep(0.18, 0.80, d + (T - 0.5) * (0.15 + 0.85 * (1.0 - d)) * min(d / 0.3, 1.0));
  return vec3(al, (0.80 + 0.20 * al) * (0.86 + 0.28 * T) * (1.0 + 0.35 * fine), T);   /* fibres are visible inside dense foam too */
}

/* Foam clumps: height 0..1, soft bumps without sharp creases (sharp ones gave "wigglers").
   p — already in foamWarp coordinates (stretched along the wave direction, like fibres). 5 levels from ~17 cm to ~7 mm,
   each rotated; fine and weak: large round clumps with a bright and a dark side looked like bubbles.
   Height and its gradient over p — in one pass (fnoiseDL, common/noise.glsl, one fetch per level; the octaves are rotated and scaled against each other, so the sum does not repeat): the gradient gives a
   bright side toward the sun without a second evaluation of the clumps. Result: vec3(height, dh/dp).
   fp — metres per pixel (fine detail fades in the distance). w — texture weight: 0 when even the largest lumps are finer than a pixel. */
vec3 foamClumpsD(vec2 p, float fp, out float w){
  float h = 0.0, nrm = 0.0, s = 6.0, a = 0.5, ls = noiseLod(fp) + log2(6.0);
  vec2 g = vec2(0.0);
  mat2 M = mat2(6.0, 0.0, 0.0, 6.0);                          /* x = M * p at the current level */
  mat2 R2 = mat2(0.8, 0.6, -0.6, 0.8) * 2.2;
  w = 0.0;
  for (int i = 0; i < 5; i++){
    float wgt = 1.0 - smoothstep(0.12, 0.35, s * fp);
    if (i == 0) w = wgt;
    if (wgt <= 0.0) break;
    vec3 n = fnoiseDL(M * p + vec2(float(i) * 7.1, float(i) * 3.3), ls);
    h += wgt * a * n.x;
    g += wgt * a * (n.yz * M);                                 /* M^T * grad: by the chain rule */
    nrm += a;
    M = R2 * M;
    s *= 2.2;
    ls += log2(2.2);
    a *= 0.55;
  }
  float k = 0.9 / max(nrm, 1e-4);
  return vec3(clamp(0.5 + k * h, 0.0, 1.0), k * g);
}

/* Bubbles in decaying foam: bubbles burst and leave round gaps of various sizes with a thin
   light wall around. Soft round holes by distance to a random cell point (F1),
   not by cell borders: no cell "mesh". In a cell — a random point, a random radius
   (0.35–1 of the half cell), its own depth 0.6–1 and a bubble in about 35 % of cells; 3x3 neighbours — a bubble
   may extend past the cell. The hole is deepest in the centre and vanishes toward the edge, without flat grey fill
   and without a hard threshold; the edge is not narrower than ~1.5 pixels. The layer fades when the cell is finer than ~3 pixels.
   p — coordinates in metres; cell — cell side, m. Result: x — hole 0..1, y — light wall 0..1. */
vec2 bubbleLayer(vec2 p, float cell, float fp){
  float fpc = fp / cell;                                     /* pixel in fractions of a cell */
  float fade = 1.0 - smoothstep(0.12, 0.35, fpc);
  if (fade <= 0.0) return vec2(0.0);
  vec2 x = p / cell;
  vec2 i = floor(x), f = x - i;
  float hole = 0.0, rim = 0.0;
  for (int yy = -1; yy <= 1; yy++){
    for (int xx = -1; xx <= 1; xx++){
      vec2 g = vec2(float(xx), float(yy));
      vec2 rk = hash22(i + g + vec2(57.0, 113.0));          /* radius and "is there a bubble" */
      if (rk.y > 0.35) continue;
      float r = 0.5 * mix(0.35, 1.0, rk.x);                  /* in fractions of a cell */
      float depth = mix(0.6, 1.0, hash22(i + g + vec2(31.0, 7.0)).x);   /* own depth: not all of one grey */
      float d = length(g + hash22(i + g) - f);               /* distance to the random cell point */
      /* profile: deeper in the centre, vanishing toward the edge; edge width max(0.4r, 1.5 pixels) */
      float R = 0.6 * r + max(0.4 * r, 1.5 * fpc);
      hole = max(hole, depth * (1.0 - smoothstep(0.0, R, d)));   /* exponent 1: the dark middle is wider */
      /* light wall: a thin soft ring at d ≈ r — along the inner edge of the hole and slightly outside */
      float rw = max(0.15 * r, fpc);
      rim = max(rim, 1.0 - smoothstep(0.0, rw, abs(d - r)));
    }
  }
  return vec2(hole, rim) * fade;
}
/* Two layers with a non-multiple step (cells 3.5 and 8 cm: bubbles ~1.2–3.5 and ~2.8–8 cm), the largest is taken. p — in metres. */
vec2 bubbles(vec2 p, float fp){
  return max(bubbleLayer(p, 0.035, fp), bubbleLayer(p + vec2(3.7, 1.9), 0.08, fp));
}

/* Raft (bubble mat) of fine bubbles in fresh foam (near tier): bubbles 1–10 mm as fine shading — domes lighter,
   gaps between them darker. Distance to a random cell point in fractions of the bubble radius (F1),
   the nearest is taken; soft edge, no cell borders; the pattern is static. The layer fades when the cell is finer than
   ~3 pixels. Sun glint — on the domes only, by the dome normal, weak; fades for bubbles finer than
   ~2–3 pixels. No iridescent film. Hl — sun–view half vector in p axes (along the wind, up, across).
   Result: x — brightness correction (about ±0.1), y — glint 0..1. */
vec2 raftLayer(vec2 p, float cell, float fp, vec3 Hl){
  float fpc = fp / cell;
  float fade = 1.0 - smoothstep(0.12, 0.35, fpc);
  if (fade <= 0.0) return vec2(0.0);
  vec2 x = p / cell;
  vec2 i = floor(x), f = x - i;
  float best = 8.0, br = 0.5;
  vec2 bv = vec2(0.0);
  for (int yy = -1; yy <= 1; yy++){
    for (int xx = -1; xx <= 1; xx++){
      vec2 g = vec2(float(xx), float(yy));
      float r = 0.5 * mix(0.4, 1.0, hash22(i + g + vec2(41.0, 17.0)).x);   /* radius in fractions of a cell */
      vec2 v = g + hash22(i + g) - f;
      float dd = length(v) / r;
      if (dd < best){ best = dd; bv = v / r; br = r; }
    }
  }
  float cap = 1.0 - smoothstep(0.7, 1.0, best);               /* bubble dome */
  float glint = 0.0;
  float wG = smoothstep(2.0, 3.0, 2.0 * br / fpc);             /* diameter in pixels */
  if (best < 1.0 && wG > 0.0){
    vec3 n = normalize(vec3(bv.x, sqrt(max(1.0 - dot(bv, bv), 0.0)), bv.y));
    glint = wG * pow(max(dot(n, Hl), 0.0), 60.0);
  }
  return vec2(0.2 * (cap - 0.5), glint) * fade;
}
/* Two raft layers: cells 4 and 9 mm (bubbles ~1.6–4 and ~3.6–9 mm). */
vec2 raft(vec2 p, float fp, vec3 Hl){
  vec2 a = raftLayer(p, 0.004, fp, Hl), b = raftLayer(p + vec2(1.3, 2.9), 0.009, fp, Hl);
  return vec2(a.x + b.x, max(a.y, b.y));
}
/* Sky in the reflected ray d; a ray below the horizon meets the water again: sky by Fresnel, the rest — water body Lsea */
vec3 reflSky(vec3 d, vec3 Lsea){
  /* without a branch: above the horizon F2 = 1 and the water body does not enter. With a branch, a wave where the
     fetch has rays both above and below the horizon (96 % of them) counted the sky twice. d — reflection of a unit vector off a unit normal. */
  float x2 = clamp(1.0 + d.y, 0.0, 1.0), x22 = x2 * x2;
  float F2 = d.y < 0.0 ? 0.02 + 0.98 * x22 * x22 * x2 : 1.0;
  return skyOf(d).rgb * F2 + Lsea * (1.0 - F2);   /* no disc: sun on water is the GGX glint */
}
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
/* 1 — the cells where the light of lamps may be seen are marked in this frame (scene/lampmark.frag): the program with lamps draws only them, the usual one all the others; 0 — the usual one draws all */
uniform float uMarks;
bool gMine = true;   /* the pixel belongs to this program */
bool mineAt(uint g){ return g >= 0x8000u && ((g & 0x4000u) != 0u) == (WATER_LAMPS > 0); }   /* scene/waterplace.frag */
/* What the vertices give the pixel in the other variant. false — there is no water here, or another program draws it */
bool fromMesh(){
  ivec2 at = ivec2(gl_FragCoord.xy);
  uvec2 g4 = texelFetch(uPlace, at, 0).rg;
  if (uMarks > 0.5){
    /* A pixel of the other program is counted on up to the last derivative if it stands in one quad of 2 × 2 with a pixel of this one: else the edge of the marks would show. Each pixel looks at itself and across the
       quad, so the two of a row know all four. No more fetches and no waiting for one after another: all the pixels of the screen come here twice */
    uint h4 = texelFetch(uPlace, at ^ 1, 0).r;
    gMine = mineAt(g4.r);
    float quad = float(gMine) + float(mineAt(h4));
    if (quad + abs(dFdx(quad)) < 0.5) return false;
  }
  if (g4.r < 0x8000u) return false;
  ivec2 c0 = ivec2(g4 & 0xFFFu);
  int tri = int(g4.r >> 12) & 3;   /* scene/waterplace.frag; the corners of all four go around the same way */
  ivec2 ex = ivec2(1, 0), ey = ivec2(0, 1), A = c0, B = c0 + ex, C = c0 + ey;
  if (tri == 1){ A = c0 + 1; B = c0 + ey; C = c0 + ex; }
  else if (tri == 2){ A = c0 + ex; B = c0 + 1; C = c0; }
  else if (tri == 3){ A = c0 + ey; B = c0; C = c0 + 1; }
  vec4 pA = nodeP(A, 0), pB = nodeP(B, 0), pC = nodeP(C, 0), rA = nodeP(A, 1), rB = nodeP(B, 1), rC = nodeP(C, 1);
  g1 = pB.xyz - pA.xyz; g2 = pC.xyz - pA.xyz; gN = cross(g1, g2); g11 = dot(g1, g1); g12 = dot(g1, g2); g22 = dot(g2, g2);
  /* the ray of the pixel meets the plane of its triangle */
  vec2 sc = gl_FragCoord.xy * uPxS - 1.0;
  vec3 o = pA.xyz - uCam, ray = uCamF + uCamR * sc.x + uCamU * sc.y;
  float down = dot(gN, ray);
  vec2 f = gShare(ray * (dot(gN, o) / (abs(down) > 1e-12 ? down : 1e-12)) - o);
  f = clamp(f, 0.0, 1.0); f /= max(f.x + f.y, 1.0);
  vec3 k = vec3(1.0 - f.x - f.y, f);
  vec4 P4 = k.x * pA + k.y * pB + k.z * pC, R4 = k.x * rA + k.y * rB + k.z * rC, H4 = k.x * nodeP(A, 3) + k.y * nodeP(B, 3) + k.z * nodeP(C, 3);
  vLook = k.x * nodeP(A, 2) + k.y * nodeP(B, 2) + k.z * nodeP(C, 2);
  if (WATER_PLANKTON && uPlkQ.z > 0.5) gPlk = exp(dot(k, vec3(nodeP(A, 4).x, nodeP(B, 4).x, nodeP(C, 4).x)));   /* its clouds, seen through the surface */
  vWorld = P4.xyz; vFloorY = P4.w; vRest = R4.xy; vLip = R4.zw; vHaze = H4.xyz; vSee = H4.w;
  vec4 clip = uVP * vec4(vWorld, 1.0);
  gl_FragDepth = 0.5 + 0.5 * clip.z / clip.w;
  vec3 d = vWorld - uCam;
  float z = dot(d, uCamF);
  vec2 stX = gStep(d, uCamR * z * uPxS.x), stY = gStep(d, uCamU * z * uPxS.y), r1 = rB.xy - rA.xy, r2 = rC.xy - rA.xy;
  gX = stX.x * r1 + stX.y * r2; gY = stY.x * r1 + stY.y * r2;
  /* over the edge of a crest the neighbour is another wave: its step does not agree */
  gEx = distance(dFdx(R4.xy), gX) > 0.6 * length(gX); gEy = distance(dFdy(R4.xy), gY) > 0.6 * length(gY);
  return true;
}
void main(){
  if (!fromMesh()) discard;
  FOUR = textureSize(uNoiseT, 0).x >> 7;
  S = uSun;
  restAt(vRest, vLip);
  dQx = gX; dQy = gY;
  wavesAt(vWorld);
  vec2 dNx = dFdx(N.xz), dNy = dFdy(N.xz);
  /* over the edge of a crest the normal of the neighbour belongs to another wave: its change goes as along the other axis, by the size of the pixel */
  float gR = dot(dQy, dQy) / max(dot(dQx, dQx), 1e-12);
  if (gEx) dNx = gEy ? vec2(0.0) : dNy * sqrt(min(1.0 / gR, 9.0));
  if (gEy) dNy = gEx ? vec2(0.0) : dNx * sqrt(min(gR, 9.0));
  if (!gMine) discard;   /* no derivatives below */
  roughAt(dNx, dNy);

  /* Foam from the accumulated texture: born on the crest, melts behind it.
     Fetch coordinates are slightly warped by noise so the contour does not repeat texture cells. */
  float tx1 = TILE1_M / uFoamN;
  /* Accumulated drift D carries the pattern with the foam (foam.frag advects it frame by frame): density is taken
     at rest point rest, and the pattern — at pT = qB − D (qB — below). The contour warp is also by pT; the density
     fetch itself — at rest + wp1. Wind speed and angle enter D through the integral, not through the current U·t.
     Ripples rock the foam: both the pattern and the density fetch are taken at the point from which the orbital
     shift ripOff brought the foam (centimetres, around zero — not drift), and the density is divided by the compression ripJ. */
  /* Foam density and pattern are both at the exact rest point; the stretch of the surface there by the waves and
     the breaking shift is met by the copies of the pattern (foamCopies, below). A pattern point pulled toward the
     unshifted position by a per-vertex weight jumped by metres where that weight changed, and stretched the pattern
     behind the crest. */
  vec2 pT = qB - ripOff - uPatPos;
  /* Texture at zero (uTex = 0) is switched off completely: neither shape noise nor contour warp. */
  float rampU = smoothstep(0.0, 0.1, uTex);
  vec2 wp1 = vec2(0.0);
  /* the «Foam» slider boosts the displayed density; foam itself is computed without it (foam.frag). At zero there is no foam
     at all: neither density, nor white water, nor look — branches by the uniform uFoamK (derivatives are defined in them). */
  float fPers = 0.0;
  vec2 gJx = dQx / TILE1_M, gJy = dQy / TILE1_M;   /* steps of the tile coordinate, for the foam and for the Jacobian */
  /* Is there any foam or bubbles about: a coarse level of the same field, 8 m cells or more where the pixel is larger. On most of the sea there is none, and the rest is not read at all */
  bool foamy = false, bubbly = false;
  if (uFoamK > 0.0){
    float lC = log2(max(fpx / tx1, 1.0)) + 1.0;
    vec2 near8 = textureLod(uFoamTex, rest / TILE1_M, 3.0).rg;
    foamy = (lC > 3.0 ? max(near8.r, textureLod(uFoamTex, rest / TILE1_M, lC).r) : near8.r) > 1e-4;
    bubbly = uBub.x > 0.0 && near8.g > 0.004;
  }
  if (foamy){
    if (rampU > 0.0)
      wp1 = 0.35 * tx1 * rampU * vec2(fnoise(pT / (1.3 * tx1), fpx / (1.3 * tx1)), fnoise(pT / (1.3 * tx1) + 7.7, fpx / (1.3 * tx1)));
    fPers = uFoamAmt * foamDens(uFoamTex, (rest - ripOff + wp1) / TILE1_M, gJx, gJy, tx1, fpx) / ripJ;
  }

  /* White water — only a narrow breaking zone on the front slope at the very crest (moves with the crest):
     the crest breaks slightly behind the point (against the wave direction), no farther than ~1.8 m. The trail behind the crest
     is given by accumulated foam, not by this strip. */
  vec2 wd = uWindD;
  float stp = 0.6;   /* fetch step, m */
  /* Slope of the large wave (front, below) — before the breaking fetches: white water only on the front slope and with
     a non-zero slider; in the other pixels three fetches (5 Jacobian fetches each) are not needed. Derivatives
     of the tile coordinates — here, outside branches: at the three points they are the same as at rest (constant shift). */
  float front = uBreak > 0.0 ? frontAt() : 0.0;
  float ww = 0.0;
  /* White water is at most uBreak·front; below 0.0401 it is invisible: the foam look (foamLook) at such density is 0
     exactly, and the age does not change with it (2·0.0401 < 0.7·uAgeK). Fetches — only above the threshold; distant points —
     only if they can raise the maximum. */
  if (uFoamK > 0.0 && uBreak * front > 0.0401){
    ww = 0.9 * breakAt(rest - wd * stp, fpx, gJx, gJy);
    if (ww < 0.65) ww = max(ww, 0.65 * breakAt(rest - wd * 2.0 * stp, fpx, gJx, gJy));
    if (ww < 0.4) ww = max(ww, 0.4 * breakAt(rest - wd * 3.0 * stp, fpx, gJx, gJy));
  }

  vec3 bioL = vec3(0.0);   /* glow of the plankton */
  if (WATER_PLANKTON && uBio > 0.0){ vec3 tB = refract(-V, N, 0.75); bioL = bioGlow(tB.xz / max(-tB.y, 0.4), front, tx1); }

  float nv = dot(N, V);
  /* On the top of a crest the triangles stand out over the real wave, and its normal there turns away from the camera. It is bent back smoothly, over a range that follows the angle of the view: with a hard
     limit at the horizontal a bright line of the sky at the horizon ran along the crests, torn by the triangles */
  float nvB = clamp(nv, 0.0, 2.0 * nvL);
  if (nv < 2.0 * nvL) N = normalize(N + V * (nvL + nvB * nvB / (4.0 * nvL) - nv));


  /* Water body and floor. Water model — common/lighting.glsl: absorption and scattering of the Jerlov type of the selected sea,
     from them image attenuation cT, water body reflectance R_rs and diffuse attenuation. Particle amount varies
     by sea with slow "water mass" noise (patches ~180, ~48 and ~9 m), which moves with the current. */
  vec3 T = refract(-V, N, 0.75);
  float depthHere = 1000.0;
  float massT = waterMass(rest - uDriftPos, fpx);
  if (uBottom > 0.5 && uFloorMapH.w > 0.5) gSilt = siltPlace(max(uFloorDepth + uFloorDrop, 2.0 - vFloorY));   /* over a map of heights: the silt of the ground here, without the relief of the tile, 2 m high on the mean, and never as over a ground higher than the sea floor: so is that at the camera (floorHere, js/scene/floortex.js) */
  vec3 cT = waterCt(massT);
  /* Deep water body radiance — what is seen in water without floor and without crest see-through: r_rs of this water × irradiance
     of a horizontal plane (sun by S.y and sky). Not by the facet tilt N·S: light from the water body is scattered at depths
     of metres and tens of metres and entered through the whole surface around, while r_rs (QAA, Lee) is referenced to horizontal
     irradiance. The facet sets only the direction of the refracted ray T and the transmittance 1 − F. Irradiance by N·S
     coloured the water body like a matte object — the slope toward the sun lighter — and that ripple damped the ripple of the sky reflection: the water
     up close looked matte. The «Light in water» slider — a multiplier of the sun part. */
  vec3 Linf = waterLinf(T, massT);
#if WATER_LAMPS
  vec3 lampF, lampE = lampsIn(vWorld);   /* the glints of the lamps — below, with that of the sun */
  Linf += waterRad(T, lampE, massT) / (1.7689 * (1.0 - 1.7 * waterRrs(massT)));   /* as waterLinf */
#endif
  vec3 under = Linf;
  float lenF = 1e4;   /* path to the floor, m */
  /* Floor above the surface (the floor is at -35 m and below, so practically never): the point is treated as water without
     a visible floor. No discard: a discard in the shader may make the driver test depth after the shader. */
  float hFloor = (uBottom > 0.5) ? vWorld.y - vFloorY : 0.0;
  if (hFloor > 0.0 && vSee <= 0.0) depthHere = hFloor;   /* the floor is not seen here through the water and the reflection */
  else if (hFloor > 0.0){
    depthHere = hFloor;
    float ty = max(-T.y, 0.1);
    float len = depthHere / ty;
    float pat = clamp(vSee - 1.0, 0.0, 1.0), away = smoothstep(150.0, 400.0, dist), wFar = max(away, 1.0 - pat);   /* pat — how much of the pattern of the floor is seen; where only its even tone is left the pattern is not counted */
    /* The finest detail of the floor worth reading, m, by the first path estimate: a pixel on it; the blur by the scattering of the water; the blur by the ripples the pixel does not show
       (a facet turns the refracted ray by a quarter of its slope seen from above, by nearly all of it at a low angle; the shown ones break the picture and do not blur it); all the coarser the less of the pattern is left */
    float fpF = max(max(fpx * (1.0 + len / dist), FLOOR_BLUR_K * len), (1.0 - 0.75 * clamp(dot(N, V), 0.0, 1.0) / ty) * sqrt(0.5 * varU) * len) / sqrt(clamp(pat, 0.1, 1.0));
    /* two search steps (beyond 400 m — one): the floor point shift against the exact one is centimetres, while waves shift
       its image by decimetres; at relief edges up to 32 steps, p99 — 0 (numpy). Without the pattern the height comes from the nodes, but not over a map of heights: on its slopes the ray meets the ground
       far from the place under the pixel, and the even tone taken there would be up to 15 of 255 too light */
    int nSteps = (uFloorMapH.w > 0.5 ? away : wFar) >= 1.0 ? 0 : dist > 400.0 ? 1 : 2;
    if (uFloorMapH.w > 0.5){
      /* On the slopes of a map, up to 45°, those steps do not converge: here the secant goes through the last two points of the ray, and where it leaves the gap between the last point over the floor (a) and
         the last one under it (b), the middle of the gap is taken. Up to 5 steps, 2–3 on the mean: the way is within 2 % for 99.6 % of the rays on slopes, hills and pits of 45° (numpy).
         g — height of the point over the floor. The bound of the loop the compiler does not know (FOUR) */
      float a = 0.0, b = (vWorld.y + floorDeep() + 1.0) / ty, len0 = 0.0, g0 = depthHere;
      for (int i = 0; i <= FOUR && nSteps > 0; i++){
        vec3 q = vWorld + T * len;
        float g = vWorld.y - ty * len - mix(floorHc(q.xz, fpF), vFloorY, away);
        if (abs(g) < 0.003 * ty * len) break;
        if (g > 0.0) a = len; else b = len;
        float to = len + g * (len - len0) / (abs(g0 - g) > 1e-6 ? g0 - g : 1e-6);
        len0 = len; g0 = g;
        len = to >= a && to <= b ? to : 0.5 * (a + b);
      }
    } else for (int i = 0; i < nSteps; i++){
      vec3 q = vWorld + T * len;
      len = (vWorld.y - mix(floorHc(q.xz, fpF), vFloorY, wFar)) / ty;
    }
    vec3 p = vWorld + T * len;
    vec3 fc;
    if (wFar >= 1.0) fc = floorColorFar(p, S);
    else {
      FloorPt fP = floorAt(p.xz, fpF);
      fP.h = p.y = mix(fP.h, p.y, wFar);
      len = length(p - vWorld);
      fc = floorColor(fP, p.xz, S, uTime, fpF, FLOOR_BLUR_K * len, true);
#if WATER_LAMPS
      fc += gFlAlb * lampsMatte(p, gFlN, max(-p.y, 1e-3)) * 0.31831;
#endif
      if (wFar > 0.0) fc = mix(fc, floorColorFar(p, S), wFar);
    }
    /* the floor image is attenuated along the path, scattered light of the water body grows with the path — as in underFog (common/underwater.glsl).
       On the way out into air the radiance of the floor drops by n² = 1.7689, like that of the body (Linf already has it) */
    /* the light of the body fades with depth itself: on the way down it adds up with c + Kd */
    under = fc / 1.7689 * exp(-cT * len) + Linf * (1.0 - exp(-(cT + uKdT * -T.y) * len));
    under = mix(Linf, under, min(vSee, 1.0));   /* it melts away before it is dropped */
    lenF = min(lenF, len);
  }
  /* The refracted ray (k = 0) and the four reflected ones by one loop: the search for objects stands in the code once.
     Objects may be met also where a reflected ray goes down: on a steep wave it still meets what stands lower. */
  /* the sun disc is removed from the reflection: sun on water gives the GGX glint below, with roughness alpha2.
     A ray reflected below the horizon meets the water again (as Bruneton et al. say: otherwise at grazing
     view there is extra light): it reflects the sky once more by Fresnel, the rest — dark water body. Formerly such a ray took
     the sky at the very horizon — the brightest — and the water looking away from the sun turned dull. */
  /* Four fetches always: as σ → 0 they converge to one. Switching from one fetch to four by a σ threshold gave
     a contour (up to 13 levels) where ripples fade with pixel size — visible at «Ripples» 0 near the camera. */
  float sigV = sqrt(0.5 * varU), dz = 1.41421 * sigV;
  vec3 refl = vec3(0.0);
  for (int k = 0; k <= FOUR; k++){
    bool up = k > 0;
    vec3 R = T;
    if (up){ vec2 z = vec2(k == 1 ? dz : k == 2 ? -dz : 0.0, k == 3 ? dz : k == 4 ? -dz : 0.0); R = reflect(-V, normalize(N - vec3(z.x, 0.0, z.y))); }
    vec2 look = uObjOn > 0.5 ? (up ? vLook.xy : vec2(vLook.z, min(vLook.w, lenF))) : vec2(1.0, 0.0);
    float sO = 0.0;
    vec4 ob = vec4(0.0);
    if (look.x < look.y) ob = objMeet(vWorld, R, look, up, sO);
#if WATER_LAMPS
    if (up && ob.a > 0.0) ob.rgb *= lampsReal(vWorld + R * sO, min(-R.y * sO, -1e-3), uWhiteA, vec3(1.0));
#endif
    if (up) refl += mix(reflSky(R, uLsea), ob.rgb, ob.a);
    else if (ob.a > 0.0){
      vec3 cO = objLit(ob.rgb, vWorld + T * sO, -T.y * sO, FLOOR_BLUR_K * sO) / 1.7689;
      under = mix(under, cO * exp(-cT * sO) + Linf * (1.0 - exp(-(cT + uKdT * -T.y) * sO)), ob.a);
    }
  }
  refl *= 0.25;

  /* Pixel size on the drawn surface for the foam pattern: distance × pixel angle over the cosine of the view to the large
     wave. No screen derivatives: they are constant over a triangle and jump at its edges by up to an octave, and they
     change with the place in the frame — detail switched by triangles and by a mere turn of the camera. Where the pixel
     grows to 1 m the wave slope gives way to the mean plane: far away the waves between pixels are not resolved. */
  float fpS = 1.0;
  if (foamy || bubbly || ww > 0.0){
    float pxD = dist * uPixAng, g0 = max(abs(V.y), 0.02);
    vec2 sL = (n1.xy + textureLod(uNrm2, uv2, LODJ).xy) * (1.0 - smoothstep(0.15, 1.0, pxD / g0));
    fpS = pxD / max(abs(dot(normalize(vec3(-sL.x, 1.0, -sL.y)), V)), 0.5 * g0);
  }

  /* Bubbles under the crest and in the trail behind it (channel G of the foam texture, foam.frag): nothing is drawn, the
     water scatters more light there. They lie under the water, so each of the two layers (0.5 m under the surface — the fresh
     cloud, and uBub.y, 1.2–3 m — the old trail) is looked up where the refracted view ray T reaches its depth: waves and
     ripples bend the picture, and it shifts against the foam with the camera. For a layer parallel to the surface of the
     large wave (normal nL) the shift along the water is T·path + nL·depth, path = depth / (−T·nL). The light weakens on the
     way down (Kd) and back (c): the deeper, the bluer. The deeper layer is softer: the field from a coarser level and only
     large swirls (from 3.5 m; the upper one from 0.9 m); there is no threshold, so no hard edges and no solid fill.
     uBub (render.js) — from the wave height, the wind and the foam sliders; at «Foam» 0 there are no bubbles. */
  if (bubbly){
    vec2 sN = n1.xy + textureLod(uNrm2, uv2, LODJ).xy;
    vec3 nL = normalize(vec3(-sN.x, 1.0, -sN.y)), bubE = uEdUp / 1.7689;
    float cosL = max(-dot(T, nL), 0.4);
    for (int i = FOUR / 2 - 1; i >= 0; i--){   /* the lower layer first: the upper one lies over it */
      float dp = (i == 0) ? 0.5 : uBub.y, path = dp / cosL, lv = float(i);
      vec2 pB = rest + T.xz * path + nL.xz * dp;
      float tl = tx1 * exp2(lv), wF = smoothstep(0.5 * tl, tl, fpS), b = 0.0;
      if (wF < 1.0) b = (1.0 - wF) * bicubicRG(uFoamTex, pB / TILE1_M, uFoamN / exp2(lv), lv).g;
      if (wF > 0.0) b += wF * textureLod(uFoamTex, pB / TILE1_M, max(lv, log2(fpS / tx1))).g;
      if (i == 0) b *= smoothstep(0.1, 0.45, b);   /* bubbles near the surface — only while the cloud is fresh */
      if (b < 0.004) continue;
      vec2 xB = pB - uPatPos;
      xB = vec2(dot(xB, wd) / uBub.z, dot(xB, vec2(-wd.y, wd.x)));
      float sB = (i == 0) ? 0.2 : 0.12, aB = 1.0, nB = 0.0;
      xB = xB * sB + 31.7 * lv;
      for (int k = 0; k < 3 - i; k++){
        nB += aB * (1.0 - smoothstep(0.12, 0.35, sB * fpS)) * fnoise(xB + vec2(float(k) * 13.1, -float(k) * 7.7), sB * fpS);
        xB = mat2(0.8, 0.6, -0.6, 0.8) * xB * 2.4; sB *= 2.4; aB *= 0.55;
      }
      float dB = b * smoothstep(-0.6, 0.9, nB * uBub.w);   /* soft swirls; without the noise — 0.35 of the field */
      vec3 lB = waterBubbles(uBub.x * dB, 1.0, T.y, massT) * exp(-waterCt(massT) * path - uKdT * dp);
      under *= 1.0 - lB / 0.296;
      under += lB * mix(vec3(1.0), vec3(0.92, 1.1, 0.97), smoothstep(0.1, 0.5, b)) * bubE;   /* slightly greener while fresh — by eye */
    }
  }

  /* Glow of the crests against the sun: an artistic term after the scheme of «Atlas» (Mihelich, Tcheblokov, GDC 2019), not a
     scattering integral. It grows with the height of the point, with the view toward the sun (V against S) and with the
     tilt of the normal away from the sun; thinP — a thin edge glows more. The colour is that of the sea: exp(−μ·path),
     μ — diffuse attenuation (waterMuD), path 1.5 m at a thin edge … 6 m in the body of a wave. The former term asked for
     N·S < 0: with the sun at 30° that held for ≤ 0.15 % of the pixels, and the crests did not glow.
     The slider «Glow from height» moves its lower edge along the wave; at two crest heights (hG = 2, the tallest crests) the
     strength stays the same. «Light in water» 0 or «Crest glow» 0 — no glow.
     The thickness thinP: how much the point is above the water around it — its height minus the height averaged over ~5 m (mip levels of displacement); largest at the edge, zero on a gentle swell, below
     zero in a trough. A breaking edge is the thinnest water: the lip shift lam in fractions of its largest shift raises it. Its fetches are made only where the glow is not 0: high enough and against the sun. */
  float hG = vWorld.y * uOver.x;
  if (uScatK > 0.0 && uGlow.x > 0.0 && hG > uGlow.y && dot(V, S) < 0.0){
    float lS1 = log2(max(fpx / tC1, 1.0)), lS2 = log2(max(fpx / tC2, 1.0)), lS3 = log2(max(fpx / tC3, 1.0));
    float cN = (textureLod(uAux1, uv1, lS1).y - textureLod(uAux1, uv1, max(lS1, log2(5.0 / tC1))).y
              + textureLod(uAux2, uv2, lS2).y - textureLod(uAux2, uv2, max(lS2, log2(5.0 / tC2))).y
              + textureLod(uAux3, uv3, lS3).y - textureLod(uAux3, uv3, max(lS3, log2(5.0 / tC3))).y) / 0.8;
    float cP = 0.5 * (cN + sqrt(cN * cN + 0.0225));
    float thinP = cP / (cP + 0.7);
    if (uBreak > 0.0) thinP = max(thinP, clamp(lam * uOver.y, 0.0, 1.0));
    float xS = -dot(V, S), yS = 0.5 - 0.5 * dot(N, S);
    float gl = uGlow.x * 2.0 * (hG - uGlow.y) * uOver.w * (0.25 + 0.75 * thinP) * xS * xS * xS * yS * yS;
    under += uSunE * uScatK * gl * exp(-waterMuD(massT) * mix(6.0, 1.5, thinP));
  }

  /* (Computed here, after the water body and floor: values do not live through their loops — fewer registers.)
     Fresnel and sky reflection over a rough surface (Bruneton, Neyret, Holzschuch 2010, «Real-time Realistic
     Ocean Lighting using Seamless Transitions from Geometry to BRDF»). Slopes the pixel does not show
     (waves and ripples finer than a pixel, normal spread in the pixel: variance varU, the same as for the glint) are accounted for
     in the sky reflection too: mean Fresnel — a fit of eq. 26 of the paper, σv — slope spread toward the view
     (isotropic: half of the full variance); sky — the mean over the slope distribution (eq. 22), four
     reflection directions from facets with slopes ±√2·σv along two axes (they give the same variance as the Gaussian
     distribution); water body light — with transmittance 1 − F̄ (eq. 28). Where ripples are shown, σv is small and this is the usual
     Fresnel by Schlick; where they fade with pixel size, their contribution to the mean brightness moves here without a jump.
     Checked in numpy: the fit matches the mean Fresnel over visible facets within ~10 %. */
  float cosv = clamp(dot(N, V), 0.0, 1.0);
  float F = 0.02 + 0.98 * pow(1.0 - cosv, 5.0 * exp(-2.69 * sigV)) / (1.0 + 22.7 * sigV * sqrt(sigV));
  vec3 col = under * (1.0 - F) + refl * F;

  /* Sun glint. Irradiance of the direct beam — uSunB, one light that enters the water body (waterEd) and lights foam: one light unit for the whole shader */
  col += uSunB * glintOf(S, V, N, alpha2, varU, aPx, qB - ripOff, S.y > -0.05, uStorm, false, true);
#if WATER_LAMPS
  /* Not before the floor, the objects and the foam: a card reserves its registers for the fullest place of a shader, and the count of the sparkles with all of that at hand made the whole water with lamps 8–14 % slower */
  col += lampsOn(vWorld, V, N, false, varU, aPx, qB - ripOff, lampF);
#endif

  /* White water slides down the front slope (breaking fetches ww and slope front — above, before the view-from-below branch).
     Slope — by the large wave: the coarse cascade in full, the middle one from level LODJ (details larger than ~14 m), no ripples.
     By the full normal, fine waves and ripples running at their own speed would cut spots out of the strip,
     and its edge would twitch. */
  float wwF = uBreak * front * ww;                       /* white water strip without the ragged edge */
  /* Copies of the foam pattern (foamCopies): fq — coordinates, fw — the same after foamWarp, fwt — weights. The metric is
     that of the drawn surface, from the same H' and height slope as the normal. The coverage (density) stays in rest
     coordinates. Only where white water or foam with texture is drawn. */
  vec2 fq[4], fw[4];
  float fwt[4];
  for (int k = 0; k < 4; k++){ fq[k] = pT; fw[k] = vec2(0.0); fwt[k] = 0.0; }
  fwt[0] = 1.0;
  int kMax = 0;       /* the copy with the largest weight: the near-camera raft */
  if (uFoamK > 0.0 && (wwF > 0.0 || (rampU > 0.0 && fPers > 1e-3))){
    vec2 zS = vec2(sx, sz) + zc;
    foamCopies(vec3(h00 * h00 + h10 * h10 + zS.x * zS.x, h01 * h01 + h11 * h11 + zS.y * zS.y,
                    h00 * h01 + h10 * h11 + zS.x * zS.y), pT, fq, fwt);
    for (int k = 1; k < 4; k++) if (fwt[k] > fwt[kMax]) kMax = k;
  }

  /* Ragged front edge: at the crest white water is solid, toward the front edge of the strip (where ww is smaller) it tears
     into tongues running down the slope. The threshold is shifted by gradient noise in the pattern coordinates
     (foamCopies), swirl-warped (foamWarp) and stretched 1.5× along the wave (a tongue ~0.4 m wide and ~0.6 m long, the second
     level half as fine). The former 4× stretch without the warp was tuned when crest compression shortened the tongues
     in rest coordinates; at the true surface scale it lined them up into an even comb of streaks. The pattern
     is fixed in the water, like foam, and the strip moves with the crest. The levels fade with pixel size: far away the edge
     is the former, smooth one. The strip is no wider than before: tongues only cut white water out, not add it. */
  float whiteWater = 0.0;
  if (wwF > 0.0){   /* tongue noise — only where white water exists */
    float nT = 0.0, wT1 = 0.0;
    for (int k = 0; k < FOUR; k++){
      if (fwt[k] <= 0.0) continue;
      vec2 fT = foamWarp(fq[k], wd, fpS);
      vec2 qT = vec2(fT.x * (1.15 / 1.5), fT.y);   /* foamWarp stretches 1.15 along the wave: replaced by 1.5 */
      float a1 = 1.0 - smoothstep(0.12, 0.35, fpS / 0.4), a2 = 1.0 - smoothstep(0.12, 0.35, fpS / 0.2);
      float n = 0.0;
      if (a1 > 0.0) n += a1 * fnoise(qT / 0.4 + vec2(4.3, 8.1), fpS / 0.4);
      if (a2 > 0.0) n += 0.5 * a2 * fnoise(qT / 0.2 + vec2(1.9, 3.7), fpS / 0.2);
      nT += fwt[k] * n;
      wT1 += fwt[k] * a1;
    }
    whiteWater = wwF * mix(1.0, smoothstep(0.25, 0.55, ww + 0.6 * nT), wT1);
  }

  /* Foam density -> look: dense white core on the crest, around it a translucent veil of fibres */
  float thick = clamp(fPers - 1.0, 0.0, 3.0) / 3.0;      /* foam excess at the breaking point */
  float dens = max(min(fPers, 1.0), whiteWater);
  float age = 1.0 - smoothstep(0.7 * uAgeK, 1.6 * uAgeK, max(fPers, whiteWater * 2.0));   /* 0 fresh, 1 melting */
  /* pattern — in the copies fq of the pattern coordinates pT (above) */
  /* Three tiers by pixel size on the pattern fpS, with smooth transitions:
     far (from ~3 m) — coverage share only, even matte whiteness, no noise;
     middle (~1 cm – 3 m; every scale fades by itself, the 7 and 19 m patches last) — fibres and ragged edges, clumps, lace holes in melting foam;
     near (up to ~1–2 cm) — bubbles: a raft of fine bubbles in fresh foam, burst ones in melting foam, glints on domes. */
  float wTex = 1.0 - smoothstep(1.0, 3.0, fpS);           /* weight of the middle and near tiers */
  float wT = wTex * rampU;                                /* the same with texture strength: at uTex = 0 noise is off */
  vec3 fl = vec3(0.0, 1.0, 0.5);
  float foam = 0.0;
  const float WHITE_MID = 0.9;
  float white = WHITE_MID;   /* whiteness of the foam pattern at the point, without light: sets its weight against the water (below) */
  /* The foam look is computed only where there is foam; foamLook noise — only in the middle and near tiers.
     foamLook uses no derivatives, so the branch is safe; fl.y and fl.z go further only into terms
     that are multiplied by foam (or by sh, which is zero at sea depth ~35 m). */
  if (dens > 1e-3){
    fl = vec3(smoothstep(0.18, 0.80, dens), 1.0, 0.5);    /* far tier: coverage share by density from mip */
    /* at density up to 0.0401 the foam look foamLook is 0 exactly (checked in numpy): no noise needed; fl.y and fl.z
       go further only into surf foam (with the floor) */
    if (wT > 0.0 && (dens > 0.0401 || (uBottom > 0.5 && depthHere < 1.0))){
      vec3 flL = vec3(0.0);
      for (int k = 0; k < FOUR; k++){
        if (fwt[k] <= 0.0) continue;
        fw[k] = foamWarp(fq[k], wd, fpS);
        flL += fwt[k] * foamLook(fq[k], fw[k], dens, fpS);
      }
      fl = mix(fl, flL, wT);
      /* the whiteness of foamLook without its fine octaves: with details below ~10 cm the choice strewed melting foam with white and dark specks of the size
         of the bubbles, and hid them. In full from the default of the slider «Foam texture»; not where the fibres are finer than the pixel */
      white = mix(WHITE_MID, (0.80 + 0.20 * flL.x) * (0.86 + 0.28 * flL.z), wT * min(uTex / 0.6, 1.0) * (1.0 - smoothstep(0.4, 1.0, fpS)));
    }
    foam = clamp(fl.x * uFoamK, 0.0, 1.0);
  }

  /* Texture inside foam (slider uTex, 0 = even matte foam): fresh foam on the crest is almost even white;
     as it melts behind the crest, clumps appear, lace holes open, burst bubbles
     leave round bluish gaps with a thin light wall. Up close fresh foam is a raft of fine
     bubbles with weak sun glints on the domes. Every term — over the pattern copies, blended. */
  float foamShade = 1.0;
  vec3 foamTint = vec3(1.0);
  float glint = 0.0;
  float burst = 1.0;   /* what the burst bubbles leave of the foam: cut out after the foam is weighed against the water (below) */
  if (uTex > 0.0 && foam > 0.0 && wTex > 0.0){
    float wC = 0.0;
    vec3 hc = vec3(0.0);
    for (int k = 0; k < FOUR; k++){
      if (fwt[k] <= 0.0) continue;
      float wCk;
      hc += fwt[k] * foamClumpsD(fw[k], fpS, wCk);
      wC += fwt[k] * wCk;
    }
    /* clump gradient in world axes: dq/dp of foamWarp (stretch along the wind; swirls not included) */
    vec2 gW = vec2(hc.y * wd.x / 1.15 - hc.z * wd.y, hc.y * wd.y / 1.15 + hc.z * wd.x);
    float k = uTex * wTex * wC * mix(0.25, 1.0, age);        /* fresh foam — weak texture */
    float side = clamp(-dot(gW, normalize(S.xz + 1e-4)) * 0.12, -1.0, 1.0) * uSunW;   /* bump slope toward the sun is lighter */
    /* Lace: in melting foam holes open by their own, almost isotropic static pattern
       (stretch 1.1 along the wind; two levels of gradient noise, ~1.25 m and ~0.5 m, with their own grain) —
       not by the stretched fibres, otherwise the holes line up like a comb. The threshold grows with age
       and with falling density; soft edge. In fresh foam (age 0) there are no holes. The levels fade with pixel size. */
    if (age > 0.0 && uHoleOn > 0.0){   /* fresh foam and «Foam breakup» 0 have no lace */
      float nL = 0.0, lS = noiseLod(fpS);
      for (int j = 0; j < FOUR; j++){
        if (fwt[j] <= 0.0) continue;
        vec2 qL = vec2(dot(fq[j], wd) / 1.1, dot(fq[j], vec2(-wd.y, wd.x)));
        float wL1 = 1.0 - smoothstep(0.12, 0.35, 0.8 * fpS), wL2 = 1.0 - smoothstep(0.12, 0.35, 2.0 * fpS);
        float n = 0.0;
        if (wL1 > 0.0) n += 0.65 * wL1 * fnoiseL(qL * 0.8 + vec2(13.7, 4.1), lS + log2(0.8));
        if (wL2 > 0.0) n += 0.35 * wL2 * fnoiseL(qL * 2.0 + vec2(2.9, 21.3), lS + log2(2.0));
        /* fine levels tear the edge of a hole: without them a hole of a metre had an even edge of 10–15 cm and looked like a patch */
        float wL3 = 1.0 - smoothstep(0.12, 0.35, 5.3 * fpS), wL4 = 1.0 - smoothstep(0.12, 0.35, 13.0 * fpS);
        if (wL3 > 0.0) n += 0.30 * wL3 * fnoiseL(vec2(0.8 * qL.x - 0.6 * qL.y, 0.6 * qL.x + 0.8 * qL.y) * 5.3 + vec2(7.3, 1.9), lS + log2(5.3));
        if (wL4 > 0.0) n += 0.20 * wL4 * fnoiseL(qL * 13.0 + vec2(17.1, 11.7), lS + log2(13.0));
        nL += fwt[j] * n;
      }
      float tL = clamp(0.5 + 1.1 * nL, 0.0, 1.0);
      float holeTh = age * (0.2 + 0.35 * (1.0 - min(dens, 1.0))) * uLaceK;
      float lace = (1.0 - smoothstep(holeTh - 0.24, holeTh + 0.18, tL)) * smoothstep(0.0, 0.15, age)
                 * (1.0 - smoothstep(0.12, 0.35, 0.8 * fpS));   /* holes leave with their pattern: without it tL = 0.5 is one even hole */
      lace *= clamp(0.85 + 1.1 * fnoise(pT * 0.45 + 23.1, 0.45 * fpS), 0.4, 1.0);   /* each hole has its own depth */
      foam *= 1.0 - uTex * wTex * lace * uHoleOn;
    }
    /* Strength of burst bubbles — without the clump weight wC: holes and walls fade in the distance together, by their own layer.
       Age enters once: in fresh foam bubbles are weaker (a quarter of the strength), in melting foam — full strength.
       The threshold by coverage foam (before holes) cuts off only the thinnest veil. Bubbles: the same current and
       swirls as the fibres; the 1.15 stretch along the wind is removed — sizes in metres. */
    float kb = uTex * mix(0.25, 1.0, age) * smoothstep(0.08, 0.3, foam);
    vec2 bb = vec2(0.0);   /* at kb = 0 bubbles enter with weight 0 */
    if (kb > 0.0){
      for (int j = 0; j < FOUR; j++){
        if (fwt[j] <= 0.0) continue;
        bb += fwt[j] * bubbles(fw[j] * vec2(1.15, 1.0), fpS);
      }
    }
    foamShade = 1.0 + k * (0.2 * side + 0.14 * (hc.x - 0.5)) + 0.20 * kb * bb.y * uHoleOn;   /* light bubble wall: with holes, at «Foam breakup» 0 it is absent */
    foamTint = mix(vec3(1.0), vec3(0.84, 0.92, 0.97), kb * bb.x * 0.8 * uHoleOn);   /* bluish holes */
    burst = 1.0 - kb * bb.x * uHoleOn;                       /* burst bubbles: soft round holes */
    /* raft of fine bubbles of fresh foam and glints — only in the near tier (cells 4–9 mm are visible at fpx < ~3 mm);
       in the copy with the largest weight */
    if (fpS < 0.0032){
      vec3 Hw = normalize(S + V);
      vec3 Hl = vec3(dot(Hw.xz, wd), Hw.y, dot(Hw.xz, vec2(-wd.y, wd.x)));
      float wR = uTex * (1.0 - age) * smoothstep(0.3, 0.7, foam * burst);
      vec2 rf = vec2(0.0);
      if (wR > 0.0){
        rf = raft(fw[kMax] * vec2(1.15, 1.0), fpS, Hl);
      }
      foamShade += wR * rf.x;
      glint = wR * rf.y;
    }
  }

  float alpha = 1.0;
  if (uBottom > 0.5){
    float sh = 1.0 - smoothstep(0.0, 1.0, depthHere);
    if (sh > 0.0){   /* surf foam — only over shoals (depth less than 1 m) */
      float wv = 0.5 + 0.5 * sin(depthHere * 8.0 - uTime * 1.5 + vnoise((rest + uOrg) * 0.6) * 6.0);
      foam = max(foam, sh * (0.4 + 0.6 * wv * fl.z) * uFoamK);
    }
    alpha = smoothstep(0.0, 0.3, depthHere);
  }
  /* Matte foam: scatters light almost equally across the visible range, no specular glint.
     Colour = albedo × irradiance. Albedo by age: fresh ~0.92, old duller and thinner ~0.62,
     almost colourless (slightly cooler). Irradiance: sun by the wave normal with wrapped Lambert
     (a slope away from the sun is not black) plus sky — horizon colour opposite the sun (without cloud noise). */
  if (foam > 0.0){
    vec3 alb = mix(0.92, 0.62, age) * vec3(0.97, 0.99, 1.0);
    float wrapL = clamp((dot(N, S) + 0.4) / 1.4, 0.0, 1.0);
    vec3 lightF = uSunE * 0.55 * wrapL + uSkyAnti * 0.6;
#if WATER_LAMPS
    lightF += lampF;
#endif
    vec3 foamCol = alb * lightF * mix(1.0, fl.y, uTex) * (1.0 + 0.12 * thick) * foamShade * foamTint
                 + uSunE * 0.15 * glint;                /* weak glint on bubble domes (near tier) */
    /* The whiter the foam at the point, the more it weighs against the water under it: white threads cover the water, dark places let
       it through. Mixed by opacity alone, melting foam was a grey film and seemed to sink; one weight for all the foam made it too
       bright. thinF — the last remnants: there the choice is steeper and wider (1/8–8 times against 1/4–4), so that their threads stay
       white and only the film between them goes. The holes of the burst bubbles come after the weight: before it the weight of white foam
       filled them again, and the bubbles were hardly seen. Where the pixel is fine enough to show bubbles, the choice is softer (4–5 against 8–20): the thin
       film of the shreds stays, for the single bubbles live in it. */
    float thinF = 1.0 - smoothstep(0.2, 0.6, dens);
    float sharp1 = mix(mix(4.0, 5.0, thinF), mix(8.0, 20.0, thinF), smoothstep(0.004, 0.016, fpS));
    float fw1 = exp2(clamp(sharp1 * (white / WHITE_MID - 1.0), -2.0 - thinF, 2.0 + thinF));
    col = mix(col, foamCol, burst * fw1 * foam / (1.0 + (fw1 - 1.0) * foam));
  }

  col += bioL * (1.0 - 0.45 * foam * burst);   /* foam lets about half of the light from below through */

  /* Sea spray haze: denser above foam and crests, plus a layer near the surface along the ray */
  if (uMist > 0.0){   /* slider 0 or wind up to 12 m/s — no haze */
    col = mix(col, uMistC, uMist * clamp(fPers * 1.2, 0.0, 1.0) * 0.5);   /* denser haze above the breaking point */
    /* the layer follows the water, not the mean level: the height above the water goes linearly from the camera's height
       above the water under it to 0 at this point. Counted from y = 0, a trough sat in the densest haze and a high crest
       above it (troughs whitish, crests dark blue); counted from this point alone, a wave above the camera got surface
       density along the whole ray and turned white. */
    col = applyMist(col, uCamAbove, 0.0, dist, S);
  }

  /* Clear-air haze */
  /* Haze colour — the sky at the horizon in the view direction. The former formula normalize(vec3(-V.x, 0.02, -V.z))
     at the nadir (the horizontal part of the view tends to zero) lifted the direction to the zenith and rotated it
     in a circle, passing through the sun: a small bright wedge (the sun disc in the haze colour) and a dark spot (zenith)
     right under the camera. Now the direction is the horizon at a constant angle ~1° toward the view, and at the nadir
     the colour passes smoothly to the horizon without azimuth (across the sun, without sun glint). */
  vec2 hzV = -V.xz;
  float lhV = length(hzV);
  /* The sun disc is not part of the haze colour: a low sun drew a bright vertical stripe over the water down to the camera */
  vec3 hazeC = vHaze;
  vec3 dH = vec3(hzV.x, 0.0, hzV.y) / max(lhV, 1e-5);
  col = applyHaze(col, hazeC, dist);

  /* Soft horizon: in the last ~0.3–1° under the edge of the mesh the water passes into exactly the colour the sky pass gives there (sky at
     the horizon, haze), so the end of the mesh is not seen. By the angle from the edge, not by distance: the same width from any height. */
  float farK = dist * uOver.z;
  if (farK > 0.03){
    float aH = max(uCam.y, 1.0) * max(1.0 / dist - uOver.z, 0.0);
    vec3 dE = normalize(vec3(dH.x, -uCam.y * uOver.z, dH.z));   /* to the edge of the mesh. Without the disc: it sets behind the edge, and its lower rim was smeared down the water as a dark leg */
    vec3 edge = min(addSun(hazeC, dE, S, 0.0, 0.0), vec3(2.0));
    if (uMist > 0.0) edge = mix(edge, uMistC, 1.0 - exp(-3.0 * uMist * exp(-max(uCam.y, 0.0) / 4.0)));
    col = mix(col, edge, exp(-aH / 0.006) * smoothstep(0.03, 0.3, farK));
  }

  frag = vec4(tone(col), alpha);
}
