/* The surface of the sea at a pixel, the same for both sides of it: scene/water.frag draws it for an eye in the air, scene/waterbelow.frag for an eye in the water. restAt, wavesAt and roughAt, called one after another, fill the
   values below; between them the shader itself gives the steps to the next pixels, dQx, dQy: over the screen and by the triangles they are found in different ways. Here also what both sides ask: the glints, the lamps, the
   objects of the host along a ray, the glow of the plankton */
uniform sampler2D uFoamTex;   /* uWaves, uHeights, uL1 are declared in LIGHTING */
uniform sampler2D uJac;   /* components of the smoothed Jacobian (A, B, C) on the coarse cascade tile */
/* Per-frame constants from JS (common/scene/celestial.js, common/scene/env.js): the direct beam of the light (with clouds); the sky at the horizon
   opposite the light; the body of average water seen straight down. uSunW — strength of the light, 0 where the sun gives way to the moon */
uniform vec3 uSunB, uSkyAnti, uLsea;
uniform float uSunW;
/* The number 4 the compiler does not know: main takes it from the side of the noise tile, 512 texels (webgl/scene/programs.js). A loop with a known bound, also one from a uniform, is written out
   as many times, and the machine code of the shader was 1.7 times longer. If the side of the tile changes, the shift in main changes with it */
int FOUR = 4;
uniform float uBio;       /* glow of the plankton at night, 0 — none */
uniform vec3 uBioC, uBioD;   /* its colour from under the surface and from the depth of the cloud */
uniform vec3 uBioS;       /* sparks: share of the skin of the water where the wind shear reaches the threshold; brightness of one; share of the light in large sparks */
uniform vec3 uBioT;       /* powers that turn the foam into the flash and the bubbles into the trail; 1 / foam of a fresh breaker */
uniform float uFoamK, uHs, uJT, uBreak, uTex;   /* uTex: the «Foam texture» slider; uJT — foam birth Jacobian threshold (downwind) */
uniform float uFoamAmt;   /* the «Foam» slider: gain on the displayed density, 1 — default, 0 — no foam */
/* Ripples of the frame (webgl/scene/ripples.js): layers — two bands of length × two directions of travel; uRipL — direction (x, z) and 1/side of the tile, 1/m */
uniform float uRipCap;   /* strength of the capillaries: less in strong wind; 0 — no water is near enough for them (webgl/scene/ripples.js) */
#if !NOISE_LAYER   /* else common/noise.glsl has it */
uniform sampler2DArray uRipM;
#endif
/* uRipM: the fourth layer — phase of the waves that carry capillaries (scene/ripmap.frag) */
uniform vec4 uRipL[4];
uniform vec4 uRipB[3];   /* the bands: weight; shares of the variance in the first and in the second pair of levels; how much stronger they rock the foam */
uniform float uAniso;    /* limit of the anisotropic filter, 1 — none */
uniform float uLostK;    /* FFT waves: footprint for uLostVar in shares of its long side (render.js) */
/* Glints: drift D in level-0 cells (D / GLINT_CELL) and time × GLINT_HZ — integer and fractional parts, from JS */
uniform ivec2 uGlintDi;
uniform vec2 uGlintDf;
uniform int uGlintTi;
uniform float uGlintTf;
uniform vec2 uWindD;    /* direction of the wind */
uniform vec4 uOver;     /* 1 / (half of Hs + 0.3 m); 1 / (0.25 of Hs of the wind waves + 0.2 m); 1 / (0.96 of the radius of the mesh); 1 / (2 − uGlow.y): divisions of the frame, not of the pixel */
uniform float uFoamN;   /* side of the foam texture (FOAM_N) */
uniform vec2 uGlow;      /* crest glow: strength (0 — off); height it starts from: 0 — mean level, 1 — half of Hs, −1 — trough */
uniform vec4 uBub;       /* bubbles: backscattering of a fresh cloud, 1/m; depth of the lower layer, m; stretch along the wind; unevenness */
/* Objects of the host seen through the surface and in it: their pictures (scene/objpack.frag), uPicA — for the refracted ray, uPicB — for the reflected one; their cameras */
uniform float uObjOn;
const float FOAM_SHADE = 2.5;      /* the largest shade of the foam in its pass (scene/waterfoam.frag) */
const bool WATER_OBJECTS = true;   /* false on a page without a host: the search for objects is not in the program at all (webgl/scene/programs.js) */
uniform sampler2D uPicA, uPicB;
uniform mat4 uVPa, uVPb;
uniform vec3 uEyeB;
uniform vec3 uCam;
uniform float uRipR;     /* slope variance of the sea beyond the FFT waves (rippleRest, common/scene/frame.js); the shown ripples are a part of it */
uniform float uGlint;    /* the «Sun glitter» slider: multiplier of the sparkle share in the glint lobe, 0 — no sparkles, smooth lobe */
uniform vec2 uRipFar;    /* the part of uRipR that the ripples do not show: waves of metres that the FFT has less of than the sea; waves under 1.1 cm */
uniform vec2 uShape;     /* how much the crests of the shortest FFT waves add to the fine ripples (rippleRide, common/ocean/spectrum.js); 0.8 / spread of the compression of the third cascade */
uniform float uRipAmp;   /* √(slope variance of the ripples / 8) (ripSum, common/scene/ripples.js) */
uniform vec3 uGust;      /* gusts: shift along and across the wind, m (common/scene/world.js); contrast (gustK) */
uniform vec2 uPatPos;    /* drift for the pattern of the foam: uDriftPos with a zero near the camera (common/scene/world.js) */
uniform float uLostVar[16];   /* its part averaged by a pixel of size 0.05·2^m m (spectrum.js) */
/* 1 — with the light of the lamps of a host; the chunk common/lamps.glsl then stands right here (webgl/scene/programs.js) */
#define WATER_LAMPS 0
/* The pixel. S — to the light, V — to the eye, dist — way to it, m; N — normal of the drawn surface */
vec3 S, V, N;
float dist;
vec2 rest, qL, qB, wdL;            /* rest point; it without the shift of the lip; point of the patterns; direction of the lip */
float lam;                         /* shift of the lip, m */
vec2 dQx, dQy;                     /* step of qB to the next pixel along the row and along the column */
float fpx, fpR, aPx;               /* size of the pixel on the water, m: sum over the axes, long side; its area, m² */
vec2 uv1, uv2, uv3;                /* places in the tiles of the cascades */
float tC1, tC2, tC3;               /* sides of their cells, m */
vec4 n1;                           /* slopes and Jacobian terms of the first cascade */
float sx, sz, h00, h01, h10, h11;  /* slopes of all the cascades; H', the map from the rest point to the drawn one */
vec2 zc;                           /* added height slope (drop of the leaning top) */
vec2 ripOff;                       /* foam shift by ripples, m */
vec2 ripS;                         /* slope of the ripples */
float lm, lostF;   /* size of the pixel on the water, log2 of it over 5 cm; slope variance of the FFT waves finer than it */
float ripVar, inPix, ripJ, gust;   /* variance of the shown ripple slope; share of the normal spread between pixels that the filters have not counted yet; compression by ripples: below 1 — foam is denser; gusts (gustK) */
float nvL, varU, alpha2;           /* where the normal at the top of a crest is bent back; slope variance hidden in the pixel; the same as roughness of the glint */

