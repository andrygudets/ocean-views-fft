/* The foam on the water, a pass of its own before the water, over the screen. It lays the foam itself, without its light;
   scene/water.frag lights it and mixes it with the water. In the water shader the foam took the most registers of all, and a card reserves them for every pixel, also where there is none.
   It is drawn without the ripples: the water takes it with a shift by its own and squeezes it, and by the squeezed density it tells where the foam is white and where the water shows (foamCover, scene/water.frag): the net of
   thin threads in melting foam is their work.
   frag, bits from the low ones: 8 — density with the pattern, 0.05…1.25, white from 0.18 to 0.8 (foamLook), 3 — what the lace holes leave, 4 — what the burst bubbles leave, 5 — whiteness of the fibres, 0.86…1.14, 5 — density without the
   pattern, for the age, by the root of its share of 2, 7 — shade (albedo of fresh foam with the pattern and the glint on the domes) / FOAM_SHADE; 0 — nothing is seen. Read by scene/water.frag: change them together
*/
uniform float uAgeK, uLaceK, uHoleOn;   /* the «Foam breakup» slider: multipliers of the age and lace thresholds, switch for gaps */
uniform float uJacMip;   /* 1 — uJac has mip levels */
uniform float uPixAng;   /* angle of one pixel at the frame centre, rad: 2·tan(fov/2) / H */
out highp uint frag;
/* Cubic B-spline of level 0, all 4 channels, in 4 bilinear fetches (like bspline in water.vert,
   here — hardware textureLod weights). textureLod only: can also be called inside branches. */
