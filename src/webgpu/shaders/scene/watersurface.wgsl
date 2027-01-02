/* The surface of the sea at a pixel, the same for both sides of it: scene/water.wgsl draws it for an eye in the air, scene/waterbelow.frag for an eye in the water. restAt, wavesAt and roughAt, called one after another, fill the
   values below; between them the shader itself gives the steps to the next pixels, dQx, dQy: over the screen and by the triangles they are found in different ways. Here also what both sides ask: the glints, the lamps, the
   objects of the host along a ray, the glow of the plankton */

/* Per-frame constants from JS (common/scene/celestial.js, common/scene/env.js): the direct beam of the light (with clouds); the sky at the horizon
   opposite the light; the body of average water seen straight down. sea.sunW — strength of the light, 0 where the sun gives way to the moon */

/* The number 4 the compiler does not know: fourNow takes it from the side of the noise tile, 512 texels. A loop with a known bound is written out as many times, and the machine code of the shader was 1.7 times longer. If the side of the tile
   changes, the shift changes with it. Whoever draws with this chunk calls fourNow first */
var<private> FOUR: i32;
fn fourNow() { FOUR = i32(textureDimensions(noiseT, 0).x >> 7u); }
/* Ripples of the frame (webgl/scene/ripples.js): layers — two bands of length × two directions of travel; sea.ripL — direction (x, z) and 1/side of the tile, 1/m */

/* ripMT: the fourth layer — phase of the waves that carry capillaries (scene/ripmap.wgsl) */

/* Glints: drift D in level-0 cells (D / GLINT_CELL) and time × GLINT_HZ — integer and fractional parts, from JS */

/* Objects of the host seen through the surface and in it: their pictures (scene/objpack.frag), picAT — for the refracted ray, picBT — for the reflected one; their cameras */

const FOAM_SHADE: f32 = 2.5;      /* the largest shade of the foam in its pass (scene/waterfoam.wgsl) */
override WATER_SEES: bool = false;      /* true — with the look into the water, at the floor and at the things that lie there */
override WATER_FOAM: bool = true;       /* false — for the cells without any foam (scene/cells.wgsl) */
override WATER_SKEW: bool = true;       /* false — without the skew of the waves, λJxz, where it is not ready from the blocks of 4 × 4: for the water seen from the air. Nobody sees that it is missing, and it costs a fetch of the heights for every cascade */
override WATER_WAKE: bool = false;      /* true — for the triangles near a body that makes waves (common/wakeat.wgsl): the others know nothing of them */
override WATER_OWN: bool = false;       /* true — with the ripples that such a body makes */
override WATER_OBJECTS: bool = false;   /* true — the program with the search for things of the host by the reflected rays */

/* 1 — with the light of the lamps of a host; the chunk common/lamps.glsl then stands right here (webgl/scene/programs.js) */
/* The pixel. S — to the light, V — to the eye, dist — way to it, m; N — normal of the drawn surface */
var<private> S: vec3f; var<private> V: vec3f; var<private> N: vec3f;
var<private> dist: f32;
var<private> rest: vec2f; var<private> qL: vec2f; var<private> qB: vec2f; var<private> wdL: vec2f;            /* rest point; it without the shift of the lip; point of the patterns; direction of the lip */
var<private> lam: f32;                         /* shift of the lip, m */
var<private> dQx: vec2f; var<private> dQy: vec2f;                     /* step of qB to the next pixel along the row and along the column */
var<private> fpx: f32; var<private> fpR: f32; var<private> aPx: f32;               /* size of the pixel on the water, m: sum over the axes, long side; its area, m² */
var<private> uv1: vec2f; var<private> uv2: vec2f; var<private> uv3: vec2f;                /* places in the tiles of the cascades */
var<private> tC1: f32; var<private> tC2: f32; var<private> tC3: f32;               /* sides of their cells, m */
var<private> n1: vec4f;                           /* slopes and Jacobian terms of the first cascade */
var<private> sx: f32; var<private> sz: f32; var<private> h00: f32; var<private> h01: f32; var<private> h10: f32; var<private> h11: f32;  /* slopes of all the cascades; H', the map from the rest point to the drawn one */
var<private> zc: vec2f;                           /* added height slope (drop of the leaning top) */
var<private> ripOff: vec2f;                       /* foam shift by ripples, m */
var<private> ripS: vec2f;                         /* slope of the ripples */
var<private> lm: f32; var<private> lostF: f32;   /* size of the pixel on the water, log2 of it over 5 cm; slope variance of the FFT waves finer than it */
var<private> ripVar: f32; var<private> inPix: f32; var<private> ripJ: f32; var<private> gust: f32;   /* variance of the shown ripple slope; share of the normal spread between pixels that the filters have not counted yet; compression by ripples: below 1 — foam is denser; gusts (gustK) */
var<private> gBubbly: bool = false;   /* are there bubbles about, by wavesAt with the ripples */
var<private> nvL: f32; var<private> varU: f32; var<private> alpha2: f32;           /* where the normal at the top of a crest is bent back; slope variance hidden in the pixel; the same as roughness of the glint */

/* Ripples: waves from 3.2 m to 1.9 cm, counted by an FFT of their own (webgl/scene/ripples.js) in three layers, a layer per range of lengths. How steep they are at a wind is measured there; sea.ripAmp — their slope
   spread / √8, sea.ripB what a band has of it: with all bands shown their weights squared add up to 8.

   ripKeep — what of the variance of a noise field is left after the filter over the pixel: m, M — short and long side of the pixel footprint, in noise
   cells. At a grazing view the footprint is a long strip; the anisotropic filter averages along it, and the waves running across the view stay. Fitted
   in numpy to the filtered noise, error ≤ 0.03.
   Both powers, 1 / ((1 + (2.488·m)^2.744) · (1 + (1.684·M)^2.528)^0.457), are ratios of polynomials here, within 0.0002 and 0.002 (numpy): a pow is two slow operations. x — numerator,
   y — denominator, for one division at the end */
fn ripKeep(m0: f32, M0: f32) -> vec2f {
  var m = m0; var M = M0;
  m = min(m, 60.0); M = min(M, 60.0);
  return vec2f((1.0 + 1.8538 * m) * (1.0 + M * (2.4538 + 2.1895 * M)),
              (1.0 + m * (1.8538 + m * (0.4805 + m * (19.9283 + 14.3576 * m)))) * (1.0 + M * (2.4538 + M * (2.1185 + 5.8704 * M))));
}
/* The strength of the ripples goes by patches of a few metres that the current carries: RIP_CELL — cell of their noise, m; RIP_PATCH — contrast, ln of the variance per unit of the noise */
const RIP_CELL: f32 = 2.2; const RIP_PATCH: f32 = 2.8;
const RIP_MOD: f32 = 2.5;   /* how much the large waves change the ripples (wavesAt) */

const RIP_SIDE: f32 = 512.0;   /* side of a layer, texels (webgl/scene/ripples.js) */
/* Layer l at tile point u: near the camera, where a texel is larger than a pixel (wB), — a cubic B-spline: bilinear kinks would show in the normals */
fn ripLayer(l: i32, u: vec2f, gx: vec2f, gy: vec2f, wB: f32) -> vec3f {
  var a = vec3f(0.0);
  let z = f32(l);
  if (wB < 1.0) { a = textureSampleGrad(ripMT, grazeS, u, i32(z), gx, gy).rgb; }
  if (wB > 0.0){
    var x = u * RIP_SIDE - 0.5; let f = fract(x);
    x -= f;
    let xc = cubicW(f.x); let yc = cubicW(f.y); let c = x.xxyy + vec2f(-0.5, 1.5).xyxy; let s = vec4f(xc.xz + xc.yw, yc.xz + yc.yw); let o = (c + vec4f(xc.yw, yc.yw) / s) / RIP_SIDE;
    let b = mix(mix(textureSampleLevel(ripMT, wrapS, o.yw, i32(z), 0.0).rgb, textureSampleLevel(ripMT, wrapS, o.xw, i32(z), 0.0).rgb, s.x),
                 mix(textureSampleLevel(ripMT, wrapS, o.yz, i32(z), 0.0).rgb, textureSampleLevel(ripMT, wrapS, o.xz, i32(z), 0.0).rgb, s.x), s.z);
    a = mix(a, b, wB);
  }
  return vec3f(12.0 * (a.xy - 0.5), 8.0 * a.z - 4.0);
}
/* The ripples that a body makes, slopes along x and z: those of the sea of 2–14 cm in their own size, or they would run too fast, turned in steps of 30° so that they run where the waves of the body do and drawn out along their crests; the two nearest steps are mixed. Each step stands still in the water, so nothing is torn where the waves turn.
   p — a rest point, dx, dy — its steps to the next pixels */
