uniform sampler2D uAux1, uAux2, uAux3;   /* λJxz (R) and height (G) of the cascades */
uniform sampler2D uFoamTex;   /* uNrm1…uNrm3, uL1 are declared in LIGHTING */
uniform sampler2D uJac;   /* components of the smoothed Jacobian (A, B, C) on the coarse cascade tile */
/* Gradient noise of the foam pattern with its gradient: as fnoiseL (common/plankton.glsl). The octaves are rotated and scaled against each other,
   so the sum does not repeat. Ripples have tiles of their own (rippleG). */
vec3 fnoiseDL(vec2 p, float l){
  vec3 t = textureLod(uNoiseT, p / 64.0, max(l, 0.0)).rgb - 0.5;
  return vec3(2.0 * t.x, 6.0 * t.yz);
}
/* Per-frame constants from JS (scene/celestial.js, scene/env.js): the direct beam of the light (with clouds); the sky at the horizon
   opposite the light; the body of average water seen straight down. uSunW — strength of the light, 0 where the sun gives way to the moon */
uniform vec3 uSunB, uSkyAnti, uLsea;
uniform float uSunW;
/* The number 4 the compiler does not know: main takes it from the side of the noise tile, 512 texels (js/scene/programs.js). A loop with a known bound, also one from a uniform, is written out
   as many times, and the machine code of the shader was 1.7 times longer. If the side of the tile changes, the shift in main changes with it */
int FOUR = 4;
uniform float uCamAbove;   /* camera height above the water under it, m (probe, ≥ 0): the near end of the haze layer */
/* The view from below and the patches of the plankton are compiled only into the full program (js/scene/programs.js): switched off by a uniform, the
   plankton still cost 1.0–1.5 ms per frame at 2880×1620 */
const bool WATER_FULL = true;
uniform float uBio;       /* glow of the plankton at night, 0 — none */
uniform vec3 uBioC, uBioD;   /* its colour from under the surface and from the depth of the cloud */
uniform vec3 uBioS;       /* sparks: share of the skin of the water where the wind shear reaches the threshold; brightness of one; share of the light in large sparks */
uniform vec3 uBioT;       /* powers that turn the foam into the flash and the bubbles into the trail; 1 / foam of a fresh breaker */
uniform float uFoamK, uHs, uJT, uBreak, uTex;   /* uTex: the «Foam texture» slider; uJT — foam birth Jacobian threshold (downwind) */
uniform float uFoamAmt;   /* the «Foam» slider: gain on the displayed density, 1 — default, 0 — no foam */
/* Ripples of the frame (js/scene/ripples.js): layers — two bands of length × two directions of travel; uRipL — direction (x, z) and 1/side of the tile, 1/m */
uniform sampler2DArray uRipM;
uniform vec4 uRipL[4];
uniform float uAniso;    /* limit of the anisotropic filter, 1 — none */
uniform float uLostK;    /* FFT waves: footprint for uLostVar in shares of its long side (render.js) */
/* Glints: drift D in level-0 cells (D / GLINT_CELL) and time × GLINT_HZ — integer and fractional parts, from JS */
uniform ivec2 uGlintDi;
uniform vec2 uGlintDf;
uniform int uGlintTi;
uniform float uGlintTf;
uniform float uAgeK, uLaceK, uHoleOn;   /* the «Foam breakup» slider: multipliers of the age and lace thresholds, switch for gaps */
uniform vec2 uWindD;    /* direction of the wind */
uniform vec4 uOver;     /* 1 / (half of Hs + 0.3 m); 1 / (0.25 of Hs of the wind waves + 0.2 m); 1 / (0.96 of the radius of the mesh); 1 / (2 − uGlow.y): divisions of the frame, not of the pixel */
uniform float uFoamN;   /* side of the foam texture (FOAM_N) */
uniform vec2 uGlow;      /* crest glow: strength (0 — off); height it starts from: 0 — mean level, 1 — half of Hs, −1 — trough */
uniform vec4 uBub;       /* bubbles: backscattering of a fresh cloud, 1/m; depth of the lower layer, m; stretch along the wind; unevenness */
uniform float uPixAng;   /* angle of one pixel at the frame centre, rad: 2·tan(fov/2) / H */
uniform float uWire;   /* 1 — wire mode */
/* Objects of the host seen through the surface and in it. uShaft then holds their pictures (scene/objpack.frag): panel 0 — for the refracted ray, 1 — for the reflected one; their cameras */
uniform float uObjOn;
uniform mat4 uVPa, uVPb;
uniform vec3 uEyeB;
uniform float uRipple;   /* ripple strength: slider × wind dependence; 0 — no ripples */
uniform vec3 uCam;
uniform float uRipR;     /* leftover slope variance by Cox–Munk beyond FFT waves: 0.003 + 0.00512·U − FFT */
uniform float uGlint;    /* the «Sun glitter» slider: multiplier of the sparkle share in the glint lobe, 0 — no sparkles, smooth lobe */
uniform float uRipAmp;   /* slope of one ripple level: (slider)·√(uRipR / 8) */
uniform vec3 uGust;      /* gusts: shift along and across the wind, m (js/scene/world.js); contrast (gustK) */
uniform vec2 uPatPos;    /* drift for the pattern of the foam: uDriftPos with a zero near the camera (js/scene/world.js) */
uniform float uLostVar[16];   /* its part averaged by a pixel of size 0.05·2^m m (spectrum.js) */
/* Two variants of one text (js/scene/programs.js): 1 — over the screen, the place in the mesh is read from a picture of it; 0 — by the triangles of the mesh */
#define WATER_SCREEN 0
/* 1 — with the light of the lamps of a host; the chunk common/lamps.glsl then stands right here (js/scene/programs.js) */
#define WATER_LAMPS 0
#if WATER_SCREEN
vec4 vLook;                   /* metres of the reflected (xy) and of the refracted ray (zw) between which an object may be met, by the waves at the vertices (scene/mirror.frag); from > to — nowhere */
vec3 vHaze;                   /* colour of the haze: the sky at the horizon in the direction of the view (water.vert) */
float vSee;                    /* counted at the vertices (water.vert) */
vec3 vWorld;
vec2 vRest;
vec2 vLip;   /* lip horizontal shift, m (water.vert) */
float vBreak;
float vFloorY;   /* floor height under the vertex (water.vert): initial estimate of the path to the floor */
#else
in vec4 vLook;                   /* metres of the reflected (xy) and of the refracted ray (zw) between which an object may be met, by the waves at the vertices (scene/mirror.frag); from > to — nowhere */
in vec3 vHaze;                   /* colour of the haze: the sky at the horizon in the direction of the view (water.vert) */
in float vSee;                    /* counted at the vertices (water.vert) */
in vec3 vWorld;
in vec2 vRest;
in vec2 vLip;   /* lip horizontal shift, m (water.vert) */
in float vBreak;
in float vFloorY;   /* floor height under the vertex (water.vert): initial estimate of the path to the floor */
#endif
out vec4 frag;