vec4 bspline4(sampler2D tex, vec2 uv){
  vec4 o; vec2 w;
  bsplineTaps(uv, o, w);
  vec4 s0 = textureLod(tex, o.xz, 0.0), s1 = textureLod(tex, o.yz, 0.0), s2 = textureLod(tex, o.xw, 0.0), s3 = textureLod(tex, o.yw, 0.0);
  return mix(mix(s3, s2, w.x), mix(s1, s0, w.x), w.y);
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
   x: density with the pattern, white from 0.18 to 0.80; y: brightness, z: fibre texture.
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
  float mass = d + (T - 0.5) * (0.15 + 0.85 * (1.0 - d)) * min(d / 0.3, 1.0);
  return vec3(mass, (0.86 + 0.28 * T) * (1.0 + 0.35 * fine), T);   /* fibres are visible inside dense foam too */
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
uniform float uBrkLow;   /* the mask of breaking of even water, 0 but in light wind (webgl/ocean/ocean.js) */
void main(){
  frag = 0u;
  if ((texelFetch(uPlace, ivec2(gl_FragCoord.xy), 0).g & 0x4000u) == 0u) return;   /* no foam in the whole cell (scene/waterplace.vert) */
  if (!fromMesh(gl_FragCoord.xy)) return;
  /* A first look, a little beside the exact point: neither foam nor a breaking crest about. Most of the sea leaves here, or below: what comes after costs ten times more */
  float fp0 = length(abs(gX) + abs(gY));
  if (uFoamAmt * textureLod(uFoamTex, vRest / TILE1_M, max(log2(fp0) + 0.5, 1.5)).r < 0.004 && !(uBreak > 0.0 && textureLod(uJac, vRest / TILE1_M, max(log2(fp0 / 3.9) + 1.0, 2.0)).a > max(uBrkLow, 0.001)) && uJacMip > 0.5) return;
  FOUR = NOISE_SIDE >> 7;
  dust = min(hash21(gl_FragCoord.xy), 0.999);
  S = uSun;
  restAt(vRest, vLip);
  dQx = gX; dQy = gY;
  float tx1 = TILE1_M / uFoamN;
  fpx = length(abs(dQx) + abs(dQy));
  vec2 pT = qB - uPatPos;
  /* Texture at zero (uTex = 0) is switched off completely: neither shape noise nor contour warp. */
  float rampU = smoothstep(0.0, 0.1, uTex);
  vec2 wp1 = vec2(0.0);
  /* the «Foam» slider boosts the displayed density; foam itself is computed without it (foam.frag). At zero this pass is not drawn at all */
  float fPers = 0.0;
  vec2 gJx = dQx / TILE1_M, gJy = dQy / TILE1_M;   /* steps of the tile coordinate, for the foam and for the Jacobian */
  if (textureLod(uFoamTex, rest / TILE1_M, 3.0).r > 1e-4 || fpx > 4.0){
    if (rampU > 0.0)
      wp1 = 0.35 * tx1 * rampU * vec2(fnoise(pT / (1.3 * tx1), fpx / (1.3 * tx1)), fnoise(pT / (1.3 * tx1) + 7.7, fpx / (1.3 * tx1)));
    fPers = uFoamAmt * foamDens(uFoamTex, (rest + wp1) / TILE1_M, gJx, gJy, tx1, fpx);
  }

  /* neither foam to be seen nor a breaking crest: before the waves are counted */
  if (fPers <= 0.03 && !(uBreak > 0.0 && (uJacMip < 0.5 || uBreak * textureLod(uJac, rest / TILE1_M, max(log2(fpx / 3.9) + 1.0, 2.0)).a > max(uBreak * uBrkLow, 0.001)))) return;
  wavesLong();   /* the coarse cascade tells whether there is white water; the others are counted only where something is drawn */

  /* Foam from the accumulated texture: born on the crest, melts behind it.
     Fetch coordinates are slightly warped by noise so the contour does not repeat texture cells. */
  /* Accumulated drift D carries the pattern with the foam (foam.frag advects it frame by frame): density is taken
     at rest point rest, and the pattern — at pT = qB − D (qB — below). The contour warp is also by pT; the density
     fetch itself — at rest + wp1. Wind speed and angle enter D through the integral, not through the current U·t.
     */
  /* Foam density and pattern are both at the exact rest point; the stretch of the surface there by the waves and
     the breaking shift is met by the copies of the pattern (foamCopies, below). A pattern point pulled toward the
     unshifted position by a per-vertex weight jumped by metres where that weight changed, and stretched the pattern
     behind the crest. */
  /* White water — only a narrow breaking zone on the front slope at the very crest (moves with the crest):
     the crest breaks slightly behind the point (against the wave direction), no farther than ~1.8 m. The trail behind the crest
     is given by accumulated foam, not by this strip. */
  vec2 wd = uWindD;
  float stp = 0.6;   /* fetch step, m */
  /* Slope of the large wave (front, below) — before the breaking fetches: white water only on the front slope and with
     a non-zero slider; in the other pixels three fetches (5 Jacobian fetches each) are not needed. Derivatives
     of the tile coordinates — here, outside branches: at the three points they are the same as at rest (constant shift). */
  float front = uBreak > 0.0 ? frontAt(uv2) : 0.0;
  float ww = 0.0;
  /* White water is at most uBreak·front; below 0.0401 it is invisible: the foam look (foamLook) at such density is 0
     exactly, and the age does not change with it (2·0.0401 < 0.7·uAgeK). Fetches — only above the threshold; distant points —
     only if they can raise the maximum. */
  if (uBreak * front > 0.0401){
    ww = 0.9 * breakAt(rest - wd * stp, fpx, gJx, gJy);
    if (ww < 0.65) ww = max(ww, 0.65 * breakAt(rest - wd * 2.0 * stp, fpx, gJx, gJy));
    if (ww < 0.4) ww = max(ww, 0.4 * breakAt(rest - wd * 3.0 * stp, fpx, gJx, gJy));
  }

  if (fPers <= 0.03 && ww <= 0.0) return;
  wavesRest(false);

  /* Pixel size on the drawn surface for the foam pattern: distance × pixel angle over the cosine of the view to the large
     wave. No screen derivatives: they are constant over a triangle and jump at its edges by up to an octave, and they
     change with the place in the frame — detail switched by triangles and by a mere turn of the camera. Where the pixel
     grows to 1 m the wave slope gives way to the mean plane: far away the waves between pixels are not resolved. */
  float pxD = dist * uPixAng, g0 = max(abs(V.y), 0.02);
  vec2 sL = (n1.xy + textureLod(uWaves, vec3(uv2, 1.0), LODJ).xy) * (1.0 - smoothstep(0.15, 1.0, pxD / g0));
  float fpS = pxD / max(abs(dot(normalize(vec3(-sL.x, 1.0, -sL.y)), V)), 0.5 * g0);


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
  if (wwF > 0.0 || (rampU > 0.0 && fPers > 1e-3)){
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
  if (dens <= 0.02) return;   /* foam is invisible up to a density of 0.0401 (numpy), and the ripples squeeze it at most twice; the haze over it the water takes from the field itself */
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
  float white = 1.0;   /* whiteness of the foam pattern at the point, without light: sets its weight against the water (below) */
  /* The foam look is computed only where there is foam; foamLook noise — only in the middle and near tiers.
     foamLook uses no derivatives, so the branch is safe. */
  if (dens > 1e-3){
    fl = vec3(dens, 1.0, 0.5);    /* far tier: density from the mip */
    /* at density up to 0.0401 the foam is invisible (checked in numpy): no noise needed; the ripples squeeze it at most twice */
    if (wT > 0.0 && dens > 0.02){
      vec3 flL = vec3(0.0);
      for (int k = 0; k < FOUR; k++){
        if (fwt[k] <= 0.0) continue;
        fw[k] = foamWarp(fq[k], wd, fpS);
        flL += fwt[k] * foamLook(fq[k], fw[k], dens, fpS);
      }
      fl = mix(fl, flL, wT);
      /* the whiteness of foamLook without its fine octaves: with details below ~10 cm the choice strewed melting foam with white and dark specks of the size
         of the bubbles, and hid them. In full from the default of the slider «Foam texture»; not where the fibres are finer than the pixel */
      white = 0.86 + 0.28 * flL.z;
    }
    foam = smoothstep(0.18, 0.80, 1.4 * fl.x);   /* for the holes: where the ripples squeeze it there is more than here */
  }

  /* Texture inside foam (slider uTex, 0 = even matte foam): fresh foam on the crest is almost even white;
     as it melts behind the crest, clumps appear, lace holes open, burst bubbles
     leave round bluish gaps with a thin light wall. Up close fresh foam is a raft of fine
     bubbles with weak sun glints on the domes. Every term — over the pattern copies, blended. */
  float foamShade = 1.0;
  float glint = 0.0, lace = 0.0;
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
      lace = (1.0 - smoothstep(holeTh - 0.24, holeTh + 0.18, tL)) * smoothstep(0.0, 0.15, age)
                 * (1.0 - smoothstep(0.12, 0.35, 0.8 * fpS));   /* holes leave with their pattern: without it tL = 0.5 is one even hole */
      lace *= clamp(0.85 + 1.1 * fnoise(pT * 0.45 + 23.1, 0.45 * fpS), 0.4, 1.0);   /* each hole has its own depth */
      lace *= uTex * wTex * uHoleOn;
      foam *= 1.0 - lace;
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

  float shade = 0.92 * mix(1.0, fl.y, uTex) * (1.0 + 0.12 * thick) * foamShade;   /* the water makes it duller with age */
  shade += 0.37 * glint;   /* the glint is lit by the sun alone, the foam by the sky too: so much of the one is the other */
  uint q = bits((fl.x - 0.05) / 1.2, 8), d = bits(sqrt(0.5 * max(fPers, 2.0 * whiteWater)), 5);   /* white water is as fresh as foam twice as dense */
  if (q != 0u) frag = q | bits(1.0 - lace, 3) << 8 | bits(burst, 4) << 11 | bits((white - 0.86) / 0.28, 5) << 15 | d << 20 | bits(shade / FOAM_SHADE, 7) << 25;
}