const OWN_TURN: f32 = 6.2831853 / 12.0; const OWN_ALONG: f32 = 0.45;
fn ownTile(p: vec2f, way: vec2f) -> vec2f { let q = vec2f(dot(p, way), OWN_ALONG * dot(p, vec2f(-way.y, way.x))); let t = vec2f(cos(sea.ripTurn[2]), sin(sea.ripTurn[2])); return vec2f(q.x * t.x + q.y * t.y, q.y * t.x - q.x * t.y) / sea.ripT[2]; }
fn wakeRipples(p: vec2f, dx: vec2f, dy: vec2f) -> vec2f {
  gOwnLost = 0.0; if (!waveNear(p, 0.0)) { return vec2f(0.0); } let m = p - flowSeen.from_; let w = textureSampleLevel(flowT, wrapS, m / FLOW_SIDE, 0.0); let own = (flowSeen.on - 1.0) * w.w; if (own < 1e-4) { return vec2f(0.0); }
  let e = 0.5 * (dot(dx, dx) + dot(dy, dy)); let ar = abs(dx.x * dy.y - dx.y * dy.x); let M = sqrt(e + sqrt(max(e * e - ar * ar, 0.0))); let l = max(ar / max(M, 1e-9), M / sea.aniso);
  let k1 = ripKeep(15.4 * l, 15.4 * M); let k2 = ripKeep(41.8 * l, 41.8 * M); let K = sea.ripB[2].y * k1.x / k1.y + sea.ripB[2].z * k2.x / k2.y; gOwnLost = own * (1.0 - K); if (K < 0.02) { return vec2f(0.0); }
  let turn = atan2(w.z, w.y) / OWN_TURN; let b = floor(turn); let t = smoothstep(0.2, 0.8, turn - b); var o = vec2f(0.0);
  for (var n = 0; n < 2; n++) {
    let much = sqrt(select(1.0 - t, t, n == 1)); if (much > 0.0) {
      let a = (b + f32(n)) * OWN_TURN; let way = vec2f(cos(a), sin(a)); let g = 12.0 * (textureSampleGrad(ripMT, grazeS, ownTile(m, way), 2, ownTile(dx, way), ownTile(dy, way)).rg - 0.5); let c = cos(sea.ripTurn[2]); let s = sin(sea.ripTurn[2]);
      o += much * (way * (g.x * c - g.y * s) + OWN_ALONG * vec2f(-way.y, way.x) * (g.x * s + g.y * c));
    }
  }
  return sqrt(own) * o;
}
/* Slope of the capillaries that run before the crests of steep waves of 3.5–9 cm, at the same speed: ten to a wave, 4–9 mm long, strongest right before the crest and fading down the front.
   Their steepness by that of the wave — measured in a channel (Fedorov, Melville, Rozenberg 1998, fig. 5–7): 0.02 at a·k = 0.16, 0.06 at 0.2, none below 0.1. So the wind decides where they are:
   almost none at 3 m/s, on an eighth of the surface at 5, a quarter at 7 and half at 14, many of them faint. t — the fourth layer, gust — gustK, px — steps per pixel: seen only from a few metres */
fn capillaries(t: vec3f, gust: f32, dx: vec2f, dy: vec2f) -> vec2f {
  let q = 0.1 * t.xy * sqrt(gust);
  let ak = length(q); let s = clamp((ak - 0.1) / 0.1, 0.0, 1.3); let side = clamp(0.25 * t.z, -1.0, 1.0);
  let e = sea.windD * sqrt(1.0 - side * side) + vec2f(-sea.windD.y, sea.windD.x) * side;
  let keep = 1.0 - smoothstep(0.0015, 0.003, abs(dot(dx, e)) + abs(dot(dy, e)));
  if (s * keep <= 0.0) { return vec2f(0.0); }
  var a = atan2(q.y, q.x);
  if (a < 0.0) { a += 6.2831853; }   /* 0 — the crest, π — the trough before it, 2π — the next crest */
  let env = smoothstep(0.2, 1.0, a) * exp(-0.45 * (a - 1.0)) * (1.0 - smoothstep(5.0, 6.2, a));
  return e * (0.06 / 0.34 * s * s * keep * env * sin(10.0 * a));   /* 0.34 — rms of env·sin over the wave */
}
/* p — water point, dx, dy — its steps per pixel. Returns the height gradient dh/dp at level slope 1.
   crest — compression of the waves of 0.8–7 m here, 0.8 to its spread. vis — the shown variance (8 — all levels in full); far — the part of it read through the mip levels.
   orb — for the foam that the ripples rock: xy — shift of the water toward their crests (slope / wave number), z — its compression, both at level slope 1. cap — slope of the capillaries, as it is */
fn rippleG(p0: vec2f, dx: vec2f, dy: vec2f, gust: f32, crest0: f32, orb: ptr<function, vec3f>, vis: ptr<function, f32>, far: ptr<function, f32>, cap: ptr<function, vec2f>) -> vec2f {
  var p = p0; var crest = crest0;
  (*cap) = vec2f(0.0);
  var g = vec2f(0.0);
  (*orb) = vec3f(0.0);
  /* The pattern is bent by metres over tens of metres: the repeats of the tiles do not stand in rows */
  p += 5.0 * (noiseAt((p + sea.org) / 1600.0, 0.0).rg - 0.5);
  var cA = 0.0;   /* compression by the longer ripples here */
  (*vis) = 0.0; (*far) = 0.0;
  /* sides of the pixel footprint on the water, m; in noise cells they are s·1.26 times larger (the mean of the stretch 1.6 over directions) */
  let e = 0.5 * (dot(dx, dx) + dot(dy, dy)); let ar = abs(dx.x * dy.y - dx.y * dy.x);
  let M = sqrt(e + sqrt(max(e * e - ar * ar, 0.0))); let m = max(ar / max(M, 1e-9), M / sea.aniso);
  for (var b = 0; b < 3; b++){
    let s = select(select(15.2, 2.67, b == 1), 0.557, b == 0);                              /* 8·s — wave number of the middle of the band */
    /* the four levels of the band, by two points of its middle */
    let q = select(select(vec2f(15.4, 41.8), vec2f(3.06, 6.43), b == 1), vec2f(0.616, 1.4), b == 0); let k1 = ripKeep(q.x * m, q.x * M); let k2 = ripKeep(q.y * m, q.y * M);
    let calm = select(select(unpack2x16float(gCalm).y, unpack2x16float(gCalm).x, b == 1), 1.0, b == 0);   /* by a body near by */
    let K = (sea.ripB[b].y * k1.x * k2.y + sea.ripB[b].z * k2.x * k1.y) / (k1.y * k2.y); var wB0 = calm * sea.ripB[b].x;
    let wT = smoothstep(0.01, 0.04, K);
    if (wT <= 0.0) { break; }                                        /* the finer band is even less visible */
    let wA = wT * pow(K, -0.5 * sea.ripGrain); var wB = 0.0;
    {
      let l = b;
      let L = sea.ripL[l];
      let A = mat2x2f(L.x, -L.y, L.y, L.x) * L.z;                   /* world → tile: x along the travel, y across it */
      wB = 1.0 - smoothstep(0.5, 1.0, M * L.z * RIP_SIDE);
      { let v = K * wA * wA * wB0 * wB0; (*vis) += v; (*far) += v * (1.0 - wB); }   /* before the map is read: less waits beside its spline */
      let t = ripLayer(l, A * p, A * dx, A * dy, wB);
      if (b == 2) { wB0 = calm * sea.ripB[2].x * clamp(1.0 + 0.3 * cA, 0.3, 1.8); }   /* fine ripples are steeper on the crests of the longer ones */
      else { cA += 0.7 * t.z; }
      /* the ripples below 62 cm ride on the crests of the waves of 0.62–7 m: the backs are smooth. The mean of their variance stays */
      if (b == 0) { crest = exp(sea.shape.x * (clamp(crest + 0.6 * t.z, -3.0, 2.5) - sea.shape.x)); } else { wB0 *= crest; }
      let gl = wA * wB0 * (L.xy * t.x + vec2f(-L.y, L.x) * t.y);
      g += gl;
      if (b == 2 && sea.ripCap > 0.0 && M < 0.004) { (*cap) = calm * sea.ripCap * capillaries(textureSampleLevel(ripMT, wrapS, A * p, 3, 0.0).rgb * vec3f(12.0, 12.0, 8.0) - vec3f(6.0, 6.0, 4.0), gust, dx, dy); }   /* a smooth phase: one fetch is enough */
      (*orb) += wT * sea.ripB[b].w * vec3f(gl / (8.0 * s), wB0 * t.z);        /* 8·s ≈ 2π·s·1.6: wave number of the second level */
    }
  }
  return g;
}