/* Ripples: eight levels of gradient noise from 40 cm to 1.5 cm long (step 1.6), each of two fields running at ±35° to the wind and
   stretched across their travel (js/scene/ripples.js): where they cross the pattern changes all the time. Slope variance along the wind to
   that across it is ~1.35 (numpy; Cox and Munk give 1.1–1.4), one field along the wind gave 2.4.
   The ripples carry the part of the sea slopes missing from the FFT waves: the leftover uRipR of the Cox–Munk
   variance, shared equally by each level (in short waves slope variance per octave is constant — saturated Phillips
   spectrum). That is why all levels share one slope uRipAmp (from outside): centimetre levels are as steep as the
   large ones and up close give separate sparkle glints.

   ripKeep — what of the variance of a noise field is left after the filter over the pixel: m, M — short and long side of the pixel footprint, in noise
   cells. At a grazing view the footprint is a long strip; the anisotropic filter averages along it, and the waves running across the view stay. Fitted
   in numpy to the filtered noise, error ≤ 0.03.
   Both powers, 1 / ((1 + (2.488·m)^2.744) · (1 + (1.684·M)^2.528)^0.457), are ratios of polynomials here, within 0.0002 and 0.002 (numpy): a pow is two slow operations. x — numerator,
   y — denominator, for one division at the end */
vec2 ripKeep(float m, float M){
  m = min(m, 60.0); M = min(M, 60.0);
  return vec2((1.0 + 1.8538 * m) * (1.0 + M * (2.4538 + 2.1895 * M)),
              (1.0 + m * (1.8538 + m * (0.4805 + m * (19.9283 + 14.3576 * m)))) * (1.0 + M * (2.4538 + M * (2.1185 + 5.8704 * M))));
}
const float RIP_GRAIN = 0.4;   /* fading ripples are amplified: the share W of the variance is shown as W^(1 − RIP_GRAIN), or the far water turns matte (by eye) */
const float RIP_SIDE = 256.0;   /* side of a layer, texels (js/scene/ripples.js) */
/* Layer l at tile point u: near the camera, where a texel is larger than a pixel (wB), — a cubic B-spline: bilinear kinks would show in the normals */
vec3 ripLayer(int l, vec2 u, vec2 gx, vec2 gy, float wB){
  vec3 a = vec3(0.0);
  float z = float(l);
  if (wB < 1.0) a = textureGrad(uRipM, vec3(u, z), gx, gy).rgb;
  if (wB > 0.0){
    vec2 x = u * RIP_SIDE - 0.5, f = fract(x);
    x -= f;
    vec4 xc = cubicW(f.x), yc = cubicW(f.y), c = x.xxyy + vec2(-0.5, 1.5).xyxy, s = vec4(xc.xz + xc.yw, yc.xz + yc.yw), o = (c + vec4(xc.yw, yc.yw) / s) / RIP_SIDE;
    vec3 b = mix(mix(textureLod(uRipM, vec3(o.yw, z), 0.0).rgb, textureLod(uRipM, vec3(o.xw, z), 0.0).rgb, s.x),
                 mix(textureLod(uRipM, vec3(o.yz, z), 0.0).rgb, textureLod(uRipM, vec3(o.xz, z), 0.0).rgb, s.x), s.z);
    a = mix(a, b, wB);
  }
  return vec3(12.0 * (a.xy - 0.5), 2.0 * a.z - 1.0);
}
/* p — water point, dx, dy — its steps per pixel. Returns the height gradient dh/dp at level slope 1.
   vis — the shown variance (8 — all levels in full); far — the part of it read through the mip levels.
   orb — for the orbital motion of foam on ripples (like a Gerstner wave): orb.xy — horizontal displacement, height gradient / wave number, orb.z — sum of 2π·n
   (displacement divergence of a sine is −kw·h). The levels have their own weights, falling by 0.9143 from 0.76. Scale (0.06 · uRipple) — from outside. */
vec2 rippleG(vec2 p, vec2 dx, vec2 dy, out vec3 orb, out float vis, out float far){
  vec2 g = vec2(0.0);
  orb = vec3(0.0);
  vis = 0.0; far = 0.0;
  /* sides of the pixel footprint on the water, m; in noise cells they are s·1.26 times larger (the mean of the stretch 1.6 over directions) */
  float e = 0.5 * (dot(dx, dx) + dot(dy, dy)), ar = abs(dx.x * dy.y - dx.y * dy.x);
  float M = sqrt(e + sqrt(max(e * e - ar * ar, 0.0))), m = max(ar / max(M, 1e-9), M / uAniso);
  for (int b = 0; b < 2; b++){
    float s = 1.26 * (b == 0 ? 2.5 : 16.384);                    /* 1/length of the first level of the band × 1.26 */
    /* the four levels of the band, by two points of its middle */
    vec2 k1 = ripKeep(1.26 * s * m, 1.26 * s * M), k2 = ripKeep(3.24 * s * m, 3.24 * s * M);
    float K = 0.5 * (k1.x * k2.y + k2.x * k1.y) / (k1.y * k2.y);
    float wT = smoothstep(0.01, 0.04, K);
    if (wT <= 0.0) break;                                        /* the finer band is even less visible */
    float wA = wT * pow(K, -0.5 * RIP_GRAIN), af = b == 0 ? 0.76 : 0.531, wB = 0.0;
    for (int l = 2 * b; l < 2 * b + 2; l++){
      vec4 L = uRipL[l];
      mat2 A = mat2(L.x, -L.y, L.y, L.x) * L.z;                   /* world → tile: x along the travel, y across it */
      wB = 1.0 - smoothstep(0.5, 1.0, M * L.z * RIP_SIDE);
      vec3 t = ripLayer(l, A * p, A * dx, A * dy, wB);
      vec2 gl = wA * (L.xy * t.x + vec2(-L.y, L.x) * t.y);
      g += gl;
      orb += af * wT * vec3(gl / (8.0 * s), 4.4429 * t.z);        /* 8·s ≈ 2π·s·1.6: wave number of the second level */
    }
    float v = 4.0 * K * wA * wA;
    vis += v;
    far += v * (1.0 - wB);
  }
  return g;
}

/* Gusts: how much the variance of the ripple slopes differs here from the mean of the sea, 1 on average. Patches from ~15 to 250 m stretched
   along the wind, running downwind (uGust.xy). ln of the factor is a sum of three octaves of noise with the spread uGust.z·0.176·|a|; an octave
   finer than the pixel fades together with its variance, so the mean stays 1. */
