uniform sampler2D uDisp1, uFoamTex, uDisp2;   /* uNrm1, uNrm2, uL1, uL2 are declared in LIGHTING */
uniform sampler2D uJac;   /* components of the smoothed Jacobian (A, B, C) on the coarse cascade tile */
uniform sampler2D uBreakM;   /* breaking mask with mip levels (simulation/breakmask.frag) */
uniform float uCamAbove;   /* camera height above the water under it, m (probe, ≥ 0): the near end of the haze layer */
uniform float uMassOn;   /* 1 — the water has particle scattering (water mass patches change the colour), 0 — it does not */
uniform float uFoamK, uHs, uJT, uBreak, uTex;   /* uTex: the «Foam texture» slider; uJT — foam birth Jacobian threshold (downwind) */
uniform float uFoamAmt;   /* the «Foam» slider: gain on the displayed density, 1 — default, 0 — no foam */
uniform vec2 uDriftPos;   /* integral of foam drift by the current along the wind, m: D = ∫0.03·U·wind dt (as in foam.frag) */
/* Ripple levels: the noise lattice of level i at water point p — x = A·p + f + I. A = s·Rot·Mq (rotation, stretch along
   the wind, 1/length), the drift D and phase shift c·W go into f (fractional part) and I (integer, into the lattice as an integer).
   Computed by JS in double (scene/render.js, rippleLevels): the pattern does not age over a long session. */
uniform mat2 uRipA[8];
uniform vec2 uRipF[8];
uniform ivec2 uRipI[8];
/* Glints: drift D in level-0 cells (D / GLINT_CELL) and time × GLINT_HZ — integer and fractional parts, from JS */
uniform ivec2 uGlintDi;
uniform vec2 uGlintDf;
uniform int uGlintTi;
uniform float uGlintTf;
uniform float uAgeK, uLaceK, uHoleOn;   /* the «Foam breakup» slider: multipliers of the age and lace thresholds, switch for gaps */
uniform float uTexN;    /* side of the FFT textures (N); declared in water.vert too */
uniform float uFoamN;   /* side of the foam texture (FOAM_N) */
uniform float uWire;   /* 1 — wire mode */
uniform float uRipple;   /* ripple strength: slider × wind dependence; 0 — no ripples */
uniform vec3 uCam;
uniform float uRipR;     /* leftover slope variance by Cox–Munk beyond FFT waves: 0.003 + 0.00512·U − FFT */
uniform float uGlint;    /* the «Sun glitter» slider: multiplier of the sparkle share in the glint lobe, 0 — no sparkles, smooth lobe */
uniform float uRipAmp;   /* slope of one ripple level: (slider / 0.6)·√(uRipR / (8·0.93)) */
uniform float uLostVar[16];   /* its part averaged by a pixel of size 0.05·2^m m (spectrum.js) */
in vec3 vWorld;
in vec2 vRest;
in vec2 vLip;   /* lip horizontal shift, m (water.vert) */
in float vBreak;
in float vFloorY;   /* floor height under the vertex (water.vert): initial estimate of the path to the floor */
out vec4 frag;

/* Ripples: eight levels of gradient noise from 40 cm to 1.5 cm long (step 1.6), stretched across the wind.
   The ripples carry the part of the sea slopes missing from the FFT waves: the leftover uRipR of the Cox–Munk
   variance, shared equally by each level (in short waves slope variance per octave is constant — saturated Phillips
   spectrum). That is why all levels share one slope uRipAmp (from outside): centimetre levels are as steep as the
   large ones and up close give separate sparkle glints. The large step 1.6 and a rotation of the lattice per level —
   against smooth round bumps ("plastic"): the pattern does not add up from several identical spots.
   Each level drifts downwind by the accumulated shift D = ∫0.03·U·wind dt (the same that carries foam)
   and beyond that at its own phase speed c over the accumulated wind time W = ∫wind dt. The ripples ride the same
   current as the foam and run ahead of it at their own speed; in centimetre ripples surface tension gives a speed
   larger than gravity alone (the lowest phase speed ~0.23 m/s at a length of ~1.7 cm). fp — metres per pixel: a level
   turns on when its detail is larger than ~3 pixels.
   Returns the height gradient dh/dp at level slope 1, in one pass: gradient noise with derivative
   (gnoiseD) and the chain through the level's rotation, stretch 1.6 along the wind and amplitude 1/s.
   vis — Σ 0.93·wgt²: the share of shown variance (E|∇n·R·Mq|² ≈ 0.93 per level at any rotation R).
   orb — for the orbital motion of foam on ripples (like a Gerstner wave): orb.xy — sum of the level gradients
   divided by the wave number kw (horizontal displacement — height gradient / kw), orb.z — sum of 2π·n
   (displacement divergence of a sine is −kw·h, and the height of level n/s, kw = 2π·s). The foam has its own level weights af,
   falling as before (0.85 per step 2.35, the same sum of squares — 2.69): the foam rocking is unchanged.
   Scale (0.06 · uRipple) — from outside. */
vec2 rippleG(vec2 p, float fp, out vec3 orb, out float vis){
  vec2 g = vec2(0.0);
  orb = vec3(0.0);
  vis = 0.0;
  float s = 2.5, af = 0.76;                                     /* s — 1/length, m⁻¹; first length 40 cm */
  for (int i = 0; i < 8; i++){
    /* a level fades when its wave is shorter than ~5 pixels, and disappears at ~2.2 (s·fp — pixels per length⁻¹):
       the former fade from ~8 pixels sent ripples into averaging too early, and the water turned dull already not far from the camera */
    float wgt = 1.0 - smoothstep(0.2, 0.45, s * fp);
    if (wgt <= 0.0) break;
    float kw = 6.2831853 * s;                                   /* wave number of a wave of length 1/s */
    /* level height wgt*n(x)/s, dx/dp = A = s*Rot*Mq: gradient wgt*A^T*grad n / s */
    vec3 nd = gnoiseDI(uRipA[i] * p + uRipF[i], uRipI[i]);
    vec2 gl = wgt * (nd.yz * uRipA[i]) / s;
    g += gl;
    orb += af * vec3(gl / kw, 6.2831853 * wgt * nd.x);
    vis += 0.93 * wgt * wgt;
    s *= 1.6;
    af *= 0.9143;                                               /* 0,85^(ln 1,6 / ln 2,35) */
  }
  return g;
}

/* Bicubic sampling of the red channel (B-spline over 4 taps): without cells when magnified. size — texture size */
float bicubicR(sampler2D tex, vec2 uv, float size){
  uv = uv * size - 0.5;
  vec2 f = fract(uv);
  uv -= f;
  vec4 xc = cubicW(f.x), yc = cubicW(f.y);
  vec4 c = uv.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 o = (c + vec4(xc.yw, yc.yw) / s) / size;
  float s0 = textureLod(tex, o.xz, 0.0).r, s1 = textureLod(tex, o.yz, 0.0).r;
  float s2 = textureLod(tex, o.xw, 0.0).r, s3 = textureLod(tex, o.yw, 0.0).r;
  return mix(mix(s3, s2, s.x), mix(s1, s0, s.x), s.z);   /* s.x + s.y = 1, s.z + s.w = 1: B-spline pair weights */
}
/* Cubic B-spline of level 0, all 4 channels, in 4 bilinear fetches (like bspline in water.vert,
   here — hardware textureLod weights). textureLod only: can also be called inside branches. */
/* B-spline taps and weights in 4 bilinear fetches: o — fetch coordinates, s.x and s.z — blend weights. */
void bsplineTaps(vec2 uv, out vec4 o, out vec2 w){
  vec2 size = vec2(uTexN);
  uv = uv * size - 0.5;
  vec2 f = fract(uv);
  uv -= f;
  vec4 xc = cubicW(f.x), yc = cubicW(f.y);
  vec4 c = uv.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  o = (c + vec4(xc.yw, yc.yw) / s) / size.xxyy;
  w = s.xz;   /* s.x + s.y = 1, s.z + s.w = 1 */
}
vec4 bsplineAt(sampler2D tex, vec4 o, vec2 w){
  vec4 s0 = textureLod(tex, o.xz, 0.0), s1 = textureLod(tex, o.yz, 0.0);
  vec4 s2 = textureLod(tex, o.xw, 0.0), s3 = textureLod(tex, o.yw, 0.0);
  return mix(mix(s3, s2, w.x), mix(s1, s0, w.x), w.y);
}
vec4 bspline4(sampler2D tex, vec2 uv){
  vec4 o; vec2 w;
  bsplineTaps(uv, o, w);
  return bsplineAt(tex, o, w);
}

/* Whether the crest breaks at point p: the smoothed Jacobian is below the foam birth threshold uJT (the same as
   in foam.frag), with a smooth ramp. Not the foam birth field: that one has a sharp crest mask and ~1 m cells,
   and the white water edge would jump along it while the crest runs through the cells. */