/* Gusts: how much the variance of the ripple slopes differs here from the mean of the sea, 1 on average. Patches from ~15 to 250 m stretched
   along the wind, running downwind (sea.gust.xy). ln of the factor is a sum of three octaves of noise with the spread sea.gust.z·0.176·|a|; an octave
   finer than the pixel fades together with its variance, so the mean stays 1. Returns the ln */
fn gustLn(p: vec2f, wd: vec2f, fp: f32) -> f32 {
  var x = vec2f(dot(p, wd), dot(p, vec2f(-wd.y, wd.x))) + sea.gust.xy;
  let lf = noiseLod(fp); var ll = log2(95.0);
  x.y += 14.0 * fnoiseL(x / 90.0 + 5.3, lf - log2(90.0));   /* edges wander sideways */
  var e = 0.0; var v = 0.0; let a = 0.6;
  var l = vec2f(270.0, 95.0);
  for (var i = 0; i < 3; i++){
    let w = a * (1.0 - smoothstep(0.15, 0.4, fp / l.y));
    e += w * fnoiseL(x / l + vec2f(3.7, 9.1) * f32(i), lf - ll);
    v += w * w;
    l /= vec2f(3.0, 2.7);
    ll -= log2(2.7);
  }
  let s = 0.176 * sea.gust.z;
  return sea.gust.z * e - 0.5 * s * s * v;
}

/* B-spline taps and weights in 4 bilinear fetches: o — fetch coordinates, s.x and s.z — blend weights. */
fn bsplineTaps(uv0: vec2f, o: ptr<function, vec4f>, w: ptr<function, vec2f>) {
  var uv = uv0;
  let size = vec2f(TEX_N);
  uv = uv * size - 0.5;
  let f = fract(uv);
  uv -= f;
  let xc = cubicW(f.x); let yc = cubicW(f.y);
  let c = uv.xxyy + vec2f(-0.5, 1.5).xyxy;
  let s = vec4f(xc.xz + xc.yw, yc.xz + yc.yw);
  (*o) = (c + vec4f(xc.yw, yc.yw) / s) / size.xxyy;
  (*w) = s.xz;   /* s.x + s.y = 1, s.z + s.w = 1 */
}
fn bsplineAt(tex: texture_2d_array<f32>, layer: f32, o: vec4f, w: vec2f) -> vec4f {
  let s0 = textureSampleLevel(tex, wrapS, o.xz, i32(layer), 0.0); let s1 = textureSampleLevel(tex, wrapS, o.yz, i32(layer), 0.0);
  let s2 = textureSampleLevel(tex, wrapS, o.xw, i32(layer), 0.0); let s3 = textureSampleLevel(tex, wrapS, o.yw, i32(layer), 0.0);
  return mix(mix(s3, s2, w.x), mix(s1, s0, w.x), w.y);
}

/* Breaking shift length at rest point p (m, along the breaking direction n) — the same as in water.wgsl; textureLod
   fetches only at fixed levels: the function is called in a branch. */