float gustK(vec2 p, vec2 wd, float fp){
  vec2 x = vec2(dot(p, wd), dot(p, vec2(-wd.y, wd.x))) + uGust.xy;
  float lf = noiseLod(fp), ll = log2(95.0);
  x.y += 14.0 * fnoiseL(x / 90.0 + 5.3, lf - log2(90.0));   /* edges wander sideways */
  float e = 0.0, v = 0.0, a = 0.6;
  vec2 l = vec2(270.0, 95.0);
  for (int i = 0; i < 3; i++){
    float w = a * (1.0 - smoothstep(0.15, 0.4, fp / l.y));
    e += w * fnoiseL(x / l + vec2(3.7, 9.1) * float(i), lf - ll);
    v += w * w;
    l /= vec2(3.0, 2.7);
    ll -= log2(2.7);
  }
  float s = 0.176 * uGust.z;
  return exp(uGust.z * e - 0.5 * s * s * v);
}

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
/* B-spline taps and weights in 4 bilinear fetches: o — fetch coordinates, s.x and s.z — blend weights. */
void bsplineTaps(vec2 uv, out vec4 o, out vec2 w){
  vec2 size = vec2(TEX_N);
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

/* Breaking shift length at rest point p (m, along the breaking direction n) — the same as in water.vert; textureLod
   fetches only at fixed levels: the function is called in a branch. */
float lipAtRest(vec2 p){
  return breakLam(uJac, p / TILE1_M, breakH(uAux1, uAux2, p, TILE1_M), uBreak, uHs);   /* the same shift as in water.vert (common/breakfield.glsl) */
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
   Height and its gradient over p — in one pass (fnoiseDL, one fetch per level): the gradient gives a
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
   water coordinates (move with it); λ is spread over one or two cell levels and four neighbouring cells with bilinear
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
  /* two cell levels only in the middle third between them, one elsewhere: half the work on most pixels, and a sparkle still does not jump in size */
  float l0 = floor(lv), tl = smoothstep(0.35, 0.65, lv - l0);
  float c = 0.0;
  for (int L = 0; L < FOUR / 2; L++){
    int lev = int(l0) + L;
    float cs = GLINT_CELL * exp2(float(lev));
    float wl = (L == 0) ? 1.0 - tl : tl;
    if (wl <= 0.0) continue;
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
/* Glint of a light on the rough surface: GGX lobe, Smith visibility, Schlick Fresnel. Returns the factor by which the irradiance of the light is multiplied. S — to the light, V — to the eye, N — normal turned to
   the eye: it already has ripples, roughness alpha2 — only what ripples and waves do not show in the pixel, varU. For the count of sparkles: aPx — area of the pixel on the water, m², x — water point without
   the drift. What belongs to the light: on — it may shine here at all; even — share of its sparkles that is smoothed out, 1 — none are counted; wet — light and eye are in the water, under the surface */
float glintOf(vec3 S, vec3 V, vec3 N, float alpha2, float varU, float aPx, vec2 x, bool on, float even, bool wet){
  float NoL = dot(N, S), NoVg = max(dot(N, V), 1e-3);
  if (!(NoL > 0.0 && on)) return 0.0;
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
  /* Sparkles — reflection of a direct beam: clouds hide the sun, and sparkles fade with it; slider 0,
     full cloud cover — no count at all (uniform conditions). */
  if (uGlint > 0.0 && even < 1.0 && Dg > 1e-3){
    float sideP = sqrt(aPx);
    float nOct = max(log2(2.2 * sideP / 0.017), 1.0);
    float sigC = varU / nOct;
    float sG = uGlint * varU / (varU + 0.0005) / nOct * (1.0 - even);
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
    float cntR = (sG > 0.0 && lamG >= 1e-3 && lamG < 50.0) ? glintCount(x, sideP, lamG) / lamG : 1.0;
    Dg *= mix(1.0, cntR, sG);
  }
  mediump float Vg = 0.5 / (NoL * sqrt(NoVg * NoVg * (1.0 - alpha2) + alpha2) + NoVg * sqrt(NoL * NoL * (1.0 - alpha2) + alpha2));
  float cF = wet ? sqrt(max(1.0 - 1.7689 * (1.0 - VoH * VoH), 0.0)) : VoH;   /* from the water the angle in the air counts; beyond the critical one, 0, all is mirrored */
  mediump float xF = clamp(1.0 - cF, 0.0, 1.0), xF2 = xF * xF;   /* x⁵ by multiplications: pow of a negative (VoH > 1 from rounding) — NaN */
  mediump float Fs = 0.02 + 0.98 * xF2 * xF2 * xF;
  /* glint capped at 6·10⁴ before adding (tone() saturates from ~7): in FP16 a sparkle 1/λ would give Inf, and Inf − Inf — NaN */
  return min(Dg * Vg * Fs * NoL, 6e4);
}
/* Light through the rough surface: refraction by the facets the pixel does not show (Walter et al. 2007, eq. 21). Returns the factor by which the irradiance of the light is multiplied. i — to the light, o — to
   the eye, both away from the surface, n — normal on the side of the light, ni, no — indices of the medium of the light and of the eye, v — variance of the slopes */
float throughOf(vec3 i, vec3 o, vec3 n, float ni, float no, float v){
  float nO = -dot(n, o), nI = dot(n, i);
  /* A wave turned away from the light does not go dark at once: of its facets, spread by v, some still face the light. With a hard limit at nI = 0 a low sun left dark ragged spots on the surface seen from below. By eye */
  float wI = 0.05 + 1.5 * sqrt(clamp(v, 0.002, 0.5));
  if (nI <= -wI || nO <= 0.0) return 0.0;
  vec3 h = normalize(-(ni * i + no * o));
  if (dot(h, n) < 0.0) h = -h;
  float cH = dot(h, n), oH = abs(dot(o, h)), iH = abs(dot(i, h)), aT = clamp(v, 0.002, 0.5);
  vec3 nh = cross(n, h);
  float s2 = dot(nh, nh), rT = aT / (aT * cH * cH + s2), den = no * oH - ni * iH;
  float bt = oH * iH * no * no * 0.97 * rT * rT / (3.14159265 * aT) / max(nO * den * den, 1e-4) * nO / (nO + 0.08);   /* nearly edge-on facets gave single white pixels */
  return min(bt, 400.0) * smoothstep(-wI, wI, nI);
}
#if WATER_LAMPS
/* The lamps at point p of the surface, by the same formulas whichever side of it the lamp and the eye are on. V — to the eye, N — normal turned to the eye, under — the eye is in the water; varU, aPx, x — as in
   glintOf. Returns what the facets send to the eye: a lamp on its side is mirrored, one on the other side shines through. foam — the light of the lamps for the foam: from above by the law of the sun there, from
   below as brightness of a white matte layer; body — irradiance of a horizontal plane that enters the water from the air */
vec3 lampsOn(vec3 p, vec3 V, vec3 N, bool under, float varU, float aPx, vec2 x, out vec3 foam, out vec3 body){
  vec3 c = vec3(0.0);
  foam = vec3(0.0); body = vec3(0.0);
  for (int i = 0; i < uLampN; i++){
    bool wet = uLampC[i].a > 0.0;
    vec3 l;
    float d;
    vec3 E = lampRay(i, p, wet ? 1e-3 : -1e-3, l, d), G = E * lampWin(d, uLampG[i]);   /* at the surface on the side of the lamp */
    E *= lampWin(d, uLampP[i].w);
    if (wet == under) c += G * glintOf(l, V, N, clamp(varU + 0.0005, 0.0005, 0.5), varU, aPx, x, true, under ? 1.0 : 0.0, under);   /* no sparkles from below: the water blurs them, as those of the sun */
    /* no facet turns a ray between these media farther than by the critical angle: beyond it the formula, which knows only the sizes of its cosines, gives a false glow at the sides of a lamp.
       The factor brings the light to zero there: a hard limit would draw an arc where the glow ends */
    else if (dot(l, V) < -1.0 / 1.33) c += G * smoothstep(1.0 / 1.33, 1.0 / 1.33 + 0.08, -dot(l, V)) * throughOf(l, V, -N, wet ? 1.33 : 1.0, wet ? 1.0 : 1.33, varU);
    vec3 e = wet ? vec3(0.0) : E * max(l.y, 0.0) * 0.97;
    body += e;
    foam += under ? (wet ? E * max(-l.y, 0.0) : e) * 0.31831 : E * 0.55 * clamp((dot(N, l) + 0.4) / 1.4, 0.0, 1.0);
  }
  return c;
}
uniform vec3 uWhiteA;            /* brightness of a white matte object in the air */
/* underLit with the light of the lamps on the object */
vec3 objLit(vec3 col, vec3 p, float z, float blur){ return col * lampsReal(p, max(z, 1e-3), uWhiteA, underLit(vec3(1.0), p, z, blur)); }
#else
#define objLit underLit
#endif
/* Sky in the reflected ray d; a ray below the horizon meets the water again: sky by Fresnel, the rest — water body Lsea */
vec3 reflSky(vec3 d, vec3 Lsea){
  /* without a branch: above the horizon F2 = 1 and the water body does not enter. With a branch, a wave where the
     fetch has rays both above and below the horizon (96 % of them) counted the sky twice. d — reflection of a unit vector off a unit normal. */
  float x2 = clamp(1.0 + d.y, 0.0, 1.0), x22 = x2 * x2;
  float F2 = d.y < 0.0 ? 0.02 + 0.98 * x22 * x22 * x2 : 1.0;
  return skyOf(d).rgb * F2 + Lsea * (1.0 - F2);   /* no disc: sun on water is the GGX glint */
}

/* The sky seen from under water through a surface whose slopes are spread by sig on each axis around the normal N (up): a mean over 8 facets, two rings of
   Gauss quadrature; the edge of Snell's window of each facet is as wide as the gap between them, so the copies merge. body — what total reflection shows */
vec3 skyThrough(vec3 I, vec3 N, float sig, vec3 body){
  vec3 c = vec3(0.0);
  for (int k = 0; k < 8; k++){
    float a = 1.5707963 * float(k) + (k < 4 ? 0.0 : 0.7853982), r = sig * (k < 4 ? 1.082 : 2.613);
    vec3 n = normalize(N + r * vec3(cos(a), 0.0, sin(a)));
    float ci = max(dot(I, n), 0.0), c2 = 1.0 - 1.7689 * (1.0 - ci * ci), e = 1.2 * sig + 0.01, ct = sqrt(max(c2, 0.0));
    float open = smoothstep(-e, e, c2);
    if (open > 0.0){
      vec3 d = 1.33 * I + (ct - 1.33 * ci) * n;
      d = normalize(vec3(d.x, max(d.y, 0.01), d.z));
      float x = 1.0 - ct, x2 = x * x;
      vec4 kW = skyAt(d);
      open *= 0.98 - 0.98 * x2 * x2 * x;
      c += (k < 4 ? 0.2134 : 0.0366) * open * (addSun(kW.rgb, d, uSun, 0.0, kW.a) * 1.7689 - body);
    }
  }
  return body + c;
}

/* Single flashes: a cell of size L, m, of the water has one place that flashes with probability p once per T0…2.4·T0 s, each time elsewhere in the cell; the flash rises in 44 ms and
   lasts ~0.6 s. x — point carried by the current, px — metres per pixel along the long side, J — from metres of the water to pixels, area — metres per pixel on the mean of both sides: the spot is
   round on the screen and not smaller than a pixel. B — how bright, far away it fades later; the layer ends where a pixel is half a cell */
float bioSparks(vec2 x, float px, mat2 J, float area, float p, float L, float T0, float B){
  float far = 1.0 - smoothstep(0.17 * L, 0.53 * L, px);
  if (p <= 0.0 || far <= 0.0) return 0.0;
  x /= L;
  vec2 i = floor(x);
  uvec2 q = uvec2(ivec2(i)) * uvec2(HK1, HK2);
  float w = hashQ(q.x + 91u * HK1, q.y + 17u * HK2), T = T0 * (1.0 + 1.4 * w), c = uTime / T + 13.0 * w, s = fract(c) * T;
  uint n = uint(int(c)) * HK3;
  if (s > 0.6 || hashQ(q.x + n, q.y) > p) return 0.0;
  vec2 r = hash22Q(q + n), d = (x - i - 0.25 - 0.5 * r) * L, e = J * d;
  return far * smoothstep(0.0, 0.044, s) * exp(-s / 0.25) * exp(-min(dot(d, d) / 0.000144, dot(e, e) / 0.81)) * min(0.03 * B / max(0.012, 0.9 * area), 1.0);
}

/* The pictures of the objects (scene/objpack.frag). up — of the reflected rays, by the mirrored camera; else of the refracted rays, where everything is drawn as it is seen through flat water (common/bend.glsl):
   there a point of a ray stands near its own pixel, and the waves only shift it a little */
uniform float uBendH;                        /* height of the eye above the plane of common/bend.glsl */
uniform vec3 uObjP;                          /* size of a panel, pixels; the angle of its pixel */
/* The ray of objMeet in the picture: x, y, w of the clip space there and the square of the way, m² — each a polynomial of the metres along the ray. The mirrored camera sees the ray straight, a line is exact.
   Of the refracted ray only what is behind the plane of oceanBend is bent: up to there (pathK.x) the line, further a parabola by three points, within 0.03 pixels of the picture from afar and 2 near the camera
   (numpy) */
vec4 path0, path1, path2, path3, path4;
vec2 pathK;                                  /* where the parabola starts, m; 1 / its length */
vec4 pathAt(vec3 v, bool up, vec3 p){ vec4 q = up ? uVPb * vec4(p, 1.0) : uVPa * vec4(uCam + v, 1.0); return vec4(q.xyw, dot(v, v)); }
void pathOf(vec3 p, vec3 d, vec2 r, bool up){
  vec3 v = up ? p - uEyeB : p - uCam;
  path0 = pathAt(v, up, p);
  vec4 q = (up ? uVPb : uVPa) * vec4(d, 0.0);
  path1 = vec4(q.xyw, 2.0 * dot(v, d));
  pathK = vec2(1e9, 0.0);
  if (up) return;
  float y = v.y + uBendH, k = y * uBendH < 0.0 ? 0.0 : -y / d.y;
  k = k < 0.0 ? 1e9 : max(k, r.x);
  if (k >= r.y - 1e-3) return;
  float h = r.y - k;
  vec4 a = pathAt(oceanBend(v + d * k, uBendH), false, p), b = pathAt(oceanBend(v + d * (k + 0.5 * h), uBendH), false, p), c = pathAt(oceanBend(v + d * r.y, uBendH), false, p);
  path2 = a; path3 = 4.0 * b - 3.0 * a - c; path4 = 2.0 * (a + c) - 4.0 * b;
  pathK = vec2(k, 1.0 / h);
}
/* Place in the picture at s metres of the ray and the way to it, m */
vec3 pathGo(float s){
  float u = (s - pathK.x) * pathK.y;
  vec4 q = s < pathK.x ? path0 + s * (path1 + vec4(0.0, 0.0, 0.0, s)) : path2 + u * (path3 + u * path4);
  return vec3(q.z > 0.0 ? 0.5 + 0.5 * q.xy / q.z : vec2(-1.0), sqrt(max(q.w, 0.0)));
}
float objGap(vec3 q, int panel){   /* how far a place of the ray is behind the object at its pixel, m; −1e4 — there is none */
  if (any(lessThan(q.xy, vec2(0.0))) || any(greaterThanEqual(q.xy, vec2(1.0)))) return -1e4;
  float w = texelFetch(uShaft, ivec2(q.xy * uObjP.xy) + ivec2(panel, 0), 0).a;
  return w > 0.0 ? q.z - 1.0 / w : -1e4;
}
/* The ray from point p along d is followed over the picture between the metres r: where it goes behind the surface seen there, it has met it. xyz — colour of the object, w — how much of
   the pixel it covers; hit — path to it, m, at — its place in the picture and the way to it */
vec4 objMeet(vec3 p, vec3 d, vec2 r, bool up, out float hit, out vec3 at){
  hit = 0.0; at = vec3(0.0);
  if (r.x >= r.y) return vec4(0.0);
  pathOf(p, d, r, up);
  int panel = up ? int(uObjP.x) : 0, N = int(clamp(0.5 * length((pathGo(r.y) - pathGo(r.x)).xy * uObjP.xy), 4.0, 16.0));
  float was = -1e4, s = r.x, s0 = r.x;
  bool met = false;
  for (int i = 0; i <= N; i++){
    s0 = s;
    s = float(i) / float(N); s = r.x + (r.y - r.x) * s * (0.4 + 0.6 * s);   /* finer near the surface: a hull goes only decimetres down */
    float g = objGap(pathGo(s), panel);
    bool a = was > -1e3, b = g > -1e3;   /* the picture has an object at the previous point, at this one */
    if (i > 0 ? (a && was < 0.0 && (g > 0.0 || !b)) || (!a && g > 0.0) : g > 0.0 && g < 0.15){
      /* The ray went behind the surface, or crossed the edge of an object: the step is halved to the place. Over the edge it has met the object if just there it is hardly behind it */
      float lo = s0, hi = s, gh = g;
      if (i > 0) for (int k = 0; k < FOUR + 2; k++){
        float m = 0.5 * (lo + hi), gm = objGap(pathGo(m), panel);
        if (gm > 0.0 || (a && gm < -1e3)){ hi = m; gh = gm; } else { lo = m; if (gm > -1e3) a = true; }
      }
      /* both pictures have each thing at its place: what is far before the ray only covers it from the eye. The surface may fall away by several pixels of the picture within one */
      if (gh > 0.0 && gh < 0.6 * (hi - lo) + 6.0 * uObjP.z * pathGo(hi).z){ s = hi; met = true; break; }
    }
    was = g;
  }
  if (!met) return vec4(0.0);
  at = pathGo(s);
  vec2 uv = clamp(at.xy, 0.5 / uObjP.xy, 1.0 - 0.5 / uObjP.xy);
  float w = texelFetch(uShaft, ivec2(uv * uObjP.xy) + ivec2(panel, 0), 0).a;
  vec4 c = textureLod(uShaft, (uv * uObjP.xy + vec2(float(panel), 0.0)) / vec2(textureSize(uShaft, 0)), 0.0);
  float k = clamp(c.a / max(w, 1e-6), 0.0, 1.0);
  if (w <= 0.0 || k < 0.02) return vec4(0.0);
  hit = s;
  return vec4(c.rgb / k, k);
}

#if WATER_SCREEN
uniform highp usampler2D uPlace;
uniform highp sampler2D uNodes;   /* cell and triangle of the mesh at the pixel; the nodes: panels of uNodesW — place, rest point, look for objects, haze and floor */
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
  vWorld = P4.xyz; vFloorY = P4.w; vRest = R4.xy; vLip = R4.zw; vHaze = H4.xyz; vSee = H4.w; vBreak = 0.0;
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
#define STARTS_UNDER(d) false   /* the camera is in the air */
#else
#define STARTS_UNDER(d) rayStartsUnder(d)
#endif
void main(){
#if WATER_SCREEN
  if (!fromMesh()) discard;
#endif
  FOUR = textureSize(uNoiseT, 0).x >> 7;
  /* Wire mode: lines are coloured by height (trough dark, crest light), orange — the breaking zone */
  if (uWire > 0.5){
    float hW = clamp(vWorld.y * uOver.x, -1.0, 1.0) * 0.5 + 0.5;
    vec3 cW = mix(vec3(0.10, 0.45, 0.60), vec3(0.75, 0.95, 1.00), hW);
    cW = mix(cW, vec3(1.0, 0.55, 0.15), clamp(vBreak * 1.5, 0.0, 1.0));
    frag = vec4(toneOf(cW), 1.0);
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
  vec2 wdL = breakDir(uJac, qL / TILE1_M, uWindD);   /* direction of the breaking shift */
  vec2 rest = vRest;
  float lam = dot(vLip, wdL) / max(dot(wdL, wdL), 0.01);   /* wdL is not a unit vector (breakfield.glsl) */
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
  vec2 qB = rest;   /* foam pattern and ripple point: the rest point (the stretch of the surface — in the pattern copies, foamCopies) */
#if WATER_SCREEN
  vec2 dQx = gX, dQy = gY;
#else
  vec2 dQx = dFdx(qB), dQy = dFdy(qB);
#endif
  float fpx = length(abs(dQx) + abs(dQy));   /* metres per pixel (along the foam pattern); computed outside branches */
  /* Pixel size for ripples and glint: the major axis of the pixel footprint on the water. fwidth adds the moduli of the derivatives
     along the two screen axes and overstates the footprint 1.4–2 times: ripple levels faded earlier than ~3 pixels,
     and with them the glint sparkles at the boat. Density fetches, noise and the floor still follow fpx; the foam pattern — fpS (below). */
  float fpR = max(length(dQx), length(dQy));

  /* Normal and Jacobian from the FFT cascades */
  vec2 uv1 = rest / TILE1_M, uv2 = tile2(rest), uv3 = tile3(rest);
  /* derivatives — here, outside branches; the normal fetches are needed only where the B-spline does not fully replace them */
  vec2 g1x = dQx / TILE1_M, g1y = dQy / TILE1_M, g2x = tile2(dQx), g2y = tile2(dQy), g3x = tile3(dQx), g3y = tile3(dQy);
  vec4 n1 = vec4(0.0), n2 = vec4(0.0), n3 = vec4(0.0);
  float c1 = 0.0, c2 = 0.0, c3 = 0.0;
  /* Up close (texture cell larger than a pixel) — a cubic B-spline instead of a bilinear fetch: bilinear
     magnification has kinks in the slopes on the cell grid, fixed in the world; waves running through it make the kinks
     visible as stationary lines across the wind. The implicit-level fetches stay here, outside branches. */
  float tC1 = TILE1_M / TEX_N, tC2 = TILE2_M / TEX_N, tC3 = TILE3_M / TEX_N;               /* cascade cells, m */
  float wB1 = 1.0 - smoothstep(0.5 * tC1, tC1, fpx), wB2 = 1.0 - smoothstep(0.5 * tC2, tC2, fpx), wB3 = 1.0 - smoothstep(0.5 * tC3, tC3, fpx);
  if (wB1 < 1.0){ n1 = textureGrad(uNrm1, uv1, g1x, g1y); c1 = textureGrad(uAux1, uv1, g1x, g1y).x; }
  if (wB2 < 1.0){ n2 = textureGrad(uNrm2, uv2, g2x, g2y); c2 = textureGrad(uAux2, uv2, g2x, g2y).x; }
  if (wB3 < 1.0){ n3 = textureGrad(uNrm3, uv3, g3x, g3y); c3 = textureGrad(uAux3, uv3, g3x, g3y).x; }
  if (wB1 > 0.0){
    vec4 o; vec2 w;
    bsplineTaps(uv1, o, w);   /* same taps and weights for slopes and for the Jacobian */
    n1 = mix(n1, bsplineAt(uNrm1, o, w), wB1);
    c1 = mix(c1, bsplineAt(uAux1, o, w).x, wB1);
  }
  if (wB2 > 0.0){
    vec4 o; vec2 w;
    bsplineTaps(uv2, o, w);
    n2 = mix(n2, bsplineAt(uNrm2, o, w), wB2);
    c2 = mix(c2, bsplineAt(uAux2, o, w).x, wB2);
  }
  if (wB3 > 0.0){
    vec4 o; vec2 w;
    bsplineTaps(uv3, o, w);
    n3 = mix(n3, bsplineAt(uNrm3, o, w), wB3);
    c3 = mix(c3, bsplineAt(uAux3, o, w).x, wB3);
  }
  float c  = c1 + c2 + c3;
  float sx = n1.x + n2.x + n3.x, sz = n1.y + n2.y + n3.y, a = n1.z + n2.z + n3.z, b = n1.w + n2.w + n3.w;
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
    vec2 sB = textureLod(uNrm1, rest / TILE1_M, 0.0).xy + textureLod(uNrm2, uv2, LODJ).xy;   /* slope of the large wave */
    float qR = max(breakH(uAux1, uAux2, rest, TILE1_M) * uOver.x, 0.0);
    vec2 gq = qR > 0.0 ? sB * uOver.x : vec2(0.0);
    vec2 gL = uBreak * (0.25 * uHsW + 0.2) * BRK_GAIN * breakAmp(uJac, rest / TILE1_M) * breakPhiD(qR) * gq;   /* ∇lam */
    h00 += wdL.x * gL.x; h01 += wdL.x * gL.y; h10 += wdL.y * gL.x; h11 += wdL.y * gL.y;
    zc = -0.25 * (qR * gL + lam * gq);
  }
  float Jn = h00 * h11 - h01 * h10;
  vec2 rS = vec2(0.0);   /* slope of the ripples (below): the normal is counted once, with them */

  vec3 V = uCam - vWorld;
  float dist = length(V);
  V /= dist;


  /* Ripples: normal from the analytic gradient of the ripple height; no derivatives and no textures — the branch is safe */
  vec2 ripOff = vec2(0.0);   /* foam shift by ripples, m */
  float ripVar = 0.0;        /* variance of the shown ripple slope */
  float inPix = 1.0;         /* share of the normal spread between pixels that the filters have not counted yet */
  float ripJ = 1.0;          /* surface compression by ripples: below 1 — foam is denser */
  float gust = uRipR > 0.0 ? gustK(rest, uWindD, fpx) : 1.0;   /* ripple variance here to the mean one */
  if (uRipple > 0.0){
    vec3 orbR;
    float visR, farR;
    vec2 gR = rippleG(qB, dQx, dQy, orbR, visR, farR);
    inPix = 1.0 - 0.75 * farR / max(visR, 1e-3);   /* what the mip levels have lost is already in uRipR − ripVar */   /* ripples, like the foam pattern, without lip stretch */
    /* One normal for the glint and for the sky reflection: the same facets give both sun sparkles and sky play.
       Normals with different ripples gave sparkles only in the sun path, and the rest of the water looked satin-matte. */
    /* The ripple height lives in rest coordinates, so its slope reaches the drawn surface through the same Jacobian as
       the FFT slopes (the adjugate of H in N above): where a wave stretches the surface (back slope, trough) ripples are
       longer and flatter, where it compresses it (crest) — shorter and steeper. Added to the FFT slopes in rest
       coordinates they stretched into streaks along the wind where the surface is stretched. The shown variance
       changes by the mean squared stretch of H⁻¹. */
    rS = gR * uRipAmp * sqrt(gust);
    float Jr = max(J, 0.3);
    ripVar = gust * uRipAmp * uRipAmp * visR * ((1.0 - a) * (1.0 - a) + (1.0 - b) * (1.0 - b) + 2.0 * c * c) / (2.0 * Jr * Jr);
    /* Foam rocks on the ripples: Gerstner orbital displacement (orbit radius equals ripple height), surface
       compression J = 1 + div displacement, within 0.5–2 (steep ripples at slider 1 would compress stronger).
       The displacement oscillates around zero and is centimetres: foam does not drift away, it moves
       back and forth in time with the running ripples and is denser on their crests. The levels fade with pixel size
       (in rippleG): far away there are no ripples on the foam. */
    ripOff = 0.06 * uRipple * orbR.xy;
    ripJ = clamp(1.0 - 0.06 * uRipple * orbR.z, 0.5, 2.0);
  }
  vec2 sR = vec2(sx, sz) + rS + zc;
  vec3 N = normalize(vec3(-(h11 * sR.x - h10 * sR.y), max(Jn, 0.15), -(h00 * sR.y - h01 * sR.x)));

  /* Sun glint roughness α² — variance of slopes of waves that are not visible as facets in this pixel:
     - FFT waves shorter than a pixel (lostF, from the spectrum: spectrum.js);
     - what the ripples did not show: the Cox–Munk leftover uRipR (σ² = 0.003 + 0.00512·U minus FFT waves) less
       the shown ripples ripVar — ripple levels fade with pixel size, and their variance goes here.
       Up close all ripples are shown — the lobe is narrow, the glint breaks into sparkles on ripple facets; far away it goes
       into roughness — the path is wide and does not shimmer; at any distance the sum is the full variance of the sea;
     - normal spread inside the pixel (otherwise a facet whose normal changes over a pixel shimmers);
     - a small floor. */
  float aPx = abs(dQx.x * dQy.y - dQx.y * dQy.x);   /* area of the pixel footprint on the water, m² */
  float lm = clamp(log2(max(max(fpR * uLostK, aPx / max(fpR, 1e-6)), 1e-4) / 0.05), 0.0, 15.0);
  int li = int(floor(lm));
  float lostF = mix(uLostVar[li], uLostVar[min(li + 1, 15)], lm - float(li));
  /* Slope spread the pixel does not show: FFT waves finer than the pixel, faded ripple levels, normal spread
     inside the pixel. For a normal changing linearly across the pixel, the variance inside the pixel is spread²/12;
     by the derivatives dFdx, dFdy this is (|dN/dx|² + |dN/dy|²)/12 (fwidth adds moduli and would give up to 6 times more).
     One variance for the glint (alpha2) and for the sky reflection (varU). */
  vec2 dNx = dFdx(N.xz), dNy = dFdy(N.xz);
#if WATER_SCREEN
  /* over the edge of a crest the normal of the neighbour belongs to another wave: its change goes as along the other axis, by the size of the pixel */
  float gR = dot(dQy, dQy) / max(dot(dQx, dQx), 1e-12);
  if (gEx) dNx = gEy ? vec2(0.0) : dNy * sqrt(min(1.0 / gR, 9.0));
  if (gEy) dNy = gEx ? vec2(0.0) : dNx * sqrt(min(gR, 9.0));
  if (!gMine) discard;   /* no derivatives below */
#endif
  /* on the top of a crest the next pixel is already behind it: its normal says nothing about this one, and dark dashes ran along the crest */
  float nvL = max(0.35 * abs(V.y), 0.02), rim = smoothstep(0.5, 3.0, abs(dot(N, V)) / nvL);
  float varU = lostF + max(gust * uRipR - ripVar, 0.0) + rim * inPix * (dot(dNx, dNx) + dot(dNy, dNy)) / 12.0;
  float alpha2 = clamp(varU + 0.0005, 0.0005, 0.5);

  /* Implicit mip-level fetches (texture() inside foamDens) and derivatives for jacLow — here, before the view-from-below branch:
     that branch ends with a return by a varying condition, and after it derivatives at the boundary are undefined.
     Pixels that leave in that branch simply do not use these values. */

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
  vec2 gJx = g1x, gJy = g1y;   /* derivatives of the coordinates of the foam and of the Jacobian — here, outside branches */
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
  float front = 0.0;
  if (uBreak > 0.0){
    vec2 sW = n1.xy + textureLod(uNrm2, uv2, LODJ).xy;
    front = smoothstep(0.0, 0.25, dot(-sW, wd) * inversesqrt(1.0 + dot(sW, sW)));
  }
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
  /* Glow of the plankton: a cell flashes where the shear of the water is above its threshold, 0.02–0.3 Pa by species. In the open water the shear is ten times below it, in a breaker
     (~0.8 W/kg, ~0.9 Pa) far above: all the cells flash at once, and spend their light. So it is brightest at the moment of the collapse, fades in about half a
     second, faster than the foam, and leaves a short dim trail that falls apart into sparks. The deeper layers are blurred: the water scatters the light into a soft halo.
     The wind drags the skin of the water at ~0.1 Pa, about the threshold: in fresh wind single sparks flash over the sea, calm water stays dark. */
  vec3 bioL = vec3(0.0);
  if (WATER_FULL && uPlkQ.z > 0.5) gPlk = plkField(rest, 1.0, fpx);   /* seen through the surface: the upper metres */
  if (WATER_FULL && uBio > 0.0){
    float turb = 0.0, deep = 0.0;
    if (uFoamK > 0.0){
      vec3 tB = refract(-V, N, 0.75);
      vec2 sh = STARTS_UNDER(-V) ? vec2(0.0) : tB.xz / max(-tB.y, 0.4), uB = rest - ripOff;
      float lB = log2(max(fpx / tx1, 1.0)), wide = smoothstep(1.0, 4.0, lB);
      vec2 f0 = textureLod(uFoamTex, uB / TILE1_M, max(lB, 1.0)).rg, f1 = textureLod(uFoamTex, (uB + 0.6 * sh) / TILE1_M, max(lB, 2.2)).rg;
      float g2 = textureLod(uFoamTex, (uB + uBub.y * sh) / TILE1_M, max(lB, 3.4)).g;
      /* Far away a texel holds the mean of a whole trail, and a power of the mean is less than the mean of the powers: there the field itself, as much less as the flash is shorter */
      vec2 pw = mix(uBioT.xy, vec2(1.0), wide), k = mix(vec2(1.0), 1.0 / uBioT.xy, wide);
      vec2 fl = pow(clamp(vec2(f0.r, f1.r) * uBioT.z, 0.0, 1.0), pw.xx) * k.x;
      vec3 tr = pow(clamp(vec3(f0.g, f1.g, g2), 0.0, 1.0), pw.yyy) * k.y;
      float gr = clamp(1.0 + 1.8 * fnoise(pT / 0.45, fpx / 0.45) + 1.4 * fnoise(pT / 0.13 + 5.1, fpx / 0.13), 0.2, 2.5);
      turb = 0.9 * fl.x * mix(gr, 1.0, 0.5 * fl.x) + 0.12 * tr.x * gr;
      deep = 0.45 * fl.y + 0.12 * tr.y + 0.10 * tr.z;
    }
    if (uBreak > 0.0) turb += 0.9 * front * min(breakAmp(uJac, rest / TILE1_M), 1.0);   /* the spilling crest, before there is foam on it */
    /* Part of the light is in large single sparks: near the camera they are seen one by one, far away they merge into the even glow */
    float one = uBioS.z * (1.0 - smoothstep(0.02, 0.064, fpR)), dn = min(gPlk, 4.0), sp = 0.0;
    float dt = dQx.x * dQy.y - dQx.y * dQy.x, ar = sqrt(abs(dt));
    mat2 J = mat2(dQy.y, -dQx.y, -dQy.x, dQx.x) / (abs(dt) > 1e-9 ? dt : 1e-9);
    if (one > 0.0 && turb > 0.02) sp = 6.0 * one * bioSparks(pT + 7.3, fpR, J, ar, min(1.5 * turb, 1.0), 0.12, 0.7, 1.0);
    /* shaken water glows by the density of the plankton in it: bright in its clouds, almost dark between them; for the sparks of the wind the density is their number */
    bioL = uBio * dn * (uBioC * (turb * (1.0 - 0.6 * one) + sp) + uBioD * deep);
    /* Sparks of the wind in three layers: the rarer, the brighter and the farther seen, 2 and 4 times. Beyond the last one their light goes on as a faint even shimmer (its strength by eye),
       or the sparks end in a ring around the camera */
    float pS = uBioS.x * gust * gPlk;
    bioL += uBioC * uBioS.y * (bioSparks(pT, fpR, J, ar, pS, 0.3, 5.0, 1.0) + bioSparks(pT + 3.1, fpR, J, ar, pS, 1.2, 3.0, 4.0) + bioSparks(pT + 11.7, fpR, J, ar, pS, 5.0, 3.0, 16.0)
                               + 0.006 * min(pS, 1.0) * smoothstep(0.85, 2.65, fpR));
  }

  if (WATER_FULL && STARTS_UNDER(-V)){
    vec3 I = -V;                                  /* from the camera to the surface */
    underInit();
    /* Blur by the water: particles turn the light by small angles, and what they have turned comes to the eye from another place of the surface. The
       share sharp of the picture stays clear, that of the waves a metre long (imageKeep); the rest is seen as from a spot of size foot: waves shorter than it are not
       seen, their slopes go into the roughness, as with the size of a pixel. The spot is ~0.07 rad wide and grows as a root of the number of scatterings, of which 0.6 count: the others
       turn the light by less than ~2° (an estimate by the forward peak of Petzold's functions) */
    /* Beyond nature, by eye: the square of the distance over 25 m softens the far surface in the clear seas too, near the camera it changes nothing */
    float soft = dist * dist / 625.0, sharp = imageKeep(waterBp(0.5).g, dist, KEEP_PATTERN) * exp(-soft);
    float foot = max(dist * min(0.07 * sqrt(1.0 + 0.6 * beamB().g * dist + soft), 0.5), fpR);
    vec3 lF = log2(max(foot / vec3(tC1, tC2, tC3), 1.0));
    vec2 sF = textureLod(uNrm1, uv1, lF.x).xy + textureLod(uNrm2, uv2, lF.y).xy + textureLod(uNrm3, uv3, lF.z).xy;
    float lf = clamp(log2(foot / 0.05), 0.0, 15.0);
    int jf = int(floor(lf));
    float vF = mix(uLostVar[jf], uLostVar[min(jf + 1, 15)], lf - float(jf)) + gust * uRipR;
    /* Both parts in one: the mean slope and the variance of their mixture. The slopes the pixel does not show (varU) count too: with one facet per pixel it saw
       either the sky or the dark mirror, and the far surface was strewn with single white pixels */
    vec2 sN = -N.xz / max(N.y, 0.2), dF = sN - sF;
    float sh = sharp, vM = mix(vF, varU, sh) + sh * (1.0 - sh) * dot(dF, dF);
    vec3 nM = normalize(vec3(-mix(sF, sN, sh), 1.0).xzy);
    /* Where the normal turns away from the eye it is bent back smoothly, as on the crests seen from above (nvL): with a hard limit such places lost all the light of the sky and the sun and stood as dark dashes */
    float cE = dot(nM, I), cL = max(0.35 * abs(I.y), 0.02), cB = clamp(cE, 0.0, 2.0 * cL);
    if (cE < 2.0 * cL) nM = normalize(nM + I * (cL + cB * cB / (4.0 * cL) - cE));
    vec3 dR = reflect(I, -nM);
    dR.y = -max(abs(dR.y), 0.02);
    vec3 cU = skyThrough(I, nM, sqrt(0.5 * vM), underBody(normalize(dR), 0.0));
    vec2 lookU = uObjOn > 0.5 ? vLook.zw : vec2(1.0, 0.0), lookR = uObjOn > 0.5 ? vLook.xy : vec2(1.0, 0.0);
    if (uObjOn > 0.5 && (lookU.x < lookU.y || lookR.x < lookR.y)){
      vec3 atO;
      /* Objects by the two rays of this side: refracted — in the air above, reflected — in the water. They are solid: the blur of the surface (sharp) does not mix them with it */
      float ci = max(dot(nM, I), 0.0), c2 = 1.0 - 1.7689 * (1.0 - ci * ci), ct = sqrt(max(c2, 0.0)), sO, x5 = 1.0 - ct, open;
      x5 *= x5 * x5 * x5 * x5;
      open = c2 > 0.0 ? 0.98 - 0.98 * x5 : 0.0;
      if (lookU.x < lookU.y && open > 0.0){
        vec3 dU = normalize(1.33 * I + (ct - 1.33 * ci) * nM);
        vec4 ob = objMeet(vWorld, dU, lookU, false, sO, atO);
#if WATER_LAMPS
        if (ob.a > 0.0) ob.rgb *= lampsReal(vWorld + dU * sO, min(-dU.y * sO, -1e-3), uWhiteA, vec3(1.0));
#endif
        cU = mix(cU, ob.rgb * 1.7689 * open + cU * (1.0 - open), ob.a);
      }
      if (lookR.x < lookR.y){
        vec3 dD = normalize(dR);
        vec4 ob = objMeet(vWorld, dD, lookR, true, sO, atO);
        if (ob.a > 0.0){
          vec3 cO = objLit(ob.rgb, vWorld + dD * sO, -dD.y * sO, FLOOR_BLUR_K * sO);
          cU += ob.a * (1.0 - open) * (cO * exp(-waterCt(0.5) * sO) + underIn(dD, 0.0, sO) - underBody(dD, 0.0));
        }
      }
    }
    /* The sun through the rough surface: refraction by the facets the pixel does not show (Walter et al. 2007, eq. 21), with the same blurred
       slope and roughness as the sky: with its own sharp one it strewed the horizon with white pixels. What particles scatter out of the beam is the glow around it (sunIn) */
    float bt = throughOf(S, -I, nM, 1.0, 1.33, vM);
    if (bt > 0.0) cU += uSunB * uScatK * bt * exp(-beamB() * 0.924 * dist);
#if WATER_LAMPS
    vec3 lampF, lampE;
    cU += lampsOn(vWorld, -I, -nM, true, vM, aPx, qB - ripOff, lampF, lampE) * exp(-beamB() * 0.924 * dist);
#endif
    /* Crests glow from inside against the sun, as from above (uGlow) */
    float hU = vWorld.y * uOver.x;
    if (uScatK > 0.0 && uGlow.x > 0.0 && hU > uGlow.y){
      float xS = max(dot(I, S), 0.0);
      cU += uSunE * uScatK * uGlow.x * (hU - uGlow.y) * uOver.w * xS * xS * xS * exp(-waterMuD(0.5) * 3.0);
    }
    /* Foam and bubbles hide the sky and let diffuse light through: darker than the sky overhead, brighter than the dark mirror outside the cone */
    vec2 fb = mix(textureLod(uFoamTex, rest / TILE1_M, max(log2(foot / tx1), 0.0)).rg, textureLod(uFoamTex, rest / TILE1_M, max(log2(fpx / tx1), 0.0)).rg, sharp);
    vec3 lit = uEdUp * 0.31831;
    cU = mix(cU, lit * vec3(0.75, 0.9, 0.93), (1.0 - exp(-14.0 * uBub.x * fb.g)) * uFoamK);
#if WATER_LAMPS
    lit += lampF;   /* after the bubbles: they take no light of lamps */
#endif
    cU = mix(cU, lit * 0.6, 0.85 * smoothstep(0.15, 0.8, uFoamAmt * fb.r) * uFoamK);
    cU += bioL;
    frag = vec4(tone(underFog(cU, I, dist)), 1.0);
    return;
  }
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
  vec3 lampF, lampE, lampS = lampsOn(vWorld, V, N, false, varU, aPx, qB - ripOff, lampF, lampE);   /* for the foam; what enters the water; mirrored and through the surface */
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
      fc = floorColor(fP, p.xz, S, t, fpF, FLOOR_BLUR_K * len, true);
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
    vec3 atO = vec3(0.0);
    vec4 ob = vec4(0.0);
    if (look.x < look.y) ob = objMeet(vWorld, R, look, up, sO, atO);
#if WATER_LAMPS
    if (up && ob.a > 0.0) ob.rgb *= lampsReal(vWorld + R * sO, min(-R.y * sO, -1e-3), uWhiteA, vec3(1.0));
#endif
    if (up) refl += mix(reflSky(R, uLsea), ob.rgb, ob.a);
    else if (ob.a > 0.0){
      /* near the threshold an object with a marker comes through the water little by little; what is before the marker is not it */
      vec2 mk = texelFetch(uShaft, ivec2(clamp(atO.xy, 0.0, 0.9999) * uObjP.xy) + ivec2(3 * int(uObjP.x), 0), 0).gb;
      float show = mk.x > 0.0 && atO.z > 0.98 * mk.y ? smoothstep(1.0, 2.0, mk.x) : 1.0;
      vec3 cO = objLit(ob.rgb, vWorld + T * sO, -T.y * sO, FLOOR_BLUR_K * sO) / 1.7689;
      under = mix(under, cO * exp(-cT * sO) + Linf * (1.0 - exp(-(cT + uKdT * -T.y) * sO)), ob.a * show);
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

  /* Crest thickness for scattering: how much the point is above the water around it — its height minus the height averaged over
     ~5 m (mip levels of displacement); largest at the edge, zero on a gentle swell, below zero in a trough. A breaking
     edge is the thinnest water: the lip shift lam in fractions of its largest shift raises the thickness to it. */
  float crestRel = 0.0;
  {
    float lS1 = log2(max(fpx / tC1, 1.0)), lS2 = log2(max(fpx / tC2, 1.0)), lS3 = log2(max(fpx / tC3, 1.0));
    crestRel = textureLod(uAux1, uv1, lS1).y - textureLod(uAux1, uv1, max(lS1, log2(5.0 / tC1))).y
             + textureLod(uAux2, uv2, lS2).y - textureLod(uAux2, uv2, max(lS2, log2(5.0 / tC2))).y
             + textureLod(uAux3, uv3, lS3).y - textureLod(uAux3, uv3, max(lS3, log2(5.0 / tC3))).y;
  }
  float cN = crestRel / 0.8;
  float cP = 0.5 * (cN + sqrt(cN * cN + 0.0225));
  float thinP = cP / (cP + 0.7);
  if (uBreak > 0.0) thinP = max(thinP, clamp(lam * uOver.y, 0.0, 1.0));

  /* Glow of the crests against the sun: an artistic term after the scheme of «Atlas» (Mihelich, Tcheblokov, GDC 2019), not a
     scattering integral. It grows with the height of the point, with the view toward the sun (V against S) and with the
     tilt of the normal away from the sun; thinP — a thin edge glows more. The colour is that of the sea: exp(−μ·path),
     μ — diffuse attenuation (waterMuD), path 1.5 m at a thin edge … 6 m in the body of a wave. The former term asked for
     N·S < 0: with the sun at 30° that held for ≤ 0.15 % of the pixels, and the crests did not glow.
     The slider «Glow from height» moves its lower edge along the wave; at two crest heights (hG = 2, the tallest crests) the
     strength stays the same. «Light in water» 0 or «Crest glow» 0 — no glow. */
  float hG = vWorld.y * uOver.x;
  if (uScatK > 0.0 && uGlow.x > 0.0 && hG > uGlow.y){
    float xS = max(-dot(V, S), 0.0), yS = 0.5 - 0.5 * dot(N, S);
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
  col += uSunB * glintOf(S, V, N, alpha2, varU, aPx, qB - ripOff, S.y > -0.05, uStorm, false);
#if WATER_LAMPS
  col += lampS;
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
      float wv = 0.5 + 0.5 * sin(depthHere * 8.0 - t * 1.5 + vnoise((rest + uOrg) * 0.6) * 6.0);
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