/* Smoothed Jacobian: large waves in full, the fine cascade — only details larger than ~12 m (mip level LODJ,
   already in jacTex). Foam, breaking and spray follow it: wave crests foam, not every ripple.
   Where a jacTex cell (~3.9 m) is larger than a pixel — a cubic B-spline of the components, as for slopes: with bilinear
   sampling the kinks sit on the cell grid, and the white water edge would step along them while the crest runs.
   The level of the normal fetch is the same as of the implicit fetch of the coarse cascade (same tile): from the derivatives gx, gy
   of the tile coordinates, computed in main outside branches (textureGrad), so the function can be called in a branch.
   fp — metres per pixel. */
float jacLow(vec2 p, float fp, vec2 gx, vec2 gy){
  float tJ = uL1 / uTexN;
  float wJ = 1.0 - smoothstep(0.5 * tJ, tJ, fp);
  vec3 j = (wJ < 1.0) ? textureGrad(uJac, p / uL1, gx, gy).xyz : vec3(0.0);
  if (wJ > 0.0) j = mix(j, bspline4(uJac, p / uL1).xyz, wJ);
  return (1.0 - j.x) * (1.0 - j.y) - j.z * j.z;
}
float breakAt(vec2 p, float fp, vec2 gx, vec2 gy){
  return 1.0 - smoothstep(uJT - 0.15, uJT + 0.02, jacLow(p, fp, gx, gy));
}

/* Breaking shift length at rest point p (m, along the breaking direction n) — the same as in water.vert; textureLod
   fetches only at fixed levels: the function is called in a branch. */
float lipAtRest(vec2 p){
  return breakLam(uBreakM, p / uL1, breakH(uDisp1, uDisp2, p, uL1, uL2), uBreak, uHs);   /* the same shift as in water.vert (common/breakfield.glsl) */
}

/* Accumulated foam density: bicubic up close (texture cells do not show), normal mip sampling far away.
   texel — cell size in metres, fp — metres per pixel. Call only outside branches. */
float foamDens(sampler2D tex, vec2 uv, float texel, float fp){
  vec2 gx = dFdx(uv), gy = dFdy(uv);   /* called from a uniform branch (uFoamK): derivatives are defined */
  float wN = 1.0 - smoothstep(0.5 * texel, texel, fp);
  float mipped = (wN < 1.0) ? textureGrad(tex, uv, gx, gy).r : 0.0;   /* at wN = 1 the bicubic fully replaces it */
  return (wN > 0.0) ? mix(mipped, bicubicR(tex, uv, uFoamN), wN) : mipped;
}

/* Foam texture coordinates: along the wave direction wd stretched by 1.15 (stronger stretch gave "combs")
   and warped by swirls.
   The pattern is static: it moves only with the foam (p — coordinates already shifted by the drift, see pT in main),
   and changes only because the thresholds depend on density and age. Shared by fibres (foamLook),
   clumps (foamClumpsD) and bubbles: they lie the same way. 4 gnoise calls. */
vec2 foamWarp(vec2 p, vec2 wd){
  vec2 q = vec2(dot(p, wd) / 1.15, dot(p, vec2(-wd.y, wd.x)));
  return q + 0.9  * vec2(gnoise(q * 0.23), gnoise(q * 0.23 + vec2(31.7, 11.3)))
           + 0.25 * vec2(gnoise(q * 0.9 + vec2(5.1, 0.0)), gnoise(q * 0.9 + vec2(17.9, 7.7)));
}

/* Local frame of the foam pattern at rest point p: S = √G, G = HᵀH + ∇z∇zᵀ — the metric of the drawn surface in rest
   coordinates (H = I − [[A, C], [C, B]] + n·∇lamᵀ — the horizontal Jacobian of the wave displacement and the breaking
   shift, ∇z — the height slope in rest coordinates). A metre of rest coordinates along a direction d is |S·d| metres of surface. Smooth fields at fixed
   levels (jacTex level 1, ~7.8 m; slopes of the coarse cascade at level 1 and of the fine one at LODJ): the frame
   depends only on the water point, not on the mesh or the camera. The stretch is limited to 0.3–4 (folds and walls).
   smax — the largest stretch: the pixel footprint on the pattern grows by it. */