/* Ripples: waves from 3.2 m to 1.9 cm, counted by an FFT of their own (webgl/scene/ripples.js) in three layers, a layer per range of lengths. How steep they are at a wind is measured there; uRipAmp — their slope
   spread / √8, uRipB what a band has of it: with all bands shown their weights squared add up to 8.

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
/* The strength of the ripples goes by patches of a few metres that the current carries: RIP_CELL — cell of their noise, m; RIP_PATCH — contrast, ln of the variance per unit of the noise */
const float RIP_CELL = 2.2, RIP_PATCH = 2.8;
const float RIP_MOD = 2.5;   /* how much the large waves change the ripples (wavesAt) */
uniform float uRipGrain;   /* fading ripples are amplified: the share W of the variance is shown as W^(1 − uRipGrain), or the far water turns matte: 0.2 (by eye), in strong wind none, there the sea far away is grey and even */
const float RIP_SIDE = 512.0;   /* side of a layer, texels (webgl/scene/ripples.js) */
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
  return vec3(12.0 * (a.xy - 0.5), 8.0 * a.z - 4.0);
}
/* Slope of the capillaries that run before the crests of steep waves of 3.5–9 cm, at the same speed: ten to a wave, 4–9 mm long, strongest right before the crest and fading down the front.
   Their steepness by that of the wave — measured in a channel (Fedorov, Melville, Rozenberg 1998, fig. 5–7): 0.02 at a·k = 0.16, 0.06 at 0.2, none below 0.1. So the wind decides where they are:
   almost none at 3 m/s, on an eighth of the surface at 5, a quarter at 7 and half at 14, many of them faint. t — the fourth layer, gust — gustK, px — steps per pixel: seen only from a few metres */
vec2 capillaries(vec3 t, float gust, vec2 dx, vec2 dy){
  vec2 q = 0.1 * t.xy * sqrt(gust);
  float ak = length(q), s = clamp((ak - 0.1) / 0.1, 0.0, 1.3), side = clamp(0.25 * t.z, -1.0, 1.0);
  vec2 e = uWindD * sqrt(1.0 - side * side) + vec2(-uWindD.y, uWindD.x) * side;
  float keep = 1.0 - smoothstep(0.0015, 0.003, abs(dot(dx, e)) + abs(dot(dy, e)));
  if (s * keep <= 0.0) return vec2(0.0);
  float a = atan(q.y, q.x);
  if (a < 0.0) a += 6.2831853;   /* 0 — the crest, π — the trough before it, 2π — the next crest */
  float env = smoothstep(0.2, 1.0, a) * exp(-0.45 * (a - 1.0)) * (1.0 - smoothstep(5.0, 6.2, a));
  return e * (0.06 / 0.34 * s * s * keep * env * sin(10.0 * a));   /* 0.34 — rms of env·sin over the wave */
}
/* p — water point, dx, dy — its steps per pixel. Returns the height gradient dh/dp at level slope 1.
   crest — compression of the waves of 0.8–7 m here, 0.8 to its spread. vis — the shown variance (8 — all levels in full); far — the part of it read through the mip levels.
   orb — for the foam that the ripples rock: xy — shift of the water toward their crests (slope / wave number), z — its compression, both at level slope 1. cap — slope of the capillaries, as it is */