fn lipAtRest(p: vec2f) -> f32 {
  return breakLam(jacT, p / TILE1_M, breakHA(heightsT, p, TILE1_M), sea.brk, sea.hs);   /* the same shift as in water.wgsl (common/breakfield.wgsl) */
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
const GLINT_CELL: f32 = 0.005;     /* side of a level-0 cell, m */
const GLINT_HZ: f32 = 6.0;         /* change of the cell's random numbers per second, with its own phase — an estimate */
/* Number of specular points in a pixel footprint (p — water coordinates, side — footprint side, m, lam — mean per pixel).
   Counted once per cell of a pixel or a little more with smooth interpolation between cells (Zirr, Kaplanyan 2016): a sparkle
   finer than a pixel near the camera spreads over several pixels with a lower peak; without this every sparkle would be
   one pixel with a hard edge, equally bright at the boat and at the horizon. Mean per pixel — lam: a cell of area
   a·side² gets a·lam, the cell's contribution is divided by a. The cell's random numbers change GLINT_HZ times per second
   (own phase), smoothly between changes. */
fn glintCount(p: vec2f, side: f32, lam: f32) -> f32 {   /* p — water point without drift D (qB − ripOff) */
  let sd = max(side, 1e-5);
  let lv = max(log2(1.2 * sd / GLINT_CELL), 0.0);   /* a sparkle is one or two pixels wide: spread over 3–4 they ran together */
  /* two cell levels only in the middle third between them, one elsewhere: half the work on most pixels, and a sparkle still does not jump in size */
  let l0 = floor(lv); let tl = smoothstep(0.35, 0.65, lv - l0);
  var c = 0.0;
  for (var L = 0; L < FOUR / 2; L++){
    let lev = i32(l0) + L;
    let cs = GLINT_CELL * exp2(f32(lev));
    let wl = select(tl, 1.0 - tl, (L == 0));
    if (wl <= 0.0) { continue; }
    let a = (cs * cs) / (sd * sd);
    /* x = (p − D)/cs − 0.5; D/cs = (D/GLINT_CELL)/2^lev — integer part by shift, remainder in float */
    let dI = sea.glintDi >> vec2u(u32(lev));
    let dF = (vec2f(sea.glintDi - (dI << vec2u(u32(lev)))) + sea.glintDf) / exp2(f32(lev));
    let x = p / cs - dF - 0.5;
    let i = floor(x); let fr = x - i;
    let ci = vec2i(i) - dI;
    /* random numbers of 4 cells at two neighbouring moments: u — for counting, u2 — for the Tukey branch */
    /* hash22I of a cell shifted by its number, by the time and by the level: the products with HK1, HK2 are sums, only the hash itself is multiplied for every cell (32-bit products are slow) */
    let HK = vec2u(HK1, HK2); let q0 = vec2u(ci) * HK; let qA = vec2u(vec2i(lev * 131, 17)) * HK; let qB0 = vec2u(vec2i(sea.glintTi * 7 + lev * 57, sea.glintTi * 3 + 91)) * HK; let qT = vec2u(7u, 3u) * HK;
    var U0: vec4f; var U1: vec4f; var V0: vec4f; var V1: vec4f; var W: vec4f; var FT: vec4f; let fs = smoothstep(vec2f(0.2), vec2f(0.8), fr);
    for (var k = 0; k < 4; k++){
      let o = vec2i(k & 1, k >> 1);
      let w2 = mix(1.0 - fs, fs, vec2f(o));
      var q = q0 + vec2u(u32(k & 1) * HK1, u32(k >> 1) * HK2);
      /* time × GLINT_HZ = sea.glintTi + sea.glintTf; the change has the cell's own phase */
      let ph = sea.glintTf + hash22Q(q + qA).x;
      let sf = floor(ph);
      q += qB0;
      if (sf > 0.5) { q += qT; }   /* the next moment: sf is 0 or 1 */
      let r0 = hash22Q(q); let r1 = hash22Q(q + qT);
      U0[k] = r0.x; V0[k] = r0.y; U1[k] = r1.x; V1[k] = r1.y;
      W[k] = w2.x * w2.y; FT[k] = smoothstep(0.0, 1.0, ph - sf);
    }
    /* all eight counts share one λa: one exp and one loop (Poisson count: exact for λa ≤ 12, otherwise the normal Tukey approximation) */
    let la = lam * a;
    var N0: vec4f; var N1: vec4f;
    if (la > 12.0){
      let z0 = (pow(V0, vec4f(0.135)) - pow(1.0 - V0, vec4f(0.135))) / 0.1975;   /* inverse normal (Tukey) */
      let z1 = (pow(V1, vec4f(0.135)) - pow(1.0 - V1, vec4f(0.135))) / 0.1975;
      N0 = max(floor(la + sqrt(la) * z0 + 0.5), vec4f(0.0));
      N1 = max(floor(la + sqrt(la) * z1 + 0.5), vec4f(0.0));
    } else {
      var pk = exp(-la); var cdf = pk;
      N0 = vec4f(0.0); N1 = vec4f(0.0);
      for (var j = 0; j < 24; j++){
        let g0 = (U0 > vec4f(cdf)); let g1 = (U1 > vec4f(cdf));
        if (!any(g0) && !any(g1)) { break; }
        N0 += vec4f(g0); N1 += vec4f(g1);
        pk *= la / f32(j + 1);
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
fn glintOf(S: vec3f, V: vec3f, N: vec3f, alpha2: f32, varU: f32, aPx: f32, x: vec2f, on_: bool, even: f32, wet: bool, sun: bool) -> f32 {
  let NoL = dot(N, S); let NoVg = max(dot(N, V), 1e-3);
  if (!(NoL > 0.0 && on_)) { return 0.0; }
  let Hs = normalize(S + V);
  let NoH = max(dot(N, Hs), 0.0); let VoH = max(dot(V, Hs), 0.0);
  /* Rearrangements for FP16 (and more accurate in FP32): s2 = |N×H|² instead of 1 − NoH² (no subtracting close numbers),
     the GGX lobe D = r²/(π·α²) with r = α²/dg ≤ 1 (dg² at α² ~ 5·10⁻⁴ would go denormal, the reciprocal to Inf). */
  let nxh = cross(N, Hs);
  let s2 = dot(nxh, nxh);
  let pG = exp(-s2 / (max(1.0 - s2, 1e-4) * alpha2)) / (3.14159265 * alpha2);   /* slope density p(ζ) */
  /* The slopes of the sea are nearly Gaussian (Cox and Munk). The long tails of GGX make ripples turned far from the sun shine grey, like crumpled foil. A lamp keeps GGX */
  var Dg: f32;
  if (sun) { Dg = pG / max((1.0 - s2) * (1.0 - s2), 1e-4); } else { let rD = alpha2 / (alpha2 * (1.0 - s2) + s2); Dg = rD * rD / (3.14159265 * alpha2); }
  /* Sparkles: the lobe share of invisible waves (varU) at the band slightly finer than a pixel is replaced by point counting; where
     the lobe is set only by the sun disc size (floor 0.0005), the waves are drawn by ripples and there is no count. */
  /* Sparkles — reflection of a direct beam: clouds hide the sun, and sparkles fade with it; slider 0,
     full cloud cover — no count at all (uniform conditions). */
  if (sea.glint > 0.0 && even < 1.0 && Dg > 1e-3){
    let sideP = sqrt(aPx);
    let nOct = max(log2(2.2 * sideP / 0.017), 1.0);
    let sigC = varU / nOct;
    let sG = min(sea.glint * varU / (varU + 0.0005) * min(1.8 / nOct, 1.0), 1.0) * (1.0 - even);
    /* Sparkle probability — by the Gaussian slope distribution of the same variance (sea slopes by Cox–Munk are
       nearly Gaussian), for a lamp too: by the long tails of GGX rare sparkles would fall all over the water outside the path. */
    let lamG = 2.4 * pG * sigC;
    /* The count is only a multiplier of the lobe: mean count/λ = 1, and the mean brightness at any point of it is the same as of the smooth glint. The smooth part and the counted one take
       the same lobe: where they differ, dark spots and rings run along the slopes of the waves in the path of the sun. */
    /* At λ < 10⁻³ — smooth lobe, no count: rare single sparkles far from the sun path read as noise
       across the full frame width (threshold 10⁻³ removes ~80 % of them, sparkles in the path stay), and at very small λ a count of 0
       between sparkles made the path halo 3–5 levels darker than the smooth lobe. Mean brightness is the same. */
    var cntR: f32; if (sG > 0.0 && lamG >= 1e-3 && lamG < 50.0) { cntR = glintCount(x, sideP, lamG) / lamG; } else { cntR = 1.0; }
    Dg *= mix(1.0, cntR, sG);
  }
  let Vg = 0.5 / (NoL * sqrt(NoVg * NoVg * (1.0 - alpha2) + alpha2) + NoVg * sqrt(NoL * NoL * (1.0 - alpha2) + alpha2));
  let cF = select(VoH, sqrt(max(1.0 - 1.7689 * (1.0 - VoH * VoH), 0.0)), wet);   /* from the water the angle in the air counts; beyond the critical one, 0, all is mirrored */
  let xF = clamp(1.0 - cF, 0.0, 1.0); let xF2 = xF * xF;   /* x⁵ by multiplications: pow of a negative (VoH > 1 from rounding) — NaN */
  let Fs = 0.02 + 0.98 * xF2 * xF2 * xF;
  /* glint capped at 6·10⁴ before adding (tone() saturates from ~7): in FP16 a sparkle 1/λ would give Inf, and Inf − Inf — NaN */
  return min(Dg * Vg * Fs * NoL, 6e4);
}
/* Light through the rough surface: refraction by the facets the pixel does not show (Walter et al. 2007, eq. 21). Returns the factor by which the irradiance of the light is multiplied. i — to the light, o — to
   the eye, both away from the surface, n — normal on the side of the light, ni, no — indices of the medium of the light and of the eye, v — variance of the slopes */
fn throughOf(i: vec3f, o: vec3f, n: vec3f, ni: f32, no: f32, v: f32) -> f32 {
  let nO = -dot(n, o); let nI = dot(n, i);
  /* A wave turned away from the light does not go dark at once: of its facets, spread by v, some still face the light. With a hard limit at nI = 0 a low sun left dark ragged spots on the surface seen from below. By eye */
  let wI = 0.05 + 1.5 * sqrt(clamp(v, 0.002, 0.5));
  if (nI <= -wI || nO <= 0.0) { return 0.0; }
  var h = normalize(-(ni * i + no * o));
  if (dot(h, n) < 0.0) { h = -h; }
  let cH = dot(h, n); let oH = abs(dot(o, h)); let iH = abs(dot(i, h)); let aT = clamp(v, 0.002, 0.5);
  let nh = cross(n, h);
  let s2 = dot(nh, nh); let rT = aT / (aT * cH * cH + s2); let den = no * oH - ni * iH;
  let bt = oH * iH * no * no * 0.97 * rT * rT / (3.14159265 * aT) / max(nO * den * den, 1e-4) * nO / (nO + 0.08);   /* nearly edge-on facets gave single white pixels */
  return min(bt, 400.0) * smoothstep(-wI, wI, nI);
}

/* Single flashes: a cell of size L, m, of the water has one place that flashes with probability p once per T0…2.4·T0 s, each time elsewhere in the cell; the flash rises in 44 ms and
   lasts ~0.6 s. x — point carried by the current, px — metres per pixel along the long side, J — from metres of the water to pixels, area — metres per pixel on the mean of both sides: the spot is
   round on the screen and not smaller than a pixel. B — how bright, far away it fades later; the layer ends where a pixel is half a cell */
fn bioSparks(x0: vec2f, px: f32, J: mat2x2f, area: f32, p: f32, L: f32, T0: f32, B: f32) -> f32 {
  var x = x0;
  let far = 1.0 - smoothstep(0.17 * L, 0.53 * L, px);
  if (p <= 0.0 || far <= 0.0) { return 0.0; }
  x /= L;
  let i = floor(x);
  let q = vec2u(vec2i(i)) * vec2u(HK1, HK2);
  let w = hashQ(q.x + 91u * HK1, q.y + 17u * HK2); let T = T0 * (1.0 + 1.4 * w); let c = sea.time / T + 13.0 * w; let s = fract(c) * T;
  let n = u32(i32(c)) * HK3;
  if (s > 0.6 || hashQ(q.x + n, q.y) > p) { return 0.0; }
  let r = hash22Q(q + n); let d = (x - i - 0.25 - 0.5 * r) * L; let e = J * d;
  return far * smoothstep(0.0, 0.044, s) * exp(-s / 0.25) * exp(-min(dot(d, d) / 0.000144, dot(e, e) / 0.81)) * min(0.03 * B / max(0.012, 0.9 * area), 1.0);
}

/* Light of the lamps in the air that enters the water at point p of the surface: irradiance of a horizontal plane under it */
fn lampsIn(p: vec3f) -> vec3f {
  var c = vec3f(0.0);
  for (var i = 0; i < lampN(); i++) { if (lampC(i).a <= 0.0){
    var l: vec3f;
    var d: f32;
    let E = lampRay(i, p, -1e-3, &l, &d);
    c += E * lampWin(d, lampP(i).w) * max(l.y, 0.0) * 0.97;
  } }
  return c;
}
/* The lamps at point p of the surface, by the same formulas whichever side of it the lamp and the eye are on. V — to the eye, N — normal turned to the eye, under — the eye is in the water; varU, aPx, x — as in
   glintOf. Returns what the facets send to the eye: a lamp on its side is mirrored, one on the other side shines through. foam — the light of the lamps for the foam: from above by the law of the sun there, from
   below as brightness of a white matte layer */
fn lampsOn(p: vec3f, V: vec3f, N: vec3f, under: bool, varU: f32, aPx: f32, x: vec2f, foam: ptr<function, vec3f>) -> vec3f {
  var c = vec3f(0.0);
  (*foam) = vec3f(0.0);
  for (var i = 0; i < lampN(); i++){
    let wet = lampC(i).a > 0.0;
    var l: vec3f;
    var d: f32;
    var E = lampRay(i, p, select(-1e-3, 1e-3, wet), &l, &d); let G = E * lampWin(d, lampG(i));   /* at the surface on the side of the lamp */
    E *= lampWin(d, lampP(i).w);
    if (wet == under) { c += G * glintOf(l, V, N, clamp(varU + 0.0005, 0.0005, 0.5), varU, aPx, x, true, select(0.0, 1.0, under), under, false); }   /* no sparkles from below: the water blurs them, as those of the sun */
    /* no facet turns a ray between these media farther than by the critical angle: beyond it the formula, which knows only the sizes of its cosines, gives a false glow at the sides of a lamp.
       The factor brings the light to zero there: a hard limit would draw an arc where the glow ends */
    else if (dot(l, V) < -1.0 / 1.33) { c += G * smoothstep(1.0 / 1.33, 1.0 / 1.33 + 0.08, -dot(l, V)) * throughOf(l, V, -N, select(1.0, 1.33, wet), select(1.33, 1.0, wet), varU); }
    (*foam) += select(E * 0.55 * clamp((dot(N, l) + 0.4) / 1.4, 0.0, 1.0), E * (select(max(l.y, 0.0) * 0.97, max(-l.y, 0.0), wet)) * 0.31831, under);
  }
  return c;
}
/* The pictures of the objects (scene/objects.wgsl). up — of the reflected rays, by the mirrored camera; else of the refracted rays, where everything is drawn as it is seen through flat water (common/bend.wgsl):
   there a point of a ray stands near its own pixel, and the waves only shift it a little */

/* The ray of objMeet: from the eye to its start, its direction, the start itself */
var<private> rayV: vec3f; var<private> rayD: vec3f; var<private> rayP: vec3f;
/* Place in the picture at s metres of the ray and the way to it, m. The mirrored camera sees the ray straight, the refracted one is bent as all that stands in the picture (oceanBend). Counted anew at every place:
   a curve laid through three points beforehand cost as much and held 20 registers through the whole search */
fn pathGo(s: f32, up: bool) -> vec3f {
  let v = rayV + rayD * s; var q: vec4f; var far: f32;
  if (up) { far = length(v); q = cam.vPb * vec4f(rayP + rayD * s, 1.0); } else { let w = oceanBent(v, cam.bendH); far = w.w; q = cam.vPa * vec4f(cam.eye + w.xyz, 1.0); }
  return vec3f(select(vec2f(-1.0), 0.5 + 0.5 * q.xy / q.w, q.w > 0.0), far);
}
/* The farthest place of a ray worth looking at, m; y — its vertical part in the water. By the clearest water of the frame and half of the threshold: what is nearer is judged thing by thing (scene/objsee.frag) */
fn seenEnd(y: f32) -> f32 { return max(sea.seen[0].x / (sea.seen[0].y + sea.seen[0].z * y), sea.seen[1].x / (sea.seen[1].y + sea.seen[1].z * y)); }
/* What the water scatters on s metres: x — the share of the light that comes from around, 0.3 of it from so near that it blurs nothing, y — from how wide a spot, m: half of the contrast of a detail of that size is left by imageKeep (common/lighting.wgsl), by the same law */
fn softOf(s: f32) -> vec2f { let t = sea.seen[2].x * s; return vec2f(0.7 * (1.0 - exp(-t)), 0.12 * s * sqrt(max(t, 3.0) / 3.0)); }
/* The ray from point p along d meets what is in the picture between the metres r of it. The picture shows the things as through flat water, and a wave only shifts them: so nothing is searched step by step. At a place of the ray the picture tells
   how far the thing seen there is, and the ray goes on to that distance, a few times; first from the place first, for what stands right under the surface, then from the end, where the ray meets the ground. If the ray has gone behind a thing, the thing is taken:
   what the picture hides there is not known. px — m that a pixel takes at the surface and by how much it grows with every metre: what is blurred is read from the mips; soft — of the way in the water too. Returns the colour, a — how much of
   the pixel it covers; hit — the way to it, m */
var<private> gHit: i32;   /* objMeet: 0 — the ray has met a thing; else hit is only a guess by the places around, at a low angle wrong by tens of metres: 1 — at a ledge, 2 — where the picture has nothing at all, over the ground that is the edge of its picture */
fn objMeet(p: vec3f, d: vec3f, r: vec2f, first: f32, px: vec2f, soft: bool, up: bool, hit: ptr<function, f32>) -> vec4f {
  (*hit) = r.y; gHit = 0;
  if (r.x >= r.y) { return vec4f(0.0); }
  rayV = select(p - cam.eye, p - cam.eyeB, up); rayD = d; rayP = p;
  var w = 0.0; var z = 1.0; var s = first;
  var met = false; var q: vec3f;
  for (var i = 0; i < 2 * FOUR - 1 && !met; i++){
    if (i == FOUR - 1) { s = r.y; }
    q = pathGo(s, up);
    let at = vec2i(clamp(q.xy, vec2f(0.0), vec2f(0.9999)) * cam.objP.xy);
    if (up) { w = textureLoad(picBT, at, 0).a; } else { w = textureLoad(picAT, at, 0).a; }
    z = q.z;
    if (w <= 0.0){ if (i < FOUR - 1) { i = FOUR - 2; } else { gHit = 2; break; } continue; }   /* nothing here: from the end, or nothing at all */
    let g = z - 1.0 / w;                                                    /* so far behind the thing the ray is here, m */
    gHit = select(1, 0, abs(g) < 0.1 + 2.0 * cam.objP.z * z);
    met = gHit == 0 || ((i == 2 * FOUR - 2 && s - g < r.y + 0.3));   /* the last time — also at a ledge, where the ray goes to and fro between two distances */
    (*hit) = clamp(s - g, r.x, r.y);
    if (!met) { s = (*hit); }
  }
  if (!met) { (*hit) = r.y; }
  if (!met) { q = pathGo(s, up); }
  let t = z * cam.objP.z; let l = max(log2((px.x + px.y * s) / t), 0.0);           /* t — a texel there, m */
  var c: vec4f; if (met && l < 0.5) { c = select(textureSampleLevel(picAT, clampS, q.xy, 0.0), textureSampleLevel(picBT, clampS, q.xy, 0.0), up); } else { c = select(textureSampleLevel(picAT, clampS, q.xy, l), textureSampleLevel(picBT, clampS, q.xy, l), up); }
  if (soft){
    let b = softOf(s);
    let l2 = max(log2(b.y / t), l);
    c = mix(c, select(textureSampleLevel(picAT, clampS, q.xy, l2), textureSampleLevel(picBT, clampS, q.xy, l2), up), b.x);
  }
  if (c.a * z < 0.02) { return vec4f(0.0); }
  if (!met){   /* the ray has met none, but the blurred picture brings the edge of one: how far it is the nearest places around tell that have it */
    let o = max(exp2(ceil(l)), 1.0);
    w = 0.0;
    for (var i = 0; i < 2 * FOUR; i++){
      let e = o * (select(3.0, 1.0, i < FOUR)) * vec2f(select(-1.0, 1.0, (i & 1) == 0), select(-1.0, 1.0, (i & 2) == 0));
      let at = vec2i(clamp(q.xy * cam.objP.xy + e, vec2f(0.0), cam.objP.xy - 1.0));
      w = max(w, select(textureLoad(picAT, at, 0).a, textureLoad(picBT, at, 0).a, up));
    }
    if (w <= 0.0) { w = 1.0 / z; }
    (*hit) = clamp(s - z + 1.0 / w, r.x, r.y);
  }
  let k = c.a / w;   /* the presence is that of a thing by 1 / its distance */
  return select(vec4f(c.rgb / k, min(k, 1.0)), vec4f(0.0), k < 0.02);
}
/* The rest point of the pixel: rest0, lip0 — rest point and shift of the lip between the nodes of the mesh */
fn restAt(rest0: vec2f, lip0: vec2f) {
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
  wdL = vec2f(0.0); lam = 0.0;
  if (dot(lip0, lip0) > 1e-8){   /* a shorter shift gives lam below 1e-3, and nothing is done with it */
    wdL = breakDir(jacT, qL / TILE1_M, sea.windD);   /* direction of the breaking shift */
    lam = dot(lip0, wdL) / max(dot(wdL, wdL), 0.01);   /* wdL is not a unit vector (breakfield.wgsl) */
  }
  if (sea.brk > 0.0 && lam > 1e-3){
    var la = lam; var ga = la - lipAtRest(qL - wdL * la);
    var lb = la - ga; var gb = lb - lipAtRest(qL - wdL * lb);
    for (var i = 0; i < 2; i++){
      let den = gb - ga;
      if (abs(den) < 1e-5) { break; }
      let lc = clamp(lb - gb * (lb - la) / den, 0.0, 2.0 * lam + 1.0);
      la = lb; ga = gb;
      lb = lc; gb = lb - lipAtRest(qL - wdL * lb);
    }
    lam = lb;
    rest = qL - wdL * lam;
  }
  qB = rest;   /* foam pattern and ripple point: the rest point (the stretch of the surface — in the pattern copies, foamCopies) */
}
/* One cascade at the place uv of its tile l, gx, gy — steps to the next pixel, tC — side of its cell, m: slopes, λJxx, λJzz; c — λJxz */
struct Cascade { n: vec4f, c: f32 }
fn cascadeAt(l: i32, uv: vec2f, gx: vec2f, gy: vec2f, tC: f32) -> Cascade {
  /* Up close (texture cell larger than a pixel) — a cubic B-spline instead of a bilinear fetch: bilinear magnification has kinks in the slopes on the cell grid, fixed in the world; waves running through it make the kinks
     visible as stationary lines across the wind */
  let wB = 1.0 - smoothstep(0.5 * tC, tC, fpx); var o = Cascade(vec4f(0.0), 0.0);
  if (wB < 1.0) { o.n = textureSampleGrad(wavesT, grazeS, uv, l, gx, gy); if (WATER_SKEW) { o.c = textureSampleGrad(heightsT, grazeS, uv, l, gx, gy).x; } }
  if (wB > 0.0) {
    var t: vec4f; var w: vec2f;
    bsplineTaps(uv, &t, &w);   /* same taps and weights for slopes and for the Jacobian */
    o.n = mix(o.n, bsplineAt(wavesT, f32(l), t, w), wB); if (WATER_SKEW) { o.c = mix(o.c, bsplineAt(heightsT, f32(l), t, w).x, wB); }
  }
  return o;
}
/* What is ready for the pixel from the blocks of 4 × 4 around it (scene/slow.wgsl). SLOW_LONG, SLOW_SHORT — from what size of the pixel on the water it gives way to the exact count and where nothing of it is left, m: for the waves from 25 m
   and for those of 7 to 25 m. Between the points it goes along a line; at the end of the range that is wrong by at most 3 % of the shortest of these waves (numpy).
   slowL, slowS — the shares of the ready one, 0 also where one of the four points around lies on another wave, behind the edge of a crest */
const SLOW_LONG = vec2f(0.25, 0.35); const SLOW_SHORT = vec2f(0.07, 0.1); const SLOW_NONE: f32 = -100.0;
var<private> slowPx: vec2f;   /* the pixel, set by fromMesh */
var<private> slowL: f32; var<private> slowS: f32; var<private> slow1: vec4f; var<private> slow2: vec4f; var<private> slowM: vec4f; var<private> slowP: f32;
fn slowHere() {
  slowL = 0.0; slowS = 0.0;
  if (fpR >= SLOW_LONG.y) { return; }
  let uv = (slowPx - 0.5) / (4.0 * vec2f(textureDimensions(slowT, 0))); let far = gDepth;
  let off = abs(textureGather(0, slowT, clampS, uv, 3) - log2(max(far, 1e-3)));
  if (any(off > vec4f(0.01 + 14.0 * fpR / max(far, 1e-3)))) { return; }   /* farther than the surface itself goes away in six pixels */
  slowL = 1.0 - smoothstep(SLOW_LONG.x, SLOW_LONG.y, fpR); slowS = 1.0 - smoothstep(SLOW_SHORT.x, SLOW_SHORT.y, fpR);
}
/* The ready one itself, by the shares of slowHere */
fn slowTake() {
  slow1 = vec4f(0.0); slow2 = vec4f(0.0); slowM = vec4f(0.0); slowP = 0.0;
  if (slowL <= 0.0) { return; }
  let uv = (slowPx - 0.5) / (4.0 * vec2f(textureDimensions(slowT, 0)));
  slow1 = textureSampleLevel(slowT, clampS, uv, 0, 0.0); slowM = textureSampleLevel(slowT, clampS, uv, 2, 0.0);
  if (slowS > 0.0) { slow2 = textureSampleLevel(slowT, clampS, uv, 1, 0.0); slowP = textureSampleLevel(slowT, clampS, uv, 3, 0.0).y; }
}
/* The water mass at the pixel, after wavesAt */
var<private> gMass: u32;   /* the ready one and its share, two halves */
fn massHere() -> f32 { let q = unpack2x16float(gMass); var m = q.x; if (q.y < 1.0) { m = mix(waterMass(rest - sea.driftPos, fpx), m, q.y); } return m; }
/* ln of the patches of the ripples; 0.031 — variance of the noise, the mean stays 1; they fade where a pixel holds a cell */
fn patchLn(p: vec2f, fp: f32) -> f32 { let bW = RIP_PATCH * (1.0 - smoothstep(0.15, 0.4, fp / RIP_CELL)); return bW * fnoiseDL((p - sea.driftPos) / RIP_CELL, noiseLod(fp) - log2(RIP_CELL)).x - 0.5 * 0.031 * bW * bW; }
/* The coarse cascade at the pixel, before the others. The foam (scene/waterfoam.wgsl) decides by it alone whether the rest is wanted, all others call wavesAt */
var<private> longW: Cascade;
fn wavesLong() {
  fpx = length(abs(dQx) + abs(dQy));   /* metres per pixel (along the foam pattern); computed outside branches */
  /* Pixel size for ripples and glint: the major axis of the pixel footprint on the water. fwidth adds the moduli of the derivatives
     along the two screen axes and overstates the footprint 1.4–2 times: ripple levels faded earlier than ~3 pixels,
     and with them the glint sparkles at the boat. Density fetches, noise and the floor still follow fpx; the foam pattern — fpS (below). */
  fpR = max(length(dQx), length(dQy));
  uv1 = rest / TILE1_M; uv2 = tile2(rest); uv3 = tile3(rest);
  slowHere();
  tC1 = TILE1_M / TEX_N; tC2 = TILE2_M / TEX_N; tC3 = TILE3_M / TEX_N;
  longW = Cascade(vec4f(0.0), 0.0);
  if (slowL < 1.0) { longW = cascadeAt(0, uv1, dQx / TILE1_M, dQy / TILE1_M, tC1); }
}
/* The slopes of the coarse cascade in full, as wavesRest will have them */
fn longSlope() -> vec4f { if (slowL <= 0.0) { return longW.n; } return mix(longW.n, textureSampleLevel(slowT, clampS, (slowPx - 0.5) / (4.0 * vec2f(textureDimensions(slowT, 0))), 0, 0.0), slowL); }
/* The waves at it: normal, ripples, gusts, and at the end the drawn point itself, for the pixel of the screen. The spline of the ripples needs 25 registers of its own, and what waits beside it makes the most of the whole shader:
   so the drop of the leaning top is added to the slopes before it, the determinant is counted after it, and what is small waits in halves. ripples — false for the foam (scene/waterfoam.wgsl), which is drawn without them: the water rocks it on its own */
fn wavesAt(ripples: bool) { wavesLong(); wavesRest(ripples); }
var<private> gTwo: u32;   /* how many times longer the step to the next pixel is up than across, squared, and lm: two halves */
fn wavesRest(ripples: bool) {
  /* Normal and Jacobian from the FFT cascades */
  /* the steps are counted at each call and what is ready is fetched after all three: the splines hold 24 registers of their own, and whatever waits beside them makes the most of the whole shader */
  var w1 = longW; var w2 = Cascade(vec4f(0.0), 0.0);
  if (slowS < 1.0) { w2 = cascadeAt(1, uv2, tile2(dQx), tile2(dQy), tC2); }
  let w3 = cascadeAt(2, uv3, tile3(dQx), tile3(dQy), tC3);
  slowTake(); gMass = pack2x16float(vec2f(slowM.w, slowL)); w1 = Cascade(mix(w1.n, slow1, slowL), mix(w1.c, slowM.x, slowL)); w2 = Cascade(mix(w2.n, slow2, slowS), mix(w2.c, slowM.y, slowS));
  n1 = w1.n; let n2 = w2.n; let n3 = w3.n; let c1 = w1.c; let c2 = w2.c; let c3 = w3.c;
  let c = c1 + c2 + c3;
  sx = n1.x + n2.x + n3.x; sz = n1.y + n2.y + n3.y; var a = n1.z + n2.z + n3.z; var b = n1.w + n2.w + n3.w;
  if (WATER_WAKE) { let v = wakeWave(rest, fpx); var own = vec2f(0.0); if (WATER_OWN) { own = wakeRipples(rest, dQx, dQy); } sx += v.x + own.x; sz += v.y + own.y; gCalm = pack2x16float(sqrt(clamp(1.0 - v.zw, vec2f(0.0), vec2f(1.0)))); }   /* what a body changes in them */
  let J = (1.0 - a) * (1.0 - b) - c * c;
  aPx = abs(dQx.x * dQy.y - dQx.y * dQy.x);   /* area of the pixel footprint on the water, m² */
  /* slope variance of the FFT waves finer than the pixel */
  lm = clamp(log2(max(max(fpR * sea.lostK, aPx / max(fpR, 1e-6)), 1e-4) / 0.05), 0.0, 15.0);   /* 0 — 5 cm, 3 — 40 cm */
  let li = i32(floor(lm));
  lostF = mix(lostVar(li), lostVar(min(li + 1, 15)), lm - f32(li));
  /* Normal of the drawn surface: the slopes are in rest coordinates and go through the horizontal Jacobian H' of the map
     rest point → drawn point: N ∝ (−adj(H')ᵀ·∇z, det H'). H' = I − [[a, c], [c, b]] for the waves; the breaking shift
     n·lam(p) adds n·∇lamᵀ, and the drop of the leaning top −0.25·lam·q adds to the height slope ∇z. ∇lam — from the
     smooth fields (common/breakfield.wgsl): the slope of the large wave and dφ/dq; the mask gradient is neglected.
     Formerly the leaning front took the flat normal of the triangle (one per triangle): over the wide smooth breaking
     field the mesh triangles showed in the glitter as a comb. */
  h00 = 1.0 - a; h01 = -c; h10 = -c; h11 = 1.0 - b;   /* H': rows x, z of the drawn point, columns x, z of rest */
  zc = vec2f(0.0);
  if (sea.brk > 0.0 && lam > 1e-3){
    let sB = textureSampleLevel(wavesT, wrapS, rest / TILE1_M, 0, 0.0).xy + textureSampleLevel(wavesT, wrapS, uv2, 1, LODJ).xy;   /* slope of the large wave */
    let qR = max(breakHA(heightsT, rest, TILE1_M) * sea.over.x, 0.0);
    let gq = select(vec2f(0.0), sB * sea.over.x, qR > 0.0);
    let gL = sea.brk * (0.25 * sea.hsW + 0.2) * BRK_GAIN * breakAmp(jacT, rest / TILE1_M) * breakPhiD(qR) * gq;   /* ∇lam */
    h00 += wdL.x * gL.x; h01 += wdL.x * gL.y; h10 += wdL.y * gL.x; h11 += wdL.y * gL.y;
    zc = -0.25 * (qR * gL + lam * gq);
  }
  let slopes = vec2f(sx, sz) + zc;
  ripS = vec2f(0.0);   /* the normal is counted once, with the ripples */

  /* Ripples: their slope from the tiles (rippleG), with the steps to the next pixel computed above, so the fetches may stand in a branch */
  ripOff = vec2f(0.0);
  ripVar = 0.0;
  inPix = 1.0;
  ripJ = 1.0;
  gust = 1.0;
  if (ripples){
    var lnG = 0.0; if (sea.ripR > 0.0) { lnG = slowM.z; if (slowL < 1.0) { lnG = mix(gustLn(rest, sea.windD, fpx), lnG, slowL); } }
    gust = exp(lnG);   /* ripple variance here to the mean one */
    let Jr = max(J, 0.3); let stretch = ((1.0 - a) * (1.0 - a) + (1.0 - b) * (1.0 - b) + 2.0 * c * c) / (2.0 * Jr * Jr);   /* of the slopes of the ripples by the waves, mean square */
    /* The large waves carry the ripples unevenly: more of them on the crest and just before it, less in the trough. Their variance goes with the steepness of the large wave times RIP_MOD, 30° ahead of the crest:
       2–4 in the field, 2–10 in a tank (Hara et al. 2003, Uz et al. 2003). The mean stays 1: for a Gaussian sea that of the exponent is half its variance */
    let ahead = 0.87 * (a + b) - 0.5 * dot(vec2f(sx, sz), sea.windD);
    /* Foam and the torn water under it calm the ripples: in and between its threads they have a sixth of their variance. Without this they ran through the foam as if it lay on another layer */
    if (sea.foamK > 0.0 && gFoamy){
      let near8g = textureSampleLevel(foamT, wrapS, rest / TILE1_M, 3.0).rg; let near8 = near8g.x;
      gBubbly = near8g.y > 0.002;   /* half of what the bubbles are drawn from (scene/waterbubbles.wgsl) */
      /* with none on the mean of 8 m no finer level holds enough for the threshold */
      let lF = max(log2(fpx * sea.foamN / TILE1_M), 0.0);
      if (lF > 3.0 || near8 > 1e-4) { gust *= 1.0 - 0.85 * smoothstep(0.08, 0.6, sea.foamAmt * textureSampleLevel(foamT, wrapS, rest / TILE1_M, lF).r); }
    }
    gust *= min(exp(RIP_MOD * ahead - 0.455 * RIP_MOD * RIP_MOD * max(lostVar(15) - lostF, 0.0)), 4.0);
    var lnP = slowP; if (slowS < 1.0) { lnP = mix(patchLn(qB, fpx), lnP, slowS); }
    gust *= exp(lnP);
    {
      gTwo = pack2x16float(vec2f(min(dot(dQy, dQy) / max(dot(dQx, dQx), 1e-12), 6e4), lm));
      var orbR: vec3f;
      var visR: f32; var farR: f32;
      var cap: vec2f; let gR = rippleG(qB, dQx, dQy, gust, sea.shape.y * (n3.z + n3.w), &orbR, &visR, &farR, &cap);
      inPix = 1.0 - 0.75 * farR / max(visR, 1e-3);   /* what the mip levels have lost is already in sea.ripR − ripVar */   /* ripples, like the foam pattern, without lip stretch */
      /* One normal for the glint and for the sky reflection: the same facets give both sun sparkles and sky play.
         Normals with different ripples gave sparkles only in the sun path, and the rest of the water looked satin-matte. */
      /* The ripple height lives in rest coordinates, so its slope reaches the drawn surface through the same Jacobian as
         the FFT slopes (the adjugate of H in N above): where a wave stretches the surface (back slope, trough) ripples are
         longer and flatter, where it compresses it (crest) — shorter and steeper. Added to the FFT slopes in rest
         coordinates they stretched into streaks along the wind where the surface is stretched. The shown variance
         changes by the mean squared stretch of H⁻¹. */
      ripS = gR * sea.ripAmp * sqrt(gust) + cap;
      ripVar = gust * sea.ripAmp * sea.ripAmp * visR * stretch;
      if (WATER_WAKE) { let still = 1.0 - unpack2x16float(gCalm) * unpack2x16float(gCalm); ripVar += gust * sea.ripAmp * sea.ripAmp * (still.x * sea.ripB[1].x * sea.ripB[1].x + still.y * sea.ripB[2].x * sea.ripB[2].x); }   /* what a body has calmed is not roughness either */
      /* Foam rocks on the ripples: Gerstner orbital displacement (orbit radius equals ripple height), surface
         compression J = 1 + div displacement, within 0.5–2 (steep ripples would compress stronger).
         The displacement oscillates around zero and is centimetres: foam does not drift away, it moves
         back and forth in time with the running ripples and is denser on their crests. The levels fade with pixel size
         (in rippleG): far away there are no ripples on the foam. */
      ripOff = sea.ripAmp * orbR.xy;
      ripJ = clamp(1.0 - sea.ripAmp * orbR.z, 0.5, 2.0);
    }
  }
  let ray = rayAt(pixelAnew()); dist = length(ray); V = -ray / dist; dist *= gDepth; vWorld = cam.eye - V * dist;
  let Jn = h00 * h11 - h01 * h10; let sR = slopes + ripS;
  N = normalize(vec3f(-(h11 * sR.x - h10 * sR.y), max(Jn, 0.15), -(h00 * sR.y - h01 * sR.x)));
}
fn roughOf(v: f32) -> f32 { return clamp(v + 0.0005, 0.0005, 0.5); }
/* What of the slopes the pixel does not show; dNx, dNy — change of N.xz to the next pixels */
fn roughAt(dNx: vec2f, dNy: vec2f) {
  /* Sun glint roughness α² — variance of slopes of waves that are not visible as facets in this pixel:
     - FFT waves shorter than a pixel (lostF, from the spectrum: spectrum.js);
     - what the ripples did not show: the Cox–Munk leftover sea.ripR (σ² = 0.003 + 0.00512·U minus FFT waves) less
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
  let rim = smoothstep(0.5, 3.0, abs(dot(N, V)) / nvL);
  varU = gOwnLost + lostF + sea.ripFar.x * min(lm / 3.0, 1.0) + gust * sea.ripFar.y + max(gust * (sea.ripR - sea.ripFar.x - sea.ripFar.y) - ripVar, 0.0) + rim * inPix * (dot(dNx, dNx) + dot(dNy, dNy)) / 12.0;
  alpha2 = roughOf(varU);
}
/* Is it the front slope of the large wave, where it breaks, 0…1 */
fn frontAt(u2: vec2f) -> f32 {
  let sW = n1.xy + textureSampleLevel(wavesT, wrapS, u2, 1, LODJ).xy;
  return smoothstep(0.0, 0.25, dot(-sW, sea.windD) * inverseSqrt(1.0 + dot(sW, sW)));
}
/* Glow of the plankton: a cell flashes where the shear of the water is above its threshold, 0.02–0.3 Pa by species. In the open water the shear is ten times below it, in a breaker
   (~0.8 W/kg, ~0.9 Pa) far above: all the cells flash at once, and spend their light. So it is brightest at the moment of the collapse, fades in about half a
   second, faster than the foam, and leaves a short dim trail that falls apart into sparks. The deeper layers are blurred: the water scatters the light into a soft halo.
   The wind drags the skin of the water at ~0.1 Pa, about the threshold: in fresh wind single sparks flash over the sea, calm water stays dark.
   sh — where the deeper layers are seen beside the point, m of a metre of depth; front — of frontAt; tx1 — cell of the foam, m */
fn bioGlow(sh: vec2f, front: f32, tx1: f32) -> vec3f {
  let pT = qB - ripOff - sea.patPos;
  var turb = 0.0; var deep = 0.0;
  if (sea.foamK > 0.0){
    let uB = rest - ripOff;
    let lB = log2(max(fpx / tx1, 1.0)); let wide = smoothstep(1.0, 4.0, lB);
    let f0 = textureSampleLevel(foamT, wrapS, uB / TILE1_M, max(lB, 1.0)).rg; let f1 = textureSampleLevel(foamT, wrapS, (uB + 0.6 * sh) / TILE1_M, max(lB, 2.2)).rg;
    let g2 = textureSampleLevel(foamT, wrapS, (uB + sea.bub.y * sh) / TILE1_M, max(lB, 3.4)).g;
    /* Far away a texel holds the mean of a whole trail, and a power of the mean is less than the mean of the powers: there the field itself, as much less as the flash is shorter */
    let pw = mix(sea.bioT.xy, vec2f(1.0), wide); let k = mix(vec2f(1.0), 1.0 / sea.bioT.xy, wide);
    let fl = pow(clamp(vec2f(f0.r, f1.r) * sea.bioT.z, vec2f(0.0), vec2f(1.0)), pw.xx) * k.x;
    let tr = pow(clamp(vec3f(f0.g, f1.g, g2), vec3f(0.0), vec3f(1.0)), pw.yyy) * k.y;
    let gr = clamp(1.0 + 1.8 * fnoise(pT / 0.45, fpx / 0.45) + 1.4 * fnoise(pT / 0.13 + 5.1, fpx / 0.13), 0.2, 2.5);
    turb = 0.9 * fl.x * mix(gr, 1.0, 0.5 * fl.x) + 0.12 * tr.x * gr;
    deep = 0.45 * fl.y + 0.12 * tr.y + 0.10 * tr.z;
  }
  if (sea.brk > 0.0) { turb += 0.9 * front * min(breakAmp(jacT, (rest - ripOff) / TILE1_M), 1.0); }   /* the spilling crest, before there is foam on it */
  /* Part of the light is in large single sparks: near the camera they are seen one by one, far away they merge into the even glow */
  let one = sea.bioS.z * (1.0 - smoothstep(0.02, 0.064, fpR)); let dn = min(gPlk, 4.0); var sp = 0.0;
  let dt = dQx.x * dQy.y - dQx.y * dQy.x; let ar = sqrt(abs(dt));
  let J = mat2x2f(dQy.y, -dQx.y, -dQy.x, dQx.x) * (1.0 / select(1e-9, dt, abs(dt) > 1e-9));
  if (one > 0.0 && turb > 0.02) { sp = 6.0 * one * bioSparks(pT + 7.3, fpR, J, ar, min(1.5 * turb, 1.0), 0.12, 0.7, 1.0); }
  /* shaken water glows by the density of the plankton in it: bright in its clouds, almost dark between them; for the sparks of the wind the density is their number */
  let c = sea.bio * dn * (sea.bioC * (turb * (1.0 - 0.6 * one) + sp) + sea.bioD * deep);
  /* Sparks of the wind in three layers: the rarer, the brighter and the farther seen, 2 and 4 times. Beyond the last one their light goes on as a faint even shimmer (its strength by eye),
     or the sparks end in a ring around the camera */
  let pS = sea.bioS.x * gust * gPlk;
  return c + sea.bioC * sea.bioS.y * (bioSparks(pT, fpR, J, ar, pS, 0.3, 5.0, 1.0) + bioSparks(pT + 3.1, fpR, J, ar, pS, 1.2, 3.0, 4.0) + bioSparks(pT + 11.7, fpR, J, ar, pS, 5.0, 3.0, 16.0)
                             + 0.006 * min(pS, 1.0) * smoothstep(0.85, 2.65, fpR));
}
/* The normal at the top of a crest, turned back to the eye: after wavesAt (and roughAt, which looks at it as it is) */
fn towardEye() {
  nvL = max(0.35 * abs(V.y), 0.02);
  let nv = dot(N, V);
  /* On the top of a crest the triangles stand out over the real wave, and its normal there turns away from the camera. It is bent back smoothly, over a range that follows the angle of the view: with a hard
     limit at the horizontal a bright line of the sky at the horizon ran along the crests, torn by the triangles */
  let nvB = clamp(nv, 0.0, 2.0 * nvL);
  if (nv < 2.0 * nvL) { N = normalize(N + V * (nvL + nvB * nvB / (4.0 * nvL) - nv)); }
}
/* What both sides of the surface begin with (scene/water.wgsl, scene/waterbelow.wgsl): the point of the mesh at the pixel, its waves and ripples, the roughness, what the nodes know. under — for the eye in the water. Only from the top level of main: it takes derivatives */
fn surfaceHere(under: bool) {
  fourNow();
  if (!fromMesh(pixel.xy)) { discard; }
  if (gWaked != WATER_WAKE) { discard; }   /* it belongs to the other program: near a body or not */
  /* With the lens in the surface each shader draws its own side. A pixel of the other one is counted on up to the last derivative if its quad of 2 × 2 has a pixel of this side */
  let mine = pixelStartsUnder(sea.pxS) == under;
  if (cam.nearSurf > 0.5) { var own = f32(mine); own += abs(dpdx(own)); own += abs(dpdy(own)); if (own < 0.5) { discard; } }
  S = sea.sun;
  restAt(vRest, vLip);
  dQx = gX; dQy = gY;
  wavesAt(true);
  let two = unpack2x16float(gTwo); let gR = two.x; lm = two.y;
  var dNx = dpdx(N.xz); var dNy = dpdy(N.xz);
  /* over the edge of a crest the normal of the neighbour belongs to another wave: its change goes as along the other axis, by the size of the pixel */
  if (gEx) { dNx = select(dNy * sqrt(min(1.0 / gR, 9.0)), vec2f(0.0), gEy); }
  if (gEy) { dNy = select(dNx * sqrt(min(gR, 9.0)), vec2f(0.0), gEx); }
  if (!mine) { discard; }   /* no derivatives below */
  roughAt(dNx, dNy);
  nodesHere();
}