const float FOAM_CELL = 4.0;   /* cell of the local frames, m of the pattern coordinates */
mat2 foamFrame(vec2 p, out float smax){
  vec3 c = textureLod(uJac, p / uL1, 1.0).xyz;
  vec2 sl = textureLod(uNrm1, p / uL1, 1.0).xy + textureLod(uNrm2, p / uL2, LODJ).xy;
  mat2 H = mat2(1.0 - c.x, -c.z, -c.z, 1.0 - c.y);
  /* the breaking shift n·lam(p) and the drop of the leaning top, as in the normal (main): H' = H + n·∇lamᵀ,
     ∇z += −0.25·(q·∇lam + lam·∇q) */
  if (uBreak > 0.0){
    float hsB = 0.5 * uHs + 0.3;
    float qR = max(breakH(uDisp1, uDisp2, p, uL1, uL2) / hsB, 0.0);
    if (qR > 0.0){
      float K = uBreak * (0.25 * uHs + 0.2) * BRK_GAIN * breakAmp(uBreakM, p / uL1);
      vec2 gq = sl / hsB, gL = K * breakPhiD(qR) * gq;
      vec2 n = breakDir(uJac, p / uL1, vec2(cos(uWindAng), sin(uWindAng)));
      H += outerProduct(n, gL);
      sl -= 0.25 * (qR * gL + K * breakPhi(qR) * gq);
    }
  }
  mat2 G = transpose(H) * H + outerProduct(sl, sl);
  float h = 0.5 * (G[0][0] - G[1][1]), r = sqrt(h * h + G[0][1] * G[0][1]), m = 0.5 * (G[0][0] + G[1][1]);
  vec2 v1 = vec2(G[0][1], m + r - G[0][0]), v2 = vec2(m + r - G[1][1], G[0][1]);   /* two forms of one eigenvector */
  vec2 e = dot(v1, v1) > dot(v2, v2) ? v1 : v2;
  e = dot(e, e) > 1e-12 ? normalize(e) : vec2(1.0, 0.0);
  float s1 = sqrt(clamp(m + r, 0.09, 16.0)), s2 = sqrt(clamp(m - r, 0.09, 16.0));
  smax = max(s1, s2);
  vec2 f = vec2(-e.y, e.x);
  return s1 * outerProduct(e, e) + s2 * outerProduct(f, f);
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
  float wM = 1.0 - smoothstep(1.0, 3.0, fp);
  float M = clamp(0.5 + wM * 1.6 * (0.6 * gnoise(p / 19.0 + vec2(3.3, -1.7))
            + 0.4 * gnoise(vec2(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y) / 7.0 + vec2(9.1, 4.2))), 0.0, 1.0);
  float d = clamp(dens * mix(0.25 + 1.5 * M, 1.0, dens * dens), 0.0, 1.0);

  float s = 0.45, a = 1.0, tot = 0.0, fine = 0.0, fa = 1.0;
  vec2 x = w * s;
  for (int i = 0; i < 8; i++){
    float wgt = 1.0 - smoothstep(0.12, 0.35, s * fp);
    if (wgt <= 0.0) break;                               /* finer octaves are even less visible */
    float n = gnoise(x + vec2(float(i) * 17.3, -float(i) * 9.1));
    if (i < 5) tot += wgt * a * n;
    else { fine += wgt * fa * n; fa *= 0.6; }
    x = mat2(0.8, 0.6, -0.6, 0.8) * x * 2.2;             /* rotation of each octave: the lattice does not show */
    s *= 2.2;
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
   Height and its gradient over p — in one pass (gnoiseD, one call per level): the gradient gives a
   bright side toward the sun without a second evaluation of the clumps. Result: vec3(height, dh/dp).
   fp — metres per pixel (fine detail fades in the distance). w — texture weight: 0 when even the largest lumps are finer than a pixel. */
vec3 foamClumpsD(vec2 p, float fp, out float w){
  float h = 0.0, nrm = 0.0, s = 6.0, a = 0.5;
  vec2 g = vec2(0.0);
  mat2 M = mat2(6.0, 0.0, 0.0, 6.0);                          /* x = M * p at the current level */
  mat2 R2 = mat2(0.8, 0.6, -0.6, 0.8) * 2.2;
  w = 0.0;
  for (int i = 0; i < 5; i++){
    float wgt = 1.0 - smoothstep(0.12, 0.35, s * fp);
    if (i == 0) w = wgt;
    if (wgt <= 0.0) break;
    vec3 n = gnoiseD(M * p + vec2(float(i) * 7.1, float(i) * 3.3));
    h += wgt * a * n.x;
    g += wgt * a * (n.yz * M);                                 /* M^T * grad: by the chain rule */
    nrm += a;
    M = R2 * M;
    s *= 2.2;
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

/* Distant glint sparkles: a finite number of specular points in a pixel. The smooth GGX lobe assumes there are
   infinitely many of them in a pixel, and the path in the distance is even milk. Counting follows Deliot, Belcour 2023 («Real-Time Rendering of
   Glinty Appearances using Distributed Binomial Laws on Anisotropic Grids», eq. 3–4; Zirr, Kaplanyan 2016): the lobe
   brightness is D·count/λ, count is random with mean λ, the mean the same as of the smooth lobe. The difference from the paper —
   λ is not a manual multiplier but the density of specular points by the Kac–Rice formula: points where the slope equals ζ, on area A
   on average A·p(ζ)·E|det H|, H — the second derivatives of the height; for a narrow wave band E|det H| = 0.29·k²·σ² (σ² —
   its slope variance; the coefficient was computed in numpy). Point brightness ∝ 1/|det H|, so the visible sparkles come from
   waves slightly finer than a pixel (k ≈ 2π/(2.2·pixel side)), and finer waves give many dim points, an even background. The band
   of sparkles is one octave of the saturated spectrum (variance shared equally per octave) out of log2(2.2·side/1.7 cm) octaves
   of invisible waves: its share of the lobe is sparkles, the rest is the smooth lobe. In a pixel it gives λ = 2.4·p(ζ)·σ²,
   p(ζ) — Gaussian slope density, independent of distance. The sample is exact Poisson for λ ≤ 12 (the Gaussian approximation
   of the paper, eq. 16–18, shifts the mean up to 10 %, checked in numpy). Random numbers lie on a cell grid in
   water coordinates (move with it); λ is spread over two cell levels and four neighbouring cells with bilinear
   distribution weights: a sum of Poisson variables is Poisson, the statistics do not depend on the split. */
const float GLINT_CELL = 0.005;     /* side of a level-0 cell, m */
const float GLINT_HZ = 6.0;         /* change of the cell's random numbers per second, with its own phase — an estimate */
/* Number of specular points in a pixel footprint (p — water coordinates, side — footprint side, m, lam — mean per pixel).
   Counted once per ~2×2 pixel cell with smooth interpolation between cells (Zirr, Kaplanyan 2016): a sparkle
   finer than a pixel near the camera spreads over several pixels with a lower peak; without this every sparkle would be
   one pixel with a hard edge, equally bright at the boat and at the horizon. Mean per pixel — lam: a cell of area
   a·side² gets a·lam, the cell's contribution is divided by a. The cell's random numbers change GLINT_HZ times per second
   (own phase), smoothly between changes. */
float glintCount(vec2 p, float side, float lam){   /* p — water point without drift D (qB − ripOff) */
  float sd = max(side, 1e-5);
  float lv = max(log2(2.0 * sd / GLINT_CELL), 0.0);
  float l0 = floor(lv), tl = lv - l0;
  float c = 0.0;
  for (int L = 0; L < 2; L++){
    int lev = int(l0) + L;
    float cs = GLINT_CELL * exp2(float(lev));
    float wl = (L == 0) ? 1.0 - tl : tl;
    float a = (cs * cs) / (sd * sd);
    /* x = (p − D)/cs − 0.5; D/cs = (D/GLINT_CELL)/2^lev — integer part by shift, remainder in float */
    ivec2 dI = uGlintDi >> lev;
    vec2 dF = (vec2(uGlintDi - (dI << lev)) + uGlintDf) / exp2(float(lev));
    vec2 x = p / cs - dF - 0.5;
    vec2 i = floor(x), fr = x - i;
    ivec2 ci = ivec2(i) - dI;
    /* random numbers of 4 cells at two neighbouring moments: u — for counting, u2 — for the Tukey branch */
    vec4 U0, U1, V0, V1, W, FT;
    for (int k = 0; k < 4; k++){
      ivec2 o = ivec2(k & 1, k >> 1);
      vec2 w2 = mix(1.0 - fr, fr, vec2(o));
      ivec2 cell = ci + o;
      /* time × GLINT_HZ = uGlintTi + uGlintTf; the change has the cell's own phase */
      float ph = uGlintTf + hash22I(cell + ivec2(lev * 131, 17)).x;
      float sf = floor(ph);
      int s0 = uGlintTi + int(sf);
      vec2 r0 = hash22I(cell + ivec2(s0 * 7 + lev * 57, s0 * 3 + 91));
      vec2 r1 = hash22I(cell + ivec2((s0 + 1) * 7 + lev * 57, (s0 + 1) * 3 + 91));
      U0[k] = r0.x; V0[k] = r0.y; U1[k] = r1.x; V1[k] = r1.y;
      W[k] = w2.x * w2.y; FT[k] = smoothstep(0.0, 1.0, ph - sf);
    }
    /* all eight counts share one λa: one exp and one loop (Poisson count: exact for λa ≤ 12, otherwise the normal Tukey approximation) */
    float la = lam * a;
    vec4 N0, N1;
    if (la > 12.0){
      vec4 z0 = (pow(V0, vec4(0.135)) - pow(1.0 - V0, vec4(0.135))) / 0.1975;   /* inverse normal (Tukey) */
      vec4 z1 = (pow(V1, vec4(0.135)) - pow(1.0 - V1, vec4(0.135))) / 0.1975;
      N0 = max(floor(la + sqrt(la) * z0 + 0.5), 0.0);
      N1 = max(floor(la + sqrt(la) * z1 + 0.5), 0.0);
    } else {
      float pk = exp(-la), cdf = pk;
      N0 = vec4(0.0); N1 = vec4(0.0);
      for (int j = 0; j < 24; j++){
        bvec4 g0 = greaterThan(U0, vec4(cdf)), g1 = greaterThan(U1, vec4(cdf));
        if (!any(g0) && !any(g1)) break;
        N0 += vec4(g0); N1 += vec4(g1);
        pk *= la / float(j + 1);
        cdf += pk;
      }
    }
    c += wl * dot(W, mix(N0, N1, FT)) / a;
  }
  return c;
}
/* Sky in the reflected ray d; a ray below the horizon meets the water again: sky by Fresnel, the rest — water body Lsea */
vec3 reflSky(vec3 d, vec3 S, vec3 Lsea){
  /* without a branch: above the horizon F2 = 1 and the water body does not enter. With a branch, a wave where the
     fetch has rays both above and below the horizon (96 % of them) counted the sky twice. d — reflection of a unit vector off a unit normal. */
  float x2 = clamp(1.0 + d.y, 0.0, 1.0), x22 = x2 * x2;
  float F2 = d.y < 0.0 ? 0.02 + 0.98 * x22 * x22 * x2 : 1.0;
  return skySun(vec3(d.x, abs(d.y), d.z), S, 0.0) * F2 + Lsea * (1.0 - F2);   /* no disc: sun on water is the GGX glint */
}

void main(){
  /* Wire mode: lines are coloured by height (trough dark, crest light), orange — the breaking zone */
  if (uWire > 0.5){
    float hW = clamp(vWorld.y / (0.5 * uHs + 0.3), -1.0, 1.0) * 0.5 + 0.5;
    vec3 cW = mix(vec3(0.10, 0.45, 0.60), vec3(0.75, 0.95, 1.00), hW);
    cW = mix(cW, vec3(1.0, 0.55, 0.15), clamp(vBreak * 1.5, 0.0, 1.0));
    frag = vec4(cW, 1.0);
    return;
  }
  float t = uTime;
  vec3 S = uSun;
  /* Exact rest point of the pixel. The lip shifts vertices unevenly at cell scale, and the rest point vRest,
     interpolated over a triangle, lies on the water piecewise linearly: textures stretch with the triangles,
     break at edges and creep when vertices shift. The lip is known as a function of the rest point
     (lipAtRest) and points along the wave, so the rest point is found in the pixel: from the point without the lip
     qL = vRest + vLip (its interpolation is almost exact: only wave displacement remains in it, smooth at cell
     scale) solve lam = lip(qL − n·lam) along the breaking direction n at qL (smooth: constant over the solve), two secant
     steps from the interpolated shift. At a fold the solution nearest to it is taken. The found point
     rest replaces vRest in all fetches below. Where there is no lip, rest = vRest. */
  vec2 qL = vRest + vLip;
  vec2 wdL = breakDir(uJac, qL / uL1, vec2(cos(uWindAng), sin(uWindAng)));   /* direction of the breaking shift */
  vec2 rest = vRest;
  float lam = dot(vLip, wdL);
  if (uBreak > 0.0 && lam > 1e-3){
    float la = lam, ga = la - lipAtRest(qL - wdL * la);
    float lb = la - ga, gb = lb - lipAtRest(qL - wdL * lb);
    for (int i = 0; i < 2; i++){
      float den = gb - ga;
      if (abs(den) < 1e-5) break;
      float lc = clamp(lb - gb * (lb - la) / den, 0.0, 2.0 * lam + 1.0);
      la = lb; ga = gb;
      lb = lc; gb = lb - lipAtRest(qL - wdL * lb);
    }
    lam = lb;
    rest = qL - wdL * lam;
  }
  vec2 qB = rest;   /* foam pattern and ripple point: the rest point (the stretch of the surface — in the local frames, foamFrame) */
  float fpx = length(fwidth(qB));   /* metres per pixel (along the foam pattern); computed outside branches */
  /* Pixel size for ripples and glint: the major axis of the pixel footprint on the water. fwidth adds the moduli of the derivatives
     along the two screen axes and overstates the footprint 1.4–2 times: ripple levels faded earlier than ~3 pixels,
     and with them the glint sparkles at the boat. Foam detail, noise and the floor still follow fpx. */
  float fpR = max(length(dFdx(qB)), length(dFdy(qB)));

  /* Normal and Jacobian from the two FFT cascades */
  vec2 uv1 = rest / uL1, uv2 = rest / uL2;
  /* derivatives — here, outside branches; the normal fetches are needed only where the B-spline does not fully replace them */
  vec2 g1x = dFdx(uv1), g1y = dFdy(uv1), g2x = dFdx(uv2), g2y = dFdy(uv2);
  vec4 n1 = vec4(0.0), n2 = vec4(0.0);
  float c1 = 0.0, c2 = 0.0;
  /* Up close (texture cell larger than a pixel) — a cubic B-spline instead of a bilinear fetch: bilinear
     magnification has kinks in the slopes on the cell grid, fixed in the world; waves running through it make the kinks
     visible as stationary lines across the wind. The implicit-level fetches stay here, outside branches. */
  float tC1 = uL1 / uTexN, tC2 = uL2 / uTexN;               /* cascade cells, m */
  float wB1 = 1.0 - smoothstep(0.5 * tC1, tC1, fpx), wB2 = 1.0 - smoothstep(0.5 * tC2, tC2, fpx);
  if (wB1 < 1.0){ n1 = textureGrad(uNrm1, uv1, g1x, g1y); c1 = textureGrad(uDisp1, uv1, g1x, g1y).w; }
  if (wB2 < 1.0){ n2 = textureGrad(uNrm2, uv2, g2x, g2y); c2 = textureGrad(uDisp2, uv2, g2x, g2y).w; }
  if (wB1 > 0.0){
    vec4 o; vec2 w;
    bsplineTaps(uv1, o, w);   /* same taps and weights for slopes and for the Jacobian */
    n1 = mix(n1, bsplineAt(uNrm1, o, w), wB1);
    c1 = mix(c1, bsplineAt(uDisp1, o, w).w, wB1);
  }
  if (wB2 > 0.0){
    vec4 o; vec2 w;
    bsplineTaps(uv2, o, w);
    n2 = mix(n2, bsplineAt(uNrm2, o, w), wB2);
    c2 = mix(c2, bsplineAt(uDisp2, o, w).w, wB2);
  }
  float c  = c1 + c2;
  float sx = n1.x + n2.x, sz = n1.y + n2.y, a = n1.z + n2.z, b = n1.w + n2.w;
  float J  = (1.0 - a) * (1.0 - b) - c * c;
  /* Normal of the drawn surface: the slopes are in rest coordinates and go through the horizontal Jacobian H' of the map
     rest point → drawn point: N ∝ (−adj(H')ᵀ·∇z, det H'). H' = I − [[a, c], [c, b]] for the waves; the breaking shift
     n·lam(p) adds n·∇lamᵀ, and the drop of the leaning top −0.25·lam·q adds to the height slope ∇z. ∇lam — from the
     smooth fields (common/breakfield.glsl): the slope of the large wave and dφ/dq; the mask gradient is neglected.
     Formerly the leaning front took the flat normal of the triangle (one per triangle): over the wide smooth breaking
     field the mesh triangles showed in the glitter as a comb. */
  float h00 = 1.0 - a, h01 = -c, h10 = -c, h11 = 1.0 - b;   /* H': rows x, z of the drawn point, columns x, z of rest */
  vec2 zc = vec2(0.0);                                      /* added height slope (drop of the leaning top) */
  if (uBreak > 0.0 && lam > 1e-3){
    float hsB = 0.5 * uHs + 0.3;
    vec2 sB = textureLod(uNrm1, rest / uL1, 0.0).xy + textureLod(uNrm2, rest / uL2, LODJ).xy;   /* slope of the large wave */
    float qR = max(breakH(uDisp1, uDisp2, rest, uL1, uL2) / hsB, 0.0);
    vec2 gq = qR > 0.0 ? sB / hsB : vec2(0.0);
    vec2 gL = uBreak * (0.25 * uHs + 0.2) * BRK_GAIN * breakAmp(uBreakM, rest / uL1) * breakPhiD(qR) * gq;   /* ∇lam */
    h00 += wdL.x * gL.x; h01 += wdL.x * gL.y; h10 += wdL.y * gL.x; h11 += wdL.y * gL.y;
    zc = -0.25 * (qR * gL + lam * gq);
  }
  float Jn = h00 * h11 - h01 * h10;
  vec3 N = normalize(vec3(-(h11 * (sx + zc.x) - h10 * (sz + zc.y)), max(Jn, 0.15), -(h00 * (sz + zc.y) - h01 * (sx + zc.x))));

  vec3 V = uCam - vWorld;
  float dist = length(V);
  V /= dist;


  /* Ripples: normal from the analytic gradient of the ripple height; no derivatives and no textures — the branch is safe */
  vec2 ripOff = vec2(0.0);   /* foam shift by ripples, m */
  float ripVar = 0.0;        /* variance of the shown ripple slope */
  float ripJ = 1.0;          /* surface compression by ripples: below 1 — foam is denser */
  if (uRipple > 0.0){
    vec3 orbR;
    float visR;
    vec2 gR = rippleG(qB, fpR, orbR, visR);   /* ripples, like the foam pattern, without lip stretch */
    /* One normal for the glint and for the sky reflection: the same facets give both sun sparkles and sky play.
       Normals with different ripples gave sparkles only in the sun path, and the rest of the water looked satin-matte. */
    /* The ripple height lives in rest coordinates, so its slope reaches the drawn surface through the same Jacobian as
       the FFT slopes (the adjugate of H in N above): where a wave stretches the surface (back slope, trough) ripples are
       longer and flatter, where it compresses it (crest) — shorter and steeper. Added to the FFT slopes in rest
       coordinates they stretched into streaks along the wind where the surface is stretched. The shown variance
       changes by the mean squared stretch of H⁻¹. */
    vec2 rS = gR * uRipAmp;
    float sxr = sx + rS.x, szr = sz + rS.y, Jr = max(J, 0.3);
    N = normalize(vec3(-(h11 * (sxr + zc.x) - h10 * (szr + zc.y)), max(Jn, 0.15), -(h00 * (szr + zc.y) - h01 * (sxr + zc.x))));
    ripVar = uRipAmp * uRipAmp * visR * ((1.0 - a) * (1.0 - a) + (1.0 - b) * (1.0 - b) + 2.0 * c * c) / (2.0 * Jr * Jr);
    /* Foam rocks on the ripples: Gerstner orbital displacement (orbit radius equals ripple height), surface
       compression J = 1 + div displacement, within 0.5–2 (steep ripples at slider 1 would compress stronger).
       The displacement oscillates around zero and is centimetres: foam does not drift away, it moves
       back and forth in time with the running ripples and is denser on their crests. The levels fade with pixel size
       (in rippleG): far away there are no ripples on the foam. */
    ripOff = 0.06 * uRipple * orbR.xy;
    ripJ = clamp(1.0 - 0.06 * uRipple * orbR.z, 0.5, 2.0);
  }

  /* Sun glint roughness α² — variance of slopes of waves that are not visible as facets in this pixel:
     - FFT waves shorter than a pixel (lostF, from the spectrum: spectrum.js);
     - what the ripples did not show: the Cox–Munk leftover uRipR (σ² = 0.003 + 0.00512·U minus FFT waves) less
       the shown ripples ripVar — ripple levels fade with pixel size, and their variance goes here.
       Up close all ripples are shown — the lobe is narrow, the glint breaks into sparkles on ripple facets; far away it goes
       into roughness — the path is wide and does not shimmer; at any distance the sum is the full variance of the sea;
     - normal spread inside the pixel (otherwise a facet whose normal changes over a pixel shimmers);
     - a small floor. */
  float lm = clamp(log2(max(fpR, 1e-4) / 0.05), 0.0, 15.0);
  int li = int(floor(lm));
  float lostF = mix(uLostVar[li], uLostVar[min(li + 1, 15)], lm - float(li));
  vec2 dQx = dFdx(qB), dQy = dFdy(qB);
  float aPx = abs(dQx.x * dQy.y - dQx.y * dQy.x);   /* area of the pixel footprint on the water, m² */
  /* Slope spread the pixel does not show: FFT waves finer than the pixel, faded ripple levels, normal spread
     inside the pixel. For a normal changing linearly across the pixel, the variance inside the pixel is spread²/12;
     by the derivatives dFdx, dFdy this is (|dN/dx|² + |dN/dy|²)/12 (fwidth adds moduli and would give up to 6 times more).
     One variance for the glint (alpha2) and for the sky reflection (varU). */
  vec2 dNx = dFdx(N.xz), dNy = dFdy(N.xz);
  float varU = lostF + max(uRipR - ripVar, 0.0) + (dot(dNx, dNx) + dot(dNy, dNy)) / 12.0;
  float alpha2 = clamp(varU + 0.0005, 0.0005, 0.5);

  /* Implicit mip-level fetches (texture() inside foamDens) and derivatives for jacLow — here, before the view-from-below branch:
     that branch ends with a return by a varying condition, and after it derivatives at the boundary are undefined.
     Pixels that leave in that branch simply do not use these values. */

  /* Foam from the accumulated texture: born on the crest, melts behind it.
     Fetch coordinates are slightly warped by noise so the contour does not repeat texture cells. */
  float tx1 = uL1 / uFoamN;
  /* Accumulated drift D carries the pattern with the foam (foam.frag advects it frame by frame): density is taken
     at rest point rest, and the pattern — at pT = qB − D (qB — below). The contour warp is also by pT; the density
     fetch itself — at rest + wp1. Wind speed and angle enter D through the integral, not through the current U·t.
     Ripples rock the foam: both the pattern and the density fetch are taken at the point from which the orbital
     shift ripOff brought the foam (centimetres, around zero — not drift), and the density is divided by the compression ripJ. */
  /* Foam density and pattern are both at the exact rest point; how the waves and the breaking shift stretch the surface
     there is taken into account by the local frames of the pattern (foamFrame, below). A pattern point pulled toward the
     unshifted position by a per-vertex weight jumped by metres where that weight changed, and stretched the pattern
     behind the crest. */
  vec2 pT = qB - ripOff - uDriftPos;
  /* Texture at zero (uTex = 0) is switched off completely: neither shape noise nor contour warp. */
  float rampU = smoothstep(0.0, 0.1, uTex);
  vec2 wp1 = vec2(0.0);
  /* the «Foam» slider boosts the displayed density; foam itself is computed without it (foam.frag). At zero there is no foam
     at all: neither density, nor white water, nor look — branches by the uniform uFoamK (derivatives are defined in them). */
  float fPers = 0.0;
  if (uFoamK > 0.0){
    if (rampU > 0.0)
      wp1 = 0.35 * tx1 * rampU * vec2(gnoise(pT / (1.3 * tx1)), gnoise(pT / (1.3 * tx1) + 7.7));
    fPers = uFoamAmt * foamDens(uFoamTex, (rest - ripOff + wp1) / uL1, tx1, fpx) / ripJ;
  }

  /* White water — only a narrow breaking zone on the front slope at the very crest (moves with the crest):
     the crest breaks slightly behind the point (against the wave direction), no farther than ~1.8 m. The trail behind the crest
     is given by accumulated foam, not by this strip. */
  vec2 wd = vec2(cos(uWindAng), sin(uWindAng));
  float stp = 0.6;   /* fetch step, m */
  /* Slope of the large wave (front, below) — before the breaking fetches: white water only on the front slope and with
     a non-zero slider; in the other pixels three fetches (5 Jacobian fetches each) are not needed. Derivatives
     of the tile coordinates — here, outside branches: at the three points they are the same as at rest (constant shift). */
  float front = 0.0;
  if (uBreak > 0.0){
    vec2 sW = n1.xy + textureLod(uNrm2, uv2, LODJ).xy;
    front = smoothstep(0.0, 0.25, dot(-sW, wd) * inversesqrt(1.0 + dot(sW, sW)));
  }
  vec2 gJx = dFdx(rest / uL1), gJy = dFdy(rest / uL1);
  float ww = 0.0;
  /* White water is at most uBreak·front; below 0.0401 it is invisible: the foam look (foamLook) at such density is 0
     exactly, and the age does not change with it (2·0.0401 < 0.7·uAgeK). Fetches — only above the threshold; distant points —
     only if they can raise the maximum. */
  if (uFoamK > 0.0 && uBreak * front > 0.0401){
    ww = 0.9 * breakAt(rest - wd * stp, fpx, gJx, gJy);
    if (ww < 0.65) ww = max(ww, 0.65 * breakAt(rest - wd * 2.0 * stp, fpx, gJx, gJy));
    if (ww < 0.4) ww = max(ww, 0.4 * breakAt(rest - wd * 3.0 * stp, fpx, gJx, gJy));
  }

  /* Which side of the surface the pixel sees is decided by the medium where the view ray starts
     (rayStartsUnder, common/waterline.glsl): under water — from below, in air — from above. Triangle rotation
     does not decide: a wave fold or the back of the lip is seen by a camera in air from air too.
     From below: in the cone overhead the sky is seen through the surface, outside the cone — total internal reflection of the
     water body. Foam from below — dark spots. Instead of fog — the water body. The branch depends on a varying: textureLod only. */
  bool fromBelow = rayStartsUnder(-V);
  if (fromBelow){
    vec3 I = -V;                                  /* from the camera to the surface */
    vec3 Nd = -N;                                 /* normal toward the camera */
    vec3 body = underColor(reflect(I, Nd), S);
    vec3 Tr = refract(I, Nd, 1.33);               /* from water to air; zero vector — total reflection */
    vec3 cU = body;
    if (dot(Tr, Tr) > 1e-4){
      float xu = 1.0 - clamp(dot(Tr, N), 0.0, 1.0), xu2 = xu * xu;
      float Fu = 0.02 + 0.98 * xu2 * xu2 * xu;
      cU = mix(skyCol(normalize(vec3(Tr.x, max(Tr.y, 0.01), Tr.z)), S), body, Fu);
    }
    cU *= 1.0 - 0.55 * clamp(uFoamAmt * textureLod(uFoamTex, rest / uL1, 0.0).r, 0.0, 1.0);
    frag = vec4(tone(underFog(cU, I, dist, S)), 1.0);
    return;
  }
  float nv = dot(N, V);
  if (nv < 0.02) N = normalize(N + V * (0.02 - nv));


  /* Water body and floor. Water model — common/lighting.glsl: absorption and scattering of the Jerlov type of the selected sea,
     from them image attenuation cT, water body reflectance R_rs and diffuse attenuation. Particle amount varies
     by sea with slow "water mass" noise (patches ~180, ~48 and ~9 m), which moves with the current. */
  vec3 T = refract(-V, N, 0.75);
  float depthHere = 1000.0;
  float hN = clamp(vWorld.y / (0.5 * uHs + 0.3), -1.0, 1.0) * 0.5 + 0.5;
  /* For waters without particle scattering (type I, b_p = 0: uMassOn = 0) patches change nothing — the noise is not computed. */
  float massT = 0.5;   /* water patches: 0 — more particles, 1 — fewer */
  if (uMassOn > 0.5){
    vec2 xM = rest - uDriftPos;
    float massN = (0.5 + 0.7 * gnoise(xM / 180.0 + vec2(3.1, 7.7))
                 + 0.6 * (0.5 + 0.7 * gnoise(xM / 48.0 + vec2(11.3, 1.9)))
                 + 0.3 * (0.5 + 0.7 * gnoise(xM / 9.0 + vec2(5.3, 17.1))) * (1.0 - smoothstep(0.12, 0.35, fpx / 9.0))) / 1.9;
    float mass = (massN - 0.5) * 1.35;
    massT = mass / (abs(mass) + 0.55) * 0.5 + 0.5;
  }
  vec3 cT = waterCt(massT);
  /* Deep water body radiance — what is seen in water without floor and without crest see-through: r_rs of this water × irradiance
     of a horizontal plane (sun by S.y and sky). Not by the facet tilt N·S: light from the water body is scattered at depths
     of metres and tens of metres and entered through the whole surface around, while r_rs (QAA, Lee) is referenced to horizontal
     irradiance. The facet sets only the direction of the refracted ray T and the transmittance 1 − F. Irradiance by N·S
     coloured the water body like a matte object — the slope toward the sun lighter — and that ripple damped the ripple of the sky reflection: the water
     up close looked matte. The «Light in water» slider — a multiplier of the sun part. */
  vec3 Linf = waterLinf(T, vec3(0.0, 1.0, 0.0), S, massT, uScatK);
  vec3 under = Linf;
  /* Floor above the surface (the floor is at -35 m and below, so practically never): the point is treated as water without
     a visible floor. No discard: a discard in the shader may make the driver test depth after the shader. */
  float hFloor = (uBottom > 0.5) ? vWorld.y - vFloorY : 0.0;
  if (hFloor > 0.0){
    depthHere = hFloor;
    float ty = max(-T.y, 0.1);
    float len = depthHere / ty;
    /* pixel size on the floor — by the first path estimate: fine tile scales of the floor fade with it */
    float fpF = fpx * (1.0 + len / dist);
    /* two search steps (beyond 400 m — one): the floor point shift against the exact one is centimetres, while waves shift
       its image by decimetres; at relief edges up to 32 steps, p99 — 0 (numpy) */
    int nSteps = dist > 400.0 ? 1 : 2;
    for (int i = 0; i < 2; i++){
      if (i >= nSteps) break;
      vec3 q = vWorld + T * len;
      len = (vWorld.y - floorHc(q.xz, fpF)) / ty;
    }
    vec3 p = vWorld + T * len;
    FloorPt fP = floorAt(p.xz, fpF);
    p.y = fP.h;
    len = length(p - vWorld);
    float wFar = smoothstep(150.0, 400.0, dist);
    vec3 fc;
    if (wFar >= 1.0) fc = floorColorFar(p, S);
    else {
      fc = floorColor(fP, p.xz, S, t, fpx * (1.0 + len / dist), FLOOR_BLUR_K * len, true);
      if (wFar > 0.0) fc = mix(fc, floorColorFar(p, S), wFar);
    }
    /* the floor image is attenuated along the path, scattered light of the water body grows with the path — as in underFog from below */
    vec3 trF = exp(-cT * len);
    under = fc * trF + Linf * (1.0 - trF);
  }

  /* Crest thickness for scattering: how much the point is above the water around it — its height minus the height averaged over
     ~5 m (mip levels of displacement); largest at the edge, zero on a gentle swell, below zero in a trough. A breaking
     edge is the thinnest water: the lip shift lam in fractions of its largest shift raises the thickness to it. */
  float crestRel = 0.0;
  {
    float lS1 = log2(max(fpx / tC1, 1.0)), lS2 = log2(max(fpx / tC2, 1.0));
    crestRel = textureLod(uDisp1, uv1, lS1).y - textureLod(uDisp1, uv1, max(lS1, log2(5.0 / tC1))).y
             + textureLod(uDisp2, uv2, lS2).y - textureLod(uDisp2, uv2, max(lS2, log2(5.0 / tC2))).y;
  }
  float cN = crestRel / 0.8;
  float cP = 0.5 * (cN + sqrt(cN * cN + 0.0225));
  float thinP = cP / (cP + 0.7);
  if (uBreak > 0.0) thinP = max(thinP, clamp(lam / (0.25 * uHs + 0.2), 0.0, 1.0));

  /* Subsurface scattering through the crest (light entered the back slope and came out to the eye) — three multipliers:
     entry — the outer normal of the back slope −N: cosIn = −N·S (zero on a front-lit slope), minus the
     reflection by exact Fresnel; exit — the phase function of the water body (Henyey–Greenstein, g = 0.62, normalised to the
     peak) by the angle between view and sun, without the normal; thickness thinP — light path 0.6–3 m with refraction of
     the view and colour exp(−μ·path), μ — diffuse attenuation of this water (waterMuD): a thin edge is lighter. */
  /* «Light in water» 0 — no scattering; at cosIn = 0 (the slope is lit from the front: with sun from ~20° almost everywhere) the contribution
     is 0 exactly. Both checks are before the computation. */
  float cosIn = (uScatK > 0.0) ? clamp(-dot(N, S), 0.0, 1.0) : 0.0;
  if (cosIn > 0.0){
    float Tin;   /* transmittance from air into water: 1 − exact unpolarised Fresnel, η = 1/1.33 */
    {
      float ct = sqrt(max(1.0 - 0.5653 * (1.0 - cosIn * cosIn), 0.0));
      float rs = (0.7519 * cosIn - ct) / max(0.7519 * cosIn + ct, 1e-5);
      float rp = (0.7519 * ct - cosIn) / max(0.7519 * ct + cosIn, 1e-5);
      Tin = 1.0 - 0.5 * (rs * rs + rp * rp);
    }
    float hgR = 0.1444 / max(1.3844 - 1.24 * clamp(dot(-V, S), -1.0, 1.0), 1e-4);   /* (1−g)² / (1 + g² − 2g·cos) */
    float fwd = hgR * sqrt(hgR);
    float NoVs = clamp(dot(N, V), 0.0, 1.0);
    float cosTs = sqrt(max(1.0 - 0.5653 * (1.0 - NoVs * NoVs), 0.0));   /* 0.5653 = (1/1.33)² */
    float lipD = mix(3.0, 0.6, thinP) / max(cosTs, 0.1);
    vec3 Tvol = exp(-waterMuD(massT) * lipD);
    float sssI = fwd * cosIn * Tin * thinP * (0.25 + 0.9 * hN) * 1.7;
    under += Tvol * sunColor(S) * smoothstep(-0.05, 0.1, S.y) * (sssI / (sssI + 1.0)) * 0.75 * 0.5 * uScatK;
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
  float sigV = sqrt(0.5 * varU);
  float cosv = clamp(dot(N, V), 0.0, 1.0);
  float F = 0.02 + 0.98 * pow(1.0 - cosv, 5.0 * exp(-2.69 * sigV)) / (1.0 + 22.7 * sigV * sqrt(sigV));
  /* the sun disc is removed from the reflection: sun on water gives the GGX glint below, with roughness alpha2.
     A ray reflected below the horizon meets the water again (as Bruneton et al. say: otherwise at grazing
     view there is extra light): it reflects the sky once more by Fresnel, the rest — dark water body. Formerly such a ray took
     the sky at the very horizon — the brightest — and the water looking away from the sun turned dull. */
  vec3 Lsea = waterLinf(vec3(0.0, -1.0, 0.0), vec3(0.0, 1.0, 0.0), S, WATER_T, uScatK);
  /* Four fetches always: as σ → 0 they converge to one. Switching from one fetch to four by a σ threshold gave
     a contour (up to 13 levels) where ripples fade with pixel size — visible at «Ripples» 0 near the camera. */
  float dz = 1.41421 * sigV;
  vec3 refl = vec3(0.0);
  for (int k = 0; k < 4; k++){
    vec2 z = (k < 2) ? vec2(k == 0 ? dz : -dz, 0.0) : vec2(0.0, k == 2 ? dz : -dz);
    refl += reflSky(reflect(-V, normalize(N - vec3(z.x, 0.0, z.y))), S, Lsea);
  }
  refl *= 0.25;

  vec3 col = under * (1.0 - F) + refl * F;

  /* Sun glint: GGX lobe, Smith visibility, Schlick Fresnel. Sun irradiance — sunColor, the same
     that enters the water body (waterEd) and lights foam: one light unit for the whole shader. Normal N already has ripples,
     roughness alpha2 — only what ripples and waves do not show in the pixel. */
  float NoL = dot(N, S), NoVg = max(dot(N, V), 1e-3);
  if (NoL > 0.0 && S.y > -0.05){
    vec3 Hs = normalize(S + V);
    float NoH = max(dot(N, Hs), 0.0), VoH = max(dot(V, Hs), 0.0);
    /* Rearrangements for FP16 (and more accurate in FP32): s2 = |N×H|² instead of 1 − NoH² (no subtracting close numbers),
       D = r²/(π·α²) with r = α²/dg ≤ 1 (dg² at α² ~ 5·10⁻⁴ would go denormal, the reciprocal to Inf). */
    vec3 nxh = cross(N, Hs);
    mediump float s2 = dot(nxh, nxh);
    mediump float dg = alpha2 * (1.0 - s2) + s2;
    mediump float rD = alpha2 / dg;
    float Dg = rD * rD / (3.14159265 * alpha2);
    /* Sparkles: the lobe share of invisible waves (varU) at the band slightly finer than a pixel is replaced by point counting; where
       the lobe is set only by the sun disc size (floor 0.0005), the waves are drawn by ripples and there is no count. */
    /* Sparkles — reflection of direct sun: clouds and fog hide it, and sparkles fade with it; slider 0,
       full cloud cover or fog from 0.5 — no count at all (uniform conditions). */
    if (uGlint > 0.0 && uStorm < 1.0 && uFog < 0.5 && Dg > 1e-3){
      float sideP = sqrt(aPx);
      float nOct = max(log2(2.2 * sideP / 0.017), 1.0);
      float sigC = varU / nOct;
      float sG = uGlint * varU / (varU + 0.0005) / nOct * (1.0 - uStorm) * (1.0 - smoothstep(0.0, 0.5, uFog));
      /* Sparkle probability — by the Gaussian slope distribution of the same variance (sea slopes by Cox–Munk are
         nearly Gaussian), not by GGX: GGX has heavy tails, and rare sparkles fell all over the water outside the path. */
      float pG = exp(-s2 / (max(1.0 - s2, 1e-4) * alpha2)) / (3.14159265 * alpha2);   /* slope density p(ζ) */
      float lamG = 2.4 * pG * sigC;
      /* The count is only a multiplier of the GGX lobe: mean count/λ = 1, and the mean brightness at any lobe point is the same
         as of the smooth glint. The former replacement of the lobe by a Gaussian (p(ζ)/cos⁴θh) cut off the outer part of the GGX lobe
         by the sparkle share — dark spots and rings ran along wave slopes in the sun path. */
      /* At λ < 10⁻³ — smooth lobe, no count: rare single sparkles far from the sun path read as noise
         across the full frame width (threshold 10⁻³ removes ~80 % of them, sparkles in the path stay), and at very small λ a count of 0
         between sparkles made the path halo 3–5 levels darker than smooth GGX. Mean brightness is the same. */
      float cntR = (sG > 0.0 && lamG >= 1e-3 && lamG < 50.0) ? glintCount(qB - ripOff, sideP, lamG) / lamG : 1.0;
      Dg *= mix(1.0, cntR, sG);
    }
    mediump float Vg = 0.5 / (NoL * sqrt(NoVg * NoVg * (1.0 - alpha2) + alpha2) + NoVg * sqrt(NoL * NoL * (1.0 - alpha2) + alpha2));
    mediump float xF = clamp(1.0 - VoH, 0.0, 1.0), xF2 = xF * xF;   /* x⁵ by multiplications: pow of a negative (VoH > 1 from rounding) — NaN */
    mediump float Fs = 0.02 + 0.98 * xF2 * xF2 * xF;
    mediump vec3 Esun = sunDir(S) * sunFogK(S) * smoothstep(-0.05, 0.1, S.y);   /* direct beam, like the disc in the sky: clouds and fog */
    /* glint capped at 6·10⁴ before adding (tone() saturates from ~7): in FP16 a sparkle 1/λ would give Inf, and Inf − Inf — NaN */
    col += Esun * min(Dg * Vg * Fs * NoL, 6e4);
  }

  /* White water slides down the front slope (breaking fetches ww and slope front — above, before the view-from-below branch).
     Slope — by the large wave: the coarse cascade in full, the fine one from level LODJ (details larger than ~12 m), no ripples.
     By the full normal, fine waves and ripples running at their own speed would cut spots out of the strip,
     and its edge would twitch. */
  float wwF = uBreak * front * ww;                       /* white water strip without the ragged edge */
  /* Local frames of the foam pattern. The pattern is laid out in rest coordinates (pT: it moves with the water), but the
     wave displacement stretches the surface against them (back slope, trough: up to 1.5–3 times along the wave) and
     compresses it on a crest, where a near-vertical breaking front adds its height: fibres, lace and bubbles stretched
     into streaks. The pattern coordinates are split into cells of FOAM_CELL; in each the pattern is evaluated in its
     own frame q = c + S·(pT − c) with S = foamFrame at the cell centre c, so a metre of the pattern is a metre of
     surface; the four neighbouring cells are blended with smooth weights (a single cell over 70 % of each axis). The
     coverage (density) stays in rest coordinates: a stretched surface stretches a foam patch too. With S = I every
     cell gives the same pT. Only where white water or foam with texture is drawn. */
  vec2 fq[4], fw[4];
  float fwt[4], ffp[4];
  for (int k = 0; k < 4; k++){ fq[k] = pT; fw[k] = vec2(0.0); fwt[k] = 0.0; ffp[k] = fpx; }
  fwt[0] = 1.0;
  float fpxP = fpx;   /* pixel footprint on the pattern (weighted over the cells) */
  int kMax = 0;       /* the cell with the largest weight: the near-camera raft */
  if (uFoamK > 0.0 && (wwF > 0.0 || (rampU > 0.0 && fPers > 1e-3))){
    vec2 cg = pT / FOAM_CELL - 0.5, ci = floor(cg), sw = smoothstep(0.3, 0.7, cg - ci);
    float wBest = 0.0;
    fpxP = 0.0;
    for (int k = 0; k < 4; k++){
      vec2 o = vec2(float(k & 1), float(k >> 1));
      float w = mix(1.0 - sw.x, sw.x, o.x) * mix(1.0 - sw.y, sw.y, o.y);
      fwt[k] = w;
      if (w <= 0.0) continue;
      vec2 cc = (ci + o + 0.5) * FOAM_CELL;
      float sm;
      mat2 Sf = foamFrame(cc + uDriftPos, sm);
      fq[k] = cc + Sf * (pT - cc);
      ffp[k] = fpx * sm;
      fpxP += w * ffp[k];
      if (w > wBest){ wBest = w; kMax = k; }
    }
  }

  /* Ragged front edge: at the crest white water is solid, toward the front edge of the strip (where ww is smaller) it tears
     into tongues running down the slope. The threshold is shifted by gradient noise in the pattern coordinates (local
     frames), swirl-warped (foamWarp) and stretched 1.5× along the wave (a tongue ~0.4 m wide and ~0.6 m long, the second
     level half as fine). The former 4× stretch without the warp was tuned when crest compression shortened the tongues
     in rest coordinates; at the true surface scale it lined them up into an even comb of streaks. The pattern
     is fixed in the water, like foam, and the strip moves with the crest. The levels fade with pixel size: far away the edge
     is the former, smooth one. The strip is no wider than before: tongues only cut white water out, not add it. */
  float whiteWater = 0.0;
  if (wwF > 0.0){   /* tongue noise — only where white water exists */
    float nT = 0.0, wT1 = 0.0;
    for (int k = 0; k < 4; k++){
      if (fwt[k] <= 0.0) continue;
      vec2 fT = foamWarp(fq[k], wd);
      vec2 qT = vec2(fT.x * (1.15 / 1.5), fT.y);   /* foamWarp stretches 1.15 along the wave: replaced by 1.5 */
      float a1 = 1.0 - smoothstep(0.12, 0.35, ffp[k] / 0.4), a2 = 1.0 - smoothstep(0.12, 0.35, ffp[k] / 0.2);
      float n = 0.0;
      if (a1 > 0.0) n += a1 * gnoise(qT / 0.4 + vec2(4.3, 8.1));
      if (a2 > 0.0) n += 0.5 * a2 * gnoise(qT / 0.2 + vec2(1.9, 3.7));
      nT += fwt[k] * n;
      wT1 += fwt[k] * a1;
    }
    whiteWater = wwF * mix(1.0, smoothstep(0.25, 0.55, ww + 0.6 * nT), wT1);
  }

  /* Foam density -> look: dense white core on the crest, around it a translucent veil of fibres */
  float thick = clamp(fPers - 1.0, 0.0, 3.0) / 3.0;      /* foam excess at the breaking point */
  float dens = max(min(fPers, 1.0), whiteWater);
  float age = 1.0 - smoothstep(0.7 * uAgeK, 1.6 * uAgeK, max(fPers, whiteWater * 2.0));   /* 0 fresh, 1 melting */
  /* pattern — in the local frames fq of the pattern coordinates pT (above) */
  /* Three tiers by pixel size on the pattern fpxP, with smooth transitions:
     far (from ~0.5 m) — coverage share only, even matte whiteness, no noise;
     middle (~1–50 cm) — fibres and ragged edges, clumps, lace holes in melting foam;
     near (up to ~1–2 cm) — bubbles: a raft of fine bubbles in fresh foam, burst ones in melting foam, glints on domes. */
  float wTex = 1.0 - smoothstep(0.3, 0.6, fpxP);           /* weight of the middle and near tiers */
  float wT = wTex * rampU;                                /* the same with texture strength: at uTex = 0 noise is off */
  vec3 fl = vec3(0.0, 1.0, 0.5);
  float foam = 0.0;
  /* The foam look is computed only where there is foam; foamLook noise — only in the middle and near tiers.
     foamLook uses no derivatives, so the branch is safe; fl.y and fl.z go further only into terms
     that are multiplied by foam (or by sh, which is zero at sea depth ~35 m). */
  if (dens > 1e-3){
    fl = vec3(smoothstep(0.18, 0.80, dens), 1.0, 0.5);    /* far tier: coverage share by density from mip */
    /* at density up to 0.0401 the foam look foamLook is 0 exactly (checked in numpy): no noise needed; fl.y and fl.z
       go further only into surf foam (with the floor) */
    if (wT > 0.0 && (dens > 0.0401 || uBottom > 0.5)){
      vec3 flL = vec3(0.0);
      for (int k = 0; k < 4; k++){
        if (fwt[k] <= 0.0) continue;
        fw[k] = foamWarp(fq[k], wd);
        flL += fwt[k] * foamLook(fq[k], fw[k], dens, ffp[k]);
      }
      fl = mix(fl, flL, wT);
    }
    foam = clamp(fl.x * uFoamK, 0.0, 1.0);
  }

  /* Texture inside foam (slider uTex, 0 = even matte foam): fresh foam on the crest is almost even white;
     as it melts behind the crest, clumps appear, lace holes open, burst bubbles
     leave round bluish gaps with a thin light wall. Up close fresh foam is a raft of fine
     bubbles with weak sun glints on the domes. Every term — in the local frames, blended. */
  float foamShade = 1.0;
  vec3 foamTint = vec3(1.0);
  float glint = 0.0;
  if (uTex > 0.0 && foam > 0.0 && wTex > 0.0){
    float wC = 0.0;
    vec3 hc = vec3(0.0);
    for (int k = 0; k < 4; k++){
      if (fwt[k] <= 0.0) continue;
      float wCk;
      hc += fwt[k] * foamClumpsD(fw[k], ffp[k], wCk);
      wC += fwt[k] * wCk;
    }
    /* clump gradient in world axes: dq/dp of foamWarp (stretch along the wind; swirls not included) */
    vec2 gW = vec2(hc.y * wd.x / 1.15 - hc.z * wd.y, hc.y * wd.y / 1.15 + hc.z * wd.x);
    float k = uTex * wTex * wC * mix(0.25, 1.0, age);        /* fresh foam — weak texture */
    float side = clamp(-dot(gW, normalize(S.xz + 1e-4)) * 0.12, -1.0, 1.0);   /* bump slope toward the sun is lighter */
    /* Lace: in melting foam holes open by their own, almost isotropic static pattern
       (stretch 1.1 along the wind; two levels of gradient noise, ~1.25 m and ~0.5 m, with their own grain) —
       not by the stretched fibres, otherwise the holes line up like a comb. The threshold grows with age
       and with falling density; soft edge. In fresh foam (age 0) there are no holes. The levels fade with pixel size. */
    if (age > 0.0 && uHoleOn > 0.0){   /* fresh foam and «Foam breakup» 0 have no lace */
      float nL = 0.0;
      for (int j = 0; j < 4; j++){
        if (fwt[j] <= 0.0) continue;
        vec2 qL = vec2(dot(fq[j], wd) / 1.1, dot(fq[j], vec2(-wd.y, wd.x)));
        float wL1 = 1.0 - smoothstep(0.12, 0.35, 0.8 * ffp[j]), wL2 = 1.0 - smoothstep(0.12, 0.35, 2.0 * ffp[j]);
        float n = 0.0;
        if (wL1 > 0.0) n += 0.65 * wL1 * gnoise(qL * 0.8 + vec2(13.7, 4.1));
        if (wL2 > 0.0) n += 0.35 * wL2 * gnoise(qL * 2.0 + vec2(2.9, 21.3));
        nL += fwt[j] * n;
      }
      float tL = clamp(0.5 + 1.1 * nL, 0.0, 1.0);
      float holeTh = age * (0.2 + 0.35 * (1.0 - min(dens, 1.0))) * uLaceK;
      float lace = (1.0 - smoothstep(holeTh - 0.08, holeTh + 0.04, tL)) * smoothstep(0.0, 0.15, age);
      foam *= 1.0 - uTex * wTex * lace * uHoleOn;
    }
    /* Strength of burst bubbles — without the clump weight wC: holes and walls fade in the distance together, by their own layer.
       Age enters once: in fresh foam bubbles are weaker (a quarter of the strength), in melting foam — full strength.
       The threshold by coverage foam (before holes) cuts off only the thinnest veil. Bubbles: the same current and
       swirls as the fibres; the 1.15 stretch along the wind is removed — sizes in metres. */
    float kb = uTex * mix(0.25, 1.0, age) * smoothstep(0.08, 0.3, foam);
    vec2 bb = vec2(0.0);   /* at kb = 0 bubbles enter with weight 0 */
    if (kb > 0.0){
      for (int j = 0; j < 4; j++){
        if (fwt[j] <= 0.0) continue;
        bb += fwt[j] * bubbles(fw[j] * vec2(1.15, 1.0), ffp[j]);
      }
    }
    foamShade = 1.0 + k * (0.2 * side + 0.14 * (hc.x - 0.5)) + 0.20 * kb * bb.y * uHoleOn;   /* light bubble wall: with holes, at «Foam breakup» 0 it is absent */
    foamTint = mix(vec3(1.0), vec3(0.84, 0.92, 0.97), kb * bb.x * 0.8 * uHoleOn);   /* bluish holes */
    foam *= 1.0 - kb * bb.x * uHoleOn;                       /* burst bubbles: soft round holes */
    /* raft of fine bubbles of fresh foam and glints — only in the near tier (cells 4–9 mm are visible at fpx < ~3 mm);
       in the cell with the largest weight */
    if (fpxP < 0.0032){
      vec3 Hw = normalize(S + V);
      vec3 Hl = vec3(dot(Hw.xz, wd), Hw.y, dot(Hw.xz, vec2(-wd.y, wd.x)));
      float wR = uTex * (1.0 - age) * smoothstep(0.3, 0.7, foam);
      vec2 rf = vec2(0.0);
      if (wR > 0.0){
        for (int j = 0; j < 4; j++) if (j == kMax) rf = raft(fw[j] * vec2(1.15, 1.0), ffp[j], Hl);
      }
      foamShade += wR * rf.x;
      glint = wR * rf.y;
    }
  }

  float alpha = 1.0;
  if (uBottom > 0.5){
    float sh = 1.0 - smoothstep(0.0, 1.0, depthHere);
    if (sh > 0.0){   /* surf foam — only over shoals (depth less than 1 m) */
      float wv = 0.5 + 0.5 * sin(depthHere * 8.0 - t * 1.5 + vnoise(rest * 0.6) * 6.0);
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
    vec2 hzD = -normalize(S.xz + 1e-4);
    vec3 lightF = sunColor(S) * 0.55 * wrapL * smoothstep(-0.05, 0.1, S.y)
                + skyCol(vec3(hzD.x, 0.0, hzD.y), S) * 0.6;
    vec3 foamCol = alb * lightF * mix(1.0, fl.y, uTex) * (1.0 + 0.12 * thick) * foamShade * foamTint
                 + sunColor(S) * 0.15 * glint;                /* weak glint on bubble domes (near tier) */
    col = mix(col, foamCol, foam);
  }

  /* Sea spray haze: denser above foam and crests, plus a layer near the surface along the ray */
  if (uMist > 0.0){   /* slider 0 or wind up to 12 m/s — no haze */
    col = mix(col, mistColor(S), uMist * clamp(fPers * 1.2, 0.0, 1.0) * 0.5);   /* denser haze above the breaking point */
    /* the layer follows the water, not the mean level: the height above the water goes linearly from the camera's height
       above the water under it to 0 at this point. Counted from y = 0, a trough sat in the densest haze and a high crest
       above it (troughs whitish, crests dark blue); counted from this point alone, a wave above the camera got surface
       density along the whole ray and turned white. */
    col = applyMist(col, uCamAbove, 0.0, dist, S);
  }

  /* Clear-air haze and fog */
  /* Haze colour — the sky at the horizon in the view direction. The former formula normalize(vec3(-V.x, 0.02, -V.z))
     at the nadir (the horizontal part of the view tends to zero) lifted the direction to the zenith and rotated it
     in a circle, passing through the sun: a small bright wedge (the sun disc in the haze colour) and a dark spot (zenith)
     right under the camera. Now the direction is the horizon at a constant angle ~1° toward the view, and at the nadir
     the colour passes smoothly to the horizon without azimuth (across the sun, without sun glint). */
  vec2 hzV = -V.xz;
  float lhV = length(hzV);
  vec2 sAz = normalize(S.xz + 1e-4);
  vec3 hazeC = skyCol(vec3(-sAz.y, 0.0, sAz.x), S);
  if (lhV > 1e-5) hazeC = mix(hazeC, skyCol(normalize(vec3(hzV.x / lhV, 0.02, hzV.y / lhV)), S), smoothstep(0.05, 0.25, lhV));
  col = applyFog(col, hazeC, dist, S);

  frag = vec4(tone(col), alpha);
}