vec2 rippleG(vec2 p, vec2 dx, vec2 dy, float gust, float crest, out vec3 orb, out float vis, out float far, out vec2 cap){
  cap = vec2(0.0);
  vec2 g = vec2(0.0);
  orb = vec3(0.0);
  /* The pattern is bent by metres over tens of metres: the repeats of the tiles do not stand in rows */
  p += 5.0 * (noiseAt((p + uOrg) / 1600.0, 0.0).rg - 0.5);
  float cA = 0.0;   /* compression by the longer ripples here */
  vis = 0.0; far = 0.0;
  /* sides of the pixel footprint on the water, m; in noise cells they are s·1.26 times larger (the mean of the stretch 1.6 over directions) */
  float e = 0.5 * (dot(dx, dx) + dot(dy, dy)), ar = abs(dx.x * dy.y - dx.y * dy.x);
  float M = sqrt(e + sqrt(max(e * e - ar * ar, 0.0))), m = max(ar / max(M, 1e-9), M / uAniso);
  for (int b = 0; b < 3; b++){
    float s = b == 0 ? 0.557 : b == 1 ? 2.67 : 15.2;                              /* 8·s — wave number of the middle of the band */
    /* the four levels of the band, by two points of its middle */
    vec2 q = b == 0 ? vec2(0.616, 1.4) : b == 1 ? vec2(3.06, 6.43) : vec2(15.4, 41.8), k1 = ripKeep(q.x * m, q.x * M), k2 = ripKeep(q.y * m, q.y * M);
    float K = (uRipB[b].y * k1.x * k2.y + uRipB[b].z * k2.x * k1.y) / (k1.y * k2.y), wB0 = uRipB[b].x;
    float wT = smoothstep(0.01, 0.04, K);
    if (wT <= 0.0) break;                                        /* the finer band is even less visible */
    float wA = wT * pow(K, -0.5 * uRipGrain), wB = 0.0;
    {
      int l = b;
      vec4 L = uRipL[l];
      mat2 A = mat2(L.x, -L.y, L.y, L.x) * L.z;                   /* world → tile: x along the travel, y across it */
      wB = 1.0 - smoothstep(0.5, 1.0, M * L.z * RIP_SIDE);
      vec3 t = ripLayer(l, A * p, A * dx, A * dy, wB);
      if (b == 2) wB0 = uRipB[2].x * clamp(1.0 + 0.3 * cA, 0.3, 1.8);   /* fine ripples are steeper on the crests of the longer ones */
      else cA += 0.7 * t.z;
      /* the ripples below 62 cm ride on the crests of the waves of 0.62–7 m: the backs are smooth. The mean of their variance stays */
      if (b == 0) crest = exp(uShape.x * (clamp(crest + 0.6 * t.z, -3.0, 2.5) - uShape.x));
      else wB0 *= crest;
      vec2 gl = wA * wB0 * (L.xy * t.x + vec2(-L.y, L.x) * t.y);
      g += gl;
      if (b == 2 && uRipCap > 0.0 && M < 0.004) cap = uRipCap * capillaries(textureLod(uRipM, vec3(A * p, 3.0), 0.0).rgb * vec3(12.0, 12.0, 8.0) - vec3(6.0, 6.0, 4.0), gust, dx, dy);   /* a smooth phase: one fetch is enough */
      orb += wT * uRipB[b].w * vec3(gl / (8.0 * s), wB0 * t.z);        /* 8·s ≈ 2π·s·1.6: wave number of the second level */
    }
    wB0 = uRipB[b].x;
    float v = K * wA * wA * wB0 * wB0;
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
vec4 bsplineAt(sampler2DArray tex, float layer, vec4 o, vec2 w){
  vec4 s0 = textureLod(tex, vec3(o.xz, layer), 0.0), s1 = textureLod(tex, vec3(o.yz, layer), 0.0);
  vec4 s2 = textureLod(tex, vec3(o.xw, layer), 0.0), s3 = textureLod(tex, vec3(o.yw, layer), 0.0);
  return mix(mix(s3, s2, w.x), mix(s1, s0, w.x), w.y);
}

/* Breaking shift length at rest point p (m, along the breaking direction n) — the same as in water.vert; textureLod
   fetches only at fixed levels: the function is called in a branch. */
float lipAtRest(vec2 p){
  return breakLam(uJac, p / TILE1_M, breakH(uHeights, p, TILE1_M), uBreak, uHs);   /* the same shift as in water.vert (common/breakfield.glsl) */
}

/* Distant glint sparkles: a finite number of specular points in a pixel. The smooth lobe assumes there are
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
   Counted once per cell of a pixel or a little more with smooth interpolation between cells (Zirr, Kaplanyan 2016): a sparkle
   finer than a pixel near the camera spreads over several pixels with a lower peak; without this every sparkle would be
   one pixel with a hard edge, equally bright at the boat and at the horizon. Mean per pixel — lam: a cell of area
   a·side² gets a·lam, the cell's contribution is divided by a. The cell's random numbers change GLINT_HZ times per second
   (own phase), smoothly between changes. */
float glintCount(vec2 p, float side, float lam){   /* p — water point without drift D (qB − ripOff) */
  float sd = max(side, 1e-5);
  float lv = max(log2(1.2 * sd / GLINT_CELL), 0.0);   /* a sparkle is one or two pixels wide: spread over 3–4 they ran together */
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
    /* hash22I of a cell shifted by its number, by the time and by the level: the products with HK1, HK2 are sums, only the hash itself is multiplied for every cell (32-bit products are slow) */
    uvec2 HK = uvec2(HK1, HK2), q0 = uvec2(ci) * HK, qA = uvec2(lev * 131, 17) * HK, qB0 = uvec2(uGlintTi * 7 + lev * 57, uGlintTi * 3 + 91) * HK, qT = uvec2(7u, 3u) * HK;
    vec4 U0, U1, V0, V1, W, FT; vec2 fs = smoothstep(0.2, 0.8, fr);
    for (int k = 0; k < 4; k++){
      ivec2 o = ivec2(k & 1, k >> 1);
      vec2 w2 = mix(1.0 - fs, fs, vec2(o));
      uvec2 q = q0 + uvec2((k & 1) * int(HK1), (k >> 1) * int(HK2));
      /* time × GLINT_HZ = uGlintTi + uGlintTf; the change has the cell's own phase */
      float ph = uGlintTf + hash22Q(q + qA).x;
      float sf = floor(ph);
      q += qB0;
      if (sf > 0.5) q += qT;   /* the next moment: sf is 0 or 1 */
      vec2 r0 = hash22Q(q), r1 = hash22Q(q + qT);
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
/* Glint of a light on the rough surface: GGX lobe for a lamp, Gaussian facets for the sun and the moon (sun), Smith visibility, Schlick Fresnel. Returns the factor by which the irradiance of the light is multiplied. S — to the light, V — to the eye, N — normal turned to
   the eye: it already has ripples, roughness alpha2 — only what ripples and waves do not show in the pixel, varU. For the count of sparkles: aPx — area of the pixel on the water, m², x — water point without
   the drift. What belongs to the light: on — it may shine here at all; even — share of its sparkles that is smoothed out, 1 — none are counted; wet — light and eye are in the water, under the surface */
float glintOf(vec3 S, vec3 V, vec3 N, float alpha2, float varU, float aPx, vec2 x, bool on, float even, bool wet, bool sun){
  float NoL = dot(N, S), NoVg = max(dot(N, V), 1e-3);
  if (!(NoL > 0.0 && on)) return 0.0;
  vec3 Hs = normalize(S + V);
  float NoH = max(dot(N, Hs), 0.0), VoH = max(dot(V, Hs), 0.0);
  /* Rearrangements for FP16 (and more accurate in FP32): s2 = |N×H|² instead of 1 − NoH² (no subtracting close numbers),
     the GGX lobe D = r²/(π·α²) with r = α²/dg ≤ 1 (dg² at α² ~ 5·10⁻⁴ would go denormal, the reciprocal to Inf). */
  vec3 nxh = cross(N, Hs);
  mediump float s2 = dot(nxh, nxh);
  float pG = exp(-s2 / (max(1.0 - s2, 1e-4) * alpha2)) / (3.14159265 * alpha2);   /* slope density p(ζ) */
  /* The slopes of the sea are nearly Gaussian (Cox and Munk). The long tails of GGX make ripples turned far from the sun shine grey, like crumpled foil. A lamp keeps GGX */
  float Dg;
  if (sun) Dg = pG / max((1.0 - s2) * (1.0 - s2), 1e-4);
  else { mediump float rD = alpha2 / (alpha2 * (1.0 - s2) + s2); Dg = rD * rD / (3.14159265 * alpha2); }
  /* Sparkles: the lobe share of invisible waves (varU) at the band slightly finer than a pixel is replaced by point counting; where
     the lobe is set only by the sun disc size (floor 0.0005), the waves are drawn by ripples and there is no count. */
  /* Sparkles — reflection of a direct beam: clouds hide the sun, and sparkles fade with it; slider 0,
     full cloud cover — no count at all (uniform conditions). */
  if (uGlint > 0.0 && even < 1.0 && Dg > 1e-3){
    float sideP = sqrt(aPx);
    float nOct = max(log2(2.2 * sideP / 0.017), 1.0);
    float sigC = varU / nOct;
    float sG = min(uGlint * varU / (varU + 0.0005) * min(1.8 / nOct, 1.0), 1.0) * (1.0 - even);
    /* Sparkle probability — by the Gaussian slope distribution of the same variance (sea slopes by Cox–Munk are
       nearly Gaussian), for a lamp too: by the long tails of GGX rare sparkles would fall all over the water outside the path. */
    float lamG = 2.4 * pG * sigC;
    /* The count is only a multiplier of the lobe: mean count/λ = 1, and the mean brightness at any point of it is the same as of the smooth glint. The smooth part and the counted one take
       the same lobe: where they differ, dark spots and rings run along the slopes of the waves in the path of the sun. */
    /* At λ < 10⁻³ — smooth lobe, no count: rare single sparkles far from the sun path read as noise
       across the full frame width (threshold 10⁻³ removes ~80 % of them, sparkles in the path stay), and at very small λ a count of 0
       between sparkles made the path halo 3–5 levels darker than the smooth lobe. Mean brightness is the same. */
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
/* Light of the lamps in the air that enters the water at point p of the surface: irradiance of a horizontal plane under it */
vec3 lampsIn(vec3 p){
  vec3 c = vec3(0.0);
  for (int i = 0; i < uLampN; i++) if (uLampC[i].a <= 0.0){
    vec3 l;
    float d;
    vec3 E = lampRay(i, p, -1e-3, l, d);
    c += E * lampWin(d, uLampP[i].w) * max(l.y, 0.0) * 0.97;
  }
  return c;
}
/* The lamps at point p of the surface, by the same formulas whichever side of it the lamp and the eye are on. V — to the eye, N — normal turned to the eye, under — the eye is in the water; varU, aPx, x — as in
   glintOf. Returns what the facets send to the eye: a lamp on its side is mirrored, one on the other side shines through. foam — the light of the lamps for the foam: from above by the law of the sun there, from
   below as brightness of a white matte layer */
vec3 lampsOn(vec3 p, vec3 V, vec3 N, bool under, float varU, float aPx, vec2 x, out vec3 foam){
  vec3 c = vec3(0.0);
  foam = vec3(0.0);
  for (int i = 0; i < uLampN; i++){
    bool wet = uLampC[i].a > 0.0;
    vec3 l;
    float d;
    vec3 E = lampRay(i, p, wet ? 1e-3 : -1e-3, l, d), G = E * lampWin(d, uLampG[i]);   /* at the surface on the side of the lamp */
    E *= lampWin(d, uLampP[i].w);
    if (wet == under) c += G * glintOf(l, V, N, clamp(varU + 0.0005, 0.0005, 0.5), varU, aPx, x, true, under ? 1.0 : 0.0, under, false);   /* no sparkles from below: the water blurs them, as those of the sun */
    /* no facet turns a ray between these media farther than by the critical angle: beyond it the formula, which knows only the sizes of its cosines, gives a false glow at the sides of a lamp.
       The factor brings the light to zero there: a hard limit would draw an arc where the glow ends */
    else if (dot(l, V) < -1.0 / 1.33) c += G * smoothstep(1.0 / 1.33, 1.0 / 1.33 + 0.08, -dot(l, V)) * throughOf(l, V, -N, wet ? 1.33 : 1.0, wet ? 1.0 : 1.33, varU);
    foam += under ? E * (wet ? max(-l.y, 0.0) : max(l.y, 0.0) * 0.97) * 0.31831 : E * 0.55 * clamp((dot(N, l) + 0.4) / 1.4, 0.0, 1.0);
  }
  return c;
}
uniform vec3 uWhiteA;            /* brightness of a white matte object in the air */
/* underLit with the light of the lamps on the object */
vec3 objLit(vec3 col, vec3 p, float z, float blur, float keep){ return col * lampsReal(p, max(z, 1e-3), uWhiteA, underLit(vec3(1.0), p, z, blur, keep)); }
#else
#define objLit underLit
#endif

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
uniform vec4 uSeen[3];                       /* how far anything of the host is noticed through the water at all (sightThings, common/scene/sight.js): by brightness and as another tint, B, c, K of a limit, w of the first — by an eye in the water,
                                                m; the third: x — scattering of the mean water, 1/m, y — size of the largest details of the floor, m */
/* The farthest place of a ray worth looking at, m; y — its vertical part in the water. By the clearest water of the frame and half of the threshold: what is nearer is judged thing by thing (scene/objsee.frag) */
float seenEnd(float y){ return max(uSeen[0].x / (uSeen[0].y + uSeen[0].z * y), uSeen[1].x / (uSeen[1].y + uSeen[1].z * y)); }
/* What the water scatters on s metres: x — the share of the light that comes from around, 0.3 of it from so near that it blurs nothing, y — from how wide a spot, m: half of the contrast of a detail of that size is left by imageKeep (common/lighting.glsl), by the same law */
vec2 softOf(float s){ float t = uSeen[2].x * s; return vec2(0.7 * (1.0 - exp(-t)), 0.12 * s * sqrt(max(t, 3.0) / 3.0)); }
/* The ray from point p along d meets what is in the picture between the metres r of it. The picture shows the things as through flat water, and a wave only shifts them: so nothing is searched step by step. At a place of the ray the picture tells
   how far the thing seen there is, and the ray goes on to that distance, a few times; first from the place first, for what stands right under the surface, then from the end, where the ray meets the ground. If the ray has gone behind a thing, the thing is taken:
   what the picture hides there is not known. px — m that a pixel takes at the surface and by how much it grows with every metre: what is blurred is read from the mips; soft — of the way in the water too. Returns the colour, a — how much of
   the pixel it covers; hit — the way to it, m */
int gHit;   /* objMeet: 0 — the ray has met a thing; else hit is only a guess by the places around, at a low angle wrong by tens of metres: 1 — at a ledge, 2 — where the picture has nothing at all, over the ground that is the edge of its picture */
vec4 objMeet(vec3 p, vec3 d, vec2 r, float first, vec2 px, bool soft, bool up, out float hit){
  hit = r.y; gHit = 0;
  if (r.x >= r.y) return vec4(0.0);
  pathOf(p, d, r, up);
  float w = 0.0, z = 1.0, s = first;
  bool met = false;
  for (int i = 0; i < 2 * FOUR - 1 && !met; i++){
    if (i == FOUR - 1) s = r.y;
    vec3 q = pathGo(s);
    ivec2 at = ivec2(clamp(q.xy, 0.0, 0.9999) * uObjP.xy);
    w = up ? texelFetch(uPicB, at, 0).a : texelFetch(uPicA, at, 0).a;
    z = q.z;
    if (w <= 0.0){ if (i < FOUR - 1) i = FOUR - 2; else { gHit = 2; break; } continue; }   /* nothing here: from the end, or nothing at all */
    float g = z - 1.0 / w;                                                    /* so far behind the thing the ray is here, m */
    gHit = abs(g) < 0.1 + 2.0 * uObjP.z * z ? 0 : 1;
    met = gHit == 0 || (i == 2 * FOUR - 2 && s - g < r.y + 0.3);   /* the last time — also at a ledge, where the ray goes to and fro between two distances */
    hit = clamp(s - g, r.x, r.y);
    if (!met) s = hit;
  }
  if (!met) hit = r.y;
  vec3 q = pathGo(s);
  float t = z * uObjP.z, l = max(log2((px.x + px.y * s) / t), 0.0);           /* t — a texel there, m */
  vec4 c = met && l < 0.5 ? (up ? textureLod(uPicB, q.xy, 0.0) : textureLod(uPicA, q.xy, 0.0)) : (up ? textureLod(uPicB, q.xy, l) : textureLod(uPicA, q.xy, l));
  if (soft){
    vec2 b = softOf(s);
    float l2 = max(log2(b.y / t), l);
    c = mix(c, up ? textureLod(uPicB, q.xy, l2) : textureLod(uPicA, q.xy, l2), b.x);
  }
  if (c.a * z < 0.02) return vec4(0.0);
  if (!met){   /* the ray has met none, but the blurred picture brings the edge of one: how far it is the nearest places around tell that have it */
    float o = max(exp2(ceil(l)), 1.0);
    w = 0.0;
    for (int i = 0; i < 2 * FOUR; i++){
      vec2 e = o * (i < FOUR ? 1.0 : 3.0) * vec2((i & 1) == 0 ? 1.0 : -1.0, (i & 2) == 0 ? 1.0 : -1.0);
      ivec2 at = ivec2(clamp(q.xy * uObjP.xy + e, vec2(0.0), uObjP.xy - 1.0));
      w = max(w, up ? texelFetch(uPicB, at, 0).a : texelFetch(uPicA, at, 0).a);
    }
    if (w <= 0.0) w = 1.0 / z;
    hit = clamp(s - z + 1.0 / w, r.x, r.y);
  }
  float k = c.a / w;   /* the presence is that of a thing by 1 / its distance */
  return k < 0.02 ? vec4(0.0) : vec4(c.rgb / k, min(k, 1.0));
}
/* The rest point of the pixel: rest0, lip0 — rest point and shift of the lip between the nodes of the mesh */
void restAt(vec2 rest0, vec2 lip0){
  /* Exact rest point of the pixel. The lip shifts vertices unevenly at cell scale, and the rest point rest0,
     interpolated over a triangle, lies on the water piecewise linearly: textures stretch with the triangles,
     break at edges and creep when vertices shift. The lip is known as a function of the rest point
     (lipAtRest) and points along the wave, so the rest point is found in the pixel: from the point without the lip
     qL = rest0 + lip0 (its interpolation is almost exact: only wave displacement remains in it, smooth at cell
     scale) solve lam = lip(qL − n·lam) along the breaking direction n at qL (smooth: constant over the solve), two secant
     steps from the interpolated shift. At a fold the solution nearest to it is taken. The found point
     rest replaces rest0 in all fetches below. Where there is no lip, rest = rest0. */
  qL = rest0 + lip0;
  rest = rest0;
  wdL = vec2(0.0); lam = 0.0;
  if (dot(lip0, lip0) > 1e-8){   /* a shorter shift gives lam below 1e-3, and nothing is done with it */
    wdL = breakDir(uJac, qL / TILE1_M, uWindD);   /* direction of the breaking shift */
    lam = dot(lip0, wdL) / max(dot(wdL, wdL), 0.01);   /* wdL is not a unit vector (breakfield.glsl) */
  }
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
  qB = rest;   /* foam pattern and ripple point: the rest point (the stretch of the surface — in the pattern copies, foamCopies) */
}
/* The waves at it: normal, ripples, gusts. p — the drawn point; ripples — false for the foam (scene/waterfoam.frag), which is drawn without them: the water rocks it on its own */
void wavesAt(vec3 p, bool ripples){
  fpx = length(abs(dQx) + abs(dQy));   /* metres per pixel (along the foam pattern); computed outside branches */
  /* Pixel size for ripples and glint: the major axis of the pixel footprint on the water. fwidth adds the moduli of the derivatives
     along the two screen axes and overstates the footprint 1.4–2 times: ripple levels faded earlier than ~3 pixels,
     and with them the glint sparkles at the boat. Density fetches, noise and the floor still follow fpx; the foam pattern — fpS (below). */
  fpR = max(length(dQx), length(dQy));

  /* Normal and Jacobian from the FFT cascades */
  uv1 = rest / TILE1_M; uv2 = tile2(rest); uv3 = tile3(rest);
  /* derivatives — here, outside branches; the normal fetches are needed only where the B-spline does not fully replace them */
  vec2 g1x = dQx / TILE1_M, g1y = dQy / TILE1_M, g2x = tile2(dQx), g2y = tile2(dQy), g3x = tile3(dQx), g3y = tile3(dQy);
  n1 = vec4(0.0);
  vec4 n2 = vec4(0.0), n3 = vec4(0.0);
  float c1 = 0.0, c2 = 0.0, c3 = 0.0;
  /* Up close (texture cell larger than a pixel) — a cubic B-spline instead of a bilinear fetch: bilinear
     magnification has kinks in the slopes on the cell grid, fixed in the world; waves running through it make the kinks
     visible as stationary lines across the wind. The implicit-level fetches stay here, outside branches. */
  tC1 = TILE1_M / TEX_N; tC2 = TILE2_M / TEX_N; tC3 = TILE3_M / TEX_N;
  float wB1 = 1.0 - smoothstep(0.5 * tC1, tC1, fpx), wB2 = 1.0 - smoothstep(0.5 * tC2, tC2, fpx), wB3 = 1.0 - smoothstep(0.5 * tC3, tC3, fpx);
  if (wB1 < 1.0){ n1 = textureGrad(uWaves, vec3(uv1, 0.0), g1x, g1y); c1 = textureGrad(uHeights, vec3(uv1, 0.0), g1x, g1y).x; }
  if (wB2 < 1.0){ n2 = textureGrad(uWaves, vec3(uv2, 1.0), g2x, g2y); c2 = textureGrad(uHeights, vec3(uv2, 1.0), g2x, g2y).x; }
  if (wB3 < 1.0){ n3 = textureGrad(uWaves, vec3(uv3, 2.0), g3x, g3y); c3 = textureGrad(uHeights, vec3(uv3, 2.0), g3x, g3y).x; }
  if (wB1 > 0.0){
    vec4 o; vec2 w;
    bsplineTaps(uv1, o, w);   /* same taps and weights for slopes and for the Jacobian */
    n1 = mix(n1, bsplineAt(uWaves, 0.0, o, w), wB1);
    c1 = mix(c1, bsplineAt(uHeights, 0.0, o, w).x, wB1);
  }
  if (wB2 > 0.0){
    vec4 o; vec2 w;
    bsplineTaps(uv2, o, w);
    n2 = mix(n2, bsplineAt(uWaves, 1.0, o, w), wB2);
    c2 = mix(c2, bsplineAt(uHeights, 1.0, o, w).x, wB2);
  }
  if (wB3 > 0.0){
    vec4 o; vec2 w;
    bsplineTaps(uv3, o, w);
    n3 = mix(n3, bsplineAt(uWaves, 2.0, o, w), wB3);
    c3 = mix(c3, bsplineAt(uHeights, 2.0, o, w).x, wB3);
  }
  float c  = c1 + c2 + c3;
  sx = n1.x + n2.x + n3.x; sz = n1.y + n2.y + n3.y;
  float a = n1.z + n2.z + n3.z, b = n1.w + n2.w + n3.w;
  float J  = (1.0 - a) * (1.0 - b) - c * c;
  aPx = abs(dQx.x * dQy.y - dQx.y * dQy.x);   /* area of the pixel footprint on the water, m² */
  /* slope variance of the FFT waves finer than the pixel */
  lm = clamp(log2(max(max(fpR * uLostK, aPx / max(fpR, 1e-6)), 1e-4) / 0.05), 0.0, 15.0);   /* 0 — 5 cm, 3 — 40 cm */
  int li = int(floor(lm));
  lostF = mix(uLostVar[li], uLostVar[min(li + 1, 15)], lm - float(li));
  /* Normal of the drawn surface: the slopes are in rest coordinates and go through the horizontal Jacobian H' of the map
     rest point → drawn point: N ∝ (−adj(H')ᵀ·∇z, det H'). H' = I − [[a, c], [c, b]] for the waves; the breaking shift
     n·lam(p) adds n·∇lamᵀ, and the drop of the leaning top −0.25·lam·q adds to the height slope ∇z. ∇lam — from the
     smooth fields (common/breakfield.glsl): the slope of the large wave and dφ/dq; the mask gradient is neglected.
     Formerly the leaning front took the flat normal of the triangle (one per triangle): over the wide smooth breaking
     field the mesh triangles showed in the glitter as a comb. */
  h00 = 1.0 - a; h01 = -c; h10 = -c; h11 = 1.0 - b;   /* H': rows x, z of the drawn point, columns x, z of rest */
  zc = vec2(0.0);
  if (uBreak > 0.0 && lam > 1e-3){
    vec2 sB = textureLod(uWaves, vec3(rest / TILE1_M, 0.0), 0.0).xy + textureLod(uWaves, vec3(uv2, 1.0), LODJ).xy;   /* slope of the large wave */
    float qR = max(breakH(uHeights, rest, TILE1_M) * uOver.x, 0.0);
    vec2 gq = qR > 0.0 ? sB * uOver.x : vec2(0.0);
    vec2 gL = uBreak * (0.25 * uHsW + 0.2) * BRK_GAIN * breakAmp(uJac, rest / TILE1_M) * breakPhiD(qR) * gq;   /* ∇lam */
    h00 += wdL.x * gL.x; h01 += wdL.x * gL.y; h10 += wdL.y * gL.x; h11 += wdL.y * gL.y;
    zc = -0.25 * (qR * gL + lam * gq);
  }
  float Jn = h00 * h11 - h01 * h10;
  ripS = vec2(0.0);   /* the normal is counted once, with the ripples */

  V = uCam - p;
  dist = length(V);
  V /= dist;

  /* Ripples: their slope from the tiles (rippleG), with the steps to the next pixel computed above, so the fetches may stand in a branch */
  ripOff = vec2(0.0);
  ripVar = 0.0;
  inPix = 1.0;
  ripJ = 1.0;
  gust = 1.0;
  if (ripples){
    gust = uRipR > 0.0 ? gustK(rest, uWindD, fpx) : 1.0;   /* ripple variance here to the mean one */
    /* The large waves carry the ripples unevenly: more of them on the crest and just before it, less in the trough. Their variance goes with the steepness of the large wave times RIP_MOD, 30° ahead of the crest:
       2–4 in the field, 2–10 in a tank (Hara et al. 2003, Uz et al. 2003). The mean stays 1: for a Gaussian sea that of the exponent is half its variance */
    float ahead = 0.87 * (a + b) - 0.5 * dot(vec2(sx, sz), uWindD);
    /* Foam and the torn water under it calm the ripples: in and between its threads they have a sixth of their variance. Without this they ran through the foam as if it lay on another layer */
    if (uFoamK > 0.0){
      float near8 = textureLod(uFoamTex, rest / TILE1_M, 3.0).r;
      /* with none on the mean of 8 m no finer level holds enough for the threshold */
      float lF = max(log2(fpx * uFoamN / TILE1_M), 0.0);
      if (lF > 3.0 || near8 > 1e-4) gust *= 1.0 - 0.85 * smoothstep(0.08, 0.6, uFoamAmt * textureLod(uFoamTex, rest / TILE1_M, lF).r);
    }
    gust *= min(exp(RIP_MOD * ahead - 0.455 * RIP_MOD * RIP_MOD * max(uLostVar[15] - lostF, 0.0)), 4.0);
    /* patches; 0.031 — variance of the noise, the mean stays 1; they fade where a pixel holds a cell */
    float bW = RIP_PATCH * (1.0 - smoothstep(0.15, 0.4, fpx / RIP_CELL));
    gust *= exp(bW * fnoiseDL((qB - uDriftPos) / RIP_CELL, noiseLod(fpx) - log2(RIP_CELL)).x - 0.5 * 0.031 * bW * bW);
    {
      vec3 orbR;
      float visR, farR;
      vec2 cap, gR = rippleG(qB, dQx, dQy, gust, uShape.y * (n3.z + n3.w), orbR, visR, farR, cap);
      inPix = 1.0 - 0.75 * farR / max(visR, 1e-3);   /* what the mip levels have lost is already in uRipR − ripVar */   /* ripples, like the foam pattern, without lip stretch */
      /* One normal for the glint and for the sky reflection: the same facets give both sun sparkles and sky play.
         Normals with different ripples gave sparkles only in the sun path, and the rest of the water looked satin-matte. */
      /* The ripple height lives in rest coordinates, so its slope reaches the drawn surface through the same Jacobian as
         the FFT slopes (the adjugate of H in N above): where a wave stretches the surface (back slope, trough) ripples are
         longer and flatter, where it compresses it (crest) — shorter and steeper. Added to the FFT slopes in rest
         coordinates they stretched into streaks along the wind where the surface is stretched. The shown variance
         changes by the mean squared stretch of H⁻¹. */
      ripS = gR * uRipAmp * sqrt(gust) + cap;
      float Jr = max(J, 0.3);
      ripVar = gust * uRipAmp * uRipAmp * visR * ((1.0 - a) * (1.0 - a) + (1.0 - b) * (1.0 - b) + 2.0 * c * c) / (2.0 * Jr * Jr);
      /* Foam rocks on the ripples: Gerstner orbital displacement (orbit radius equals ripple height), surface
         compression J = 1 + div displacement, within 0.5–2 (steep ripples would compress stronger).
         The displacement oscillates around zero and is centimetres: foam does not drift away, it moves
         back and forth in time with the running ripples and is denser on their crests. The levels fade with pixel size
         (in rippleG): far away there are no ripples on the foam. */
      ripOff = uRipAmp * orbR.xy;
      ripJ = clamp(1.0 - uRipAmp * orbR.z, 0.5, 2.0);
    }
  }
  vec2 sR = vec2(sx, sz) + ripS + zc;
  N = normalize(vec3(-(h11 * sR.x - h10 * sR.y), max(Jn, 0.15), -(h00 * sR.y - h01 * sR.x)));
}
/* What of the slopes the pixel does not show; dNx, dNy — change of N.xz to the next pixels */
void roughAt(vec2 dNx, vec2 dNy){
  /* Sun glint roughness α² — variance of slopes of waves that are not visible as facets in this pixel:
     - FFT waves shorter than a pixel (lostF, from the spectrum: spectrum.js);
     - what the ripples did not show: the Cox–Munk leftover uRipR (σ² = 0.003 + 0.00512·U minus FFT waves) less
       the shown ripples ripVar — ripple levels fade with pixel size, and their variance goes here.
       Up close all ripples are shown — the lobe is narrow, the glint breaks into sparkles on ripple facets; far away it goes
       into roughness — the path is wide and does not shimmer; at any distance the sum is the full variance of the sea;
     - normal spread inside the pixel (otherwise a facet whose normal changes over a pixel shimmers);
     - a small floor. */
  /* Slope spread the pixel does not show: FFT waves finer than the pixel, faded ripple levels, normal spread
     inside the pixel. For a normal changing linearly across the pixel, the variance inside the pixel is spread²/12;
     by the derivatives dFdx, dFdy this is (|dN/dx|² + |dN/dy|²)/12 (fwidth adds moduli and would give up to 6 times more).
     One variance for the glint (alpha2) and for the sky reflection (varU). */
  /* on the top of a crest the next pixel is already behind it: its normal says nothing about this one, and dark dashes ran along the crest */
  nvL = max(0.35 * abs(V.y), 0.02);
  float rim = smoothstep(0.5, 3.0, abs(dot(N, V)) / nvL);
  varU = lostF + uRipFar.x * min(lm / 3.0, 1.0) + gust * uRipFar.y + max(gust * (uRipR - uRipFar.x - uRipFar.y) - ripVar, 0.0) + rim * inPix * (dot(dNx, dNx) + dot(dNy, dNy)) / 12.0;
  alpha2 = clamp(varU + 0.0005, 0.0005, 0.5);
}
/* Is it the front slope of the large wave, where it breaks, 0…1 */
float frontAt(){
  vec2 sW = n1.xy + textureLod(uWaves, vec3(uv2, 1.0), LODJ).xy;
  return smoothstep(0.0, 0.25, dot(-sW, uWindD) * inversesqrt(1.0 + dot(sW, sW)));
}
/* Glow of the plankton: a cell flashes where the shear of the water is above its threshold, 0.02–0.3 Pa by species. In the open water the shear is ten times below it, in a breaker
   (~0.8 W/kg, ~0.9 Pa) far above: all the cells flash at once, and spend their light. So it is brightest at the moment of the collapse, fades in about half a
   second, faster than the foam, and leaves a short dim trail that falls apart into sparks. The deeper layers are blurred: the water scatters the light into a soft halo.
   The wind drags the skin of the water at ~0.1 Pa, about the threshold: in fresh wind single sparks flash over the sea, calm water stays dark.
   sh — where the deeper layers are seen beside the point, m of a metre of depth; front — of frontAt; tx1 — cell of the foam, m */
vec3 bioGlow(vec2 sh, float front, float tx1){
  vec2 pT = qB - ripOff - uPatPos;
  float turb = 0.0, deep = 0.0;
  if (uFoamK > 0.0){
    vec2 uB = rest - ripOff;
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
  vec3 c = uBio * dn * (uBioC * (turb * (1.0 - 0.6 * one) + sp) + uBioD * deep);
  /* Sparks of the wind in three layers: the rarer, the brighter and the farther seen, 2 and 4 times. Beyond the last one their light goes on as a faint even shimmer (its strength by eye),
     or the sparks end in a ring around the camera */
  float pS = uBioS.x * gust * gPlk;
  return c + uBioC * uBioS.y * (bioSparks(pT, fpR, J, ar, pS, 0.3, 5.0, 1.0) + bioSparks(pT + 3.1, fpR, J, ar, pS, 1.2, 3.0, 4.0) + bioSparks(pT + 11.7, fpR, J, ar, pS, 5.0, 3.0, 16.0)
                             + 0.006 * min(pS, 1.0) * smoothstep(0.85, 2.65, fpR));
}
/* The normal at the top of a crest, turned back to the eye: after wavesAt (and roughAt, which looks at it as it is) */
void towardEye(){
  nvL = max(0.35 * abs(V.y), 0.02);
  float nv = dot(N, V);
  /* On the top of a crest the triangles stand out over the real wave, and its normal there turns away from the camera. It is bent back smoothly, over a range that follows the angle of the view: with a hard
     limit at the horizontal a bright line of the sky at the horizon ran along the crests, torn by the triangles */
  float nvB = clamp(nv, 0.0, 2.0 * nvL);
  if (nv < 2.0 * nvL) N = normalize(N + V * (nvL + nvB * nvB / (4.0 * nvL) - nv));
}
