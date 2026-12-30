/* The waves of the three cascades of the FFT, a layer each — coarse, middle, fine: slopes (RG) with λJxx and λJzz (BA); λJxz (R) with the height (G) */
uniform sampler2DArray uWaves, uHeights;
uniform float uL1;
uniform float uUnder, uCamDepth;   /* 1 — camera under water; camera depth below the surface, m */

/* Water of the selected sea (js/ocean/seas.js): absorption a, scattering by particles b_p and by the water
   itself b_w of the Jerlov type (Solonenko, Mobley 2015), channels R/G/B — 600/550/450 nm, in red more, as the eye sees it
   (RED_MORE), already multiplied by the correction of the «Clarity» slider and, b_p, by the «Particles» slider; in a and b_p
   is also the silt at the camera (below). Scattering by water is symmetric (back fraction 0.5), by particles strongly forward: mean cosine g = 0.924, back fraction 0.0183 (after Petzold). From a, b_w, b_p — every quantity below,
   the same for water above, below and for the floor. t — «water body» patches (0 — 1.4× more particles, 1 — 0.6×),
   0.5 — average water. */
uniform vec3 uWaterA, uWaterBp, uWaterBw;
/* Per-frame constants from JS (scene/env.js, the same formulas in double): the sky irradiance that entered the
   water (waterEdSky), and the diffuse attenuation of average water waterKd(WATER_T). Not computed per pixel. */
uniform vec3 uEdSky, uKdT;
/* Light of the frame (scene/celestial.js, skyState): the source uSun is the sun by day and the moon by night. uSunE — its irradiance with the
   fade at the horizon (with the part clouds scatter): water body, foam, floor, spray; uDiscC, uHaloC — the disc of the sun and the halo in
   the sky; uSkyHor, uSkyZen — sky at the horizon and the zenith; uTwiC, uTwiD — twilight glow and its azimuth; uCloudC, uMistC —
   colours of clouds and spray haze */
uniform vec3 uSunE, uDiscC, uHaloC, uSkyHor, uSkyZen, uTwiC, uCloudC, uMistC;
/* uGlareC — glow of the eye and of the air around the disc; uDiscQ — radius of the disc, rad, and its height to width, share of it
   the overcast leaves */
uniform vec3 uGlareC, uDiscQ, uWarmC;   /* uWarmC — tint of the sky around a low sun */
uniform vec2 uTwiD;
uniform vec3 uEdUp;   /* the irradiance of a horizontal plane that entered the water, sun and sky (waterEdUpJS, scene/env.js) */
uniform sampler2D uCloudTex;   /* cloud fbm on their plane (scene/clouds.frag), a ±3.6 window around the wind shift */
uniform float uScatK;     /* slider «Light in water»: multiplier of the sun light in the body, 0 — none */
uniform float uHaze;      /* attenuation of light in clear air, 1/m (applyHaze) */
uniform float uSurfLoss;  /* fraction of light reflected by foam on the surface (from the Monahan foam coverage) */
const float WATER_GP = 0.924, WATER_BBP = 0.0183;
const float WATER_T = 0.5;   /* average water: floor and underwater view */
/* Plankton on top of the water of the sea (js/ocean/seas.js, planktonIOP): absorption, scattering, backscattering at its mean density.
   gPlk — density here to the mean one: a pass that knows the place sets it, the per-frame constants from JS are for 1 */
uniform vec3 uPlkA, uPlkBp, uPlkBb;
uniform vec3 uPlkCh;      /* the chalk of coccolithophores within uPlkBb. Its plates come off the cells and spread: its patches are far weaker than those of the cells, 0.7 + 0.3·gPlk (by eye) */
float gPlk = 1.0;
/* Silt that the waves raise from the floor (js/ocean/seas.js): scattering of particles, and SILT_A of it, by colours, is absorption. uWaterA and uWaterBp hold that at the camera, and so do the per-frame constants
   from JS. gSilt — the silt here less that one, 1/m: over a floor with a map of heights a pass that knows the ground sets it by siltPlace; without a map the silt is the same everywhere, and it stays 0 */
uniform vec4 uSiltW;      /* the wind waves: height · frequency / 2.828, m/s, and wave number, 1/m; the same of the swell */
uniform vec3 uSiltK;      /* speed of the water at the ground from which silt rises, m/s; its amount, 1/m; the silt at the camera, 1/m */
const vec3 SILT_A = vec3(0.01, 0.02, 0.05);
float gSilt = 0.0;
/* gSilt over ground h metres deep: a copy of siltAt, change them together */
float siltPlace(float h){
  vec2 u = uSiltW.xz / sinh(min(uSiltW.yw * max(h, 0.5), 50.0));
  float x = max(dot(u, u) / (uSiltK.x * uSiltK.x) - 1.0, 0.0);
  return uSiltK.y * x / (1.0 + x / 12.0) - uSiltK.z;
}
vec3 waterA(float t){ return uWaterA + gSilt * SILT_A + uPlkA * gPlk; }
vec3 waterBp(float t){ return (uWaterBp + gSilt) * mix(1.4, 0.6, t) + uPlkBp * gPlk + 35.0 * (1.0 - gPlk) * uPlkCh; }   /* 35 = 0.7 / backward share 0.02 */
/* backscattering */
vec3 waterBb(float t){ return 0.5 * uWaterBw + WATER_BBP * (uWaterBp + gSilt) * mix(1.4, 0.6, t) + uPlkBb * gPlk + 0.7 * (1.0 - gPlk) * uPlkCh; }
/* image attenuation along the path, 1/m: absorption and scattering; what particles scatter forward (by an angle
   ~g) is not lost: it leaves the image of a small detail and comes to the eye from around it. So it does not take from the brightness, only
   from the contrast of a pattern (imageKeep), and their contribution here is b_p·(1 − g) */
vec3 waterCt(float t){ return waterA(t) + uWaterBw + waterBp(t) * (1.0 - WATER_GP); }
/* Share of the contrast of a detail D metres large against what is around it that s metres of water leave; b — scattering of the particles, 1/m, that of green for all the colours, or details would take a tint.
   For the waves seen from below only. The floor and what stands in the water are drawn as they are, behind the haze of the water: mixed with what is around it a solid thing looks transparent.
   What is not scattered stays, and of the light scattered forward what turns by less than half the angular size of the detail: its share by the law of Fournier and Forand
   with the backward share of Petzold's particles, fitted within 0.03. That of Henyey and Greenstein will not do here: it has 0.17 of the light within 3° in place of 0.45, and the waves came out woolly. Every further scattering widens the angle.
   The limits of sight of the floor and of things (js/scene/sight.js) know nothing of it, as the picture: they go by waterCt alone */
float imageKeep(float b, float s, float D){
  float t = max(b * s, 1e-6), sharp = exp(-t), th = min(atan(0.5 * D, s) * sqrt(3.0 / max(t, 1.0)), 3.14159265);
  return sharp + (1.0 - sharp) / (1.0 + pow(0.06 / th, 0.9));
}
/* The size for it, m: of the waves of the surface seen from below */
const float KEEP_PATTERN = 1.0;
/* diffuse attenuation of irradiance with depth, 1/m, after Lee et al. 2005, 2013:
   (1 + 0.005·θ)·a + 4.259·(1 − 0.265·η_w)·(1 − 0.52·e^(−10.8·a))·b_b, θ — the sun zenith angle in degrees,
   η_w — the water fraction of the backscattering */
vec3 waterKd(float t){
  vec3 a = waterA(t), bb = waterBb(t), eta = 0.5 * uWaterBw / bb;
  float th = degrees(acos(clamp(uSun.y, 0.0, 1.0)));
  return (1.0 + 0.005 * th) * a + 4.259 * (1.0 - 0.265 * eta) * (1.0 - 0.52 * exp(-10.8 * a)) * bb;
}
/* diffuse attenuation of multiply scattered light (diffusion approximation): √(3a(a + b')) */
vec3 waterMuD(float t){ vec3 a = waterA(t); return sqrt(3.0 * a * (a + uWaterBw + waterBp(t) * (1.0 - WATER_GP))); }
/* reflectance of the water body below the surface r_rs = L_u/E_d, 1/sr (QAA, Lee et al. 2002): 0.089·u + 0.125·u², u = b_b/(a + b_b) */
vec3 waterRrs(float t){ vec3 bb = waterBb(t); vec3 u = bb / (waterA(t) + bb); return 0.089 * u + 0.125 * u * u; }
#define ABSORB uKdT
/* The floor (src/floors): albedo of its ground and the mean one of all that lies there, for the light from the floor under water (floorMean, js/scene/env.js) */
uniform vec3 uFloorGround, uFloorMean;
vec3 floorAlbMean(){ return uFloorMean; }
/* Measured albedo of what grows on the floor (Maritorena, Morel, Gentili 1994, fig. 6; HydroLight/OSOAA data), at 600/550/450 nm:
   green algae (Boodlea), brown algae (Turbinaria and Sargassum), red coralline algae. For living coral no measurements were found: it is
   taken like brown algae (their colour comes from symbiotic algae), an estimate. */
const vec3 ALB_GREEN = vec3(0.215, 0.269, 0.055);
const vec3 ALB_BROWN = vec3(0.094, 0.058, 0.024);
const vec3 ALB_RED = vec3(0.179, 0.073, 0.073);

/* Share of the sky the clouds cover in direction d (0 — clear): the clouds appear only with the slider */
float cloudA(vec3 d){
  if (d.y <= 0.02 || uStorm <= 0.0) return 0.0;   /* cloud cover 0 — the noise is not computed (a reflection in every water pixel, the sky) */
  vec2 uv = d.xz / (d.y + 0.15) * 0.6;   /* |uv| ≤ 3.53 at d.y > 0.02; the wind shift is in the texture */
  float c = smoothstep(0.5 - 0.35 * uStorm, 0.85 - 0.2 * uStorm, textureLod(uCloudTex, (uv + 3.6) / 7.2, 0.0).r * 0.875);
  return c * mix(0.6, 0.9, uStorm) * smoothstep(0.02, 0.2, d.y) * smoothstep(0.0, 0.15, uStorm);
}
/* Sky in direction d without the disc of the sun; S — the light source. The disc and the glow around it are addSun: the reflection in water
   takes only skySun, the sun on the water is the glint and must not be counted twice. The moon disc and the stars are only in sky.frag */
vec3 skySun(vec3 d, vec3 S){
  /* Colour — mediump (FP16 where the driver offers it: ≤ 2 steps, numpy); proximity to the sun — through
     om = |d − S|²/2 = 1 − d·S (unit vectors): in FP16 the difference 1 − d·S loses precision. */
  mediump float y = max(d.y, 0.0);
  mediump vec3 col = mix(uSkyHor, uSkyZen, pow(y, 0.45));
  vec3 dS = d - S;
  float om = 0.5 * dot(dS, dS);
  mediump float sd = max(1.0 - om, 0.0);
  mediump float s2 = sd * sd, s4 = s2 * s2, s8 = s4 * s4, s16 = s8 * s8, s32 = s16 * s16, s64 = s32 * s32;   /* powers by multiplication */
  col += uHaloC * (s64 * s32 * s4 * 0.4 + s4 * s2 * 0.15);
  if (uTwiC.r > 0.0){
    mediump float az = 0.5 + 0.5 * dot(d.xz, uTwiD) / max(length(d.xz), 1e-3);
    col += uTwiC * exp(-6.0 * y) * az * az * az;
  }
  col *= mix(vec3(1.0), uWarmC, exp(-12.0 * om));   /* golden sky around a low sun, ~20° */
  return mix(col, uCloudC, cloudA(d));
}
/* Offset from the centre S of a disc flattened by refraction, q — height to width: the offset is stretched back to a circle */
vec3 discOff(vec3 d, vec3 S, float q){
  vec3 e = d - S, U = normalize(vec3(-S.x * S.y, 1.0001 - S.y * S.y, -S.z * S.y));
  return e + U * dot(e, U) * (1.0 / q - 1.0);
}
/* Glow around a disc of radius r: 1 at the centre, falls about as the square of the angle, like the glare in the eye */
float glareAt(float t2, float r){ return pow(1.0 + t2 / (2.2 * r * r), -1.3); }
/* Sky c with the disc of the sun and the light around it. px — angle of a pixel; A — cover of the clouds here (cloudA).
   The light of the disc is added to that of the sky: the air in front of the sun shines too, and a disc drawn in place of the sky came out darker than
   the sky beside it. Clouds hide the disc, then its glow, and scatter the light forward into a wide bright patch in place of the sun.
   px 0 — the glow without the disc */
vec3 addSun(vec3 c, vec3 d, vec3 S, float px, float A){
  if (uDiscQ.z + uHaloC.r <= 0.0) return c;
  vec3 e = discOff(d, S, uDiscQ.y);
  float t2 = dot(e, e), r = sqrt(t2) / uDiscQ.x, tau = 8.0 * A;
  float in1 = px > 0.0 ? 1.0 - smoothstep(-0.8, 0.8, (r - 1.0) * uDiscQ.x / px) : 0.0;
  float limb = 0.55 + 0.45 * sqrt(max(1.0 - r * r, 0.0));   /* the edge of the sun is darker */
  c += uGlareC * glareAt(t2, uDiscQ.x) * exp(-0.4 * tau)
     + uHaloC * (exp(-20.0 * t2) * A * (1.0 - A) * 1.2);
  return c + uDiscC * (limb * in1 * uDiscQ.z * exp(-tau));
}

/* π · mean sky radiance (zenith and horizon against the sun equally) · 0.94 · (1 − uSurfLoss) — computed by JS
   (scene/env.js, edSkyJS) from skySun: it does not depend on the pixel. */
vec3 waterEdSky(vec3 S){ return uEdSky; }
/* Radiance of the water body under water along view direction v at irradiance E: down — r_rs·E (light scattered
   back by the body), toward the horizon it grows by the factor h, up — to E/π by v.y^2.5 (this part is fitted by eye).
   h is fitted to a Monte Carlo of the scattering in numpy (types I–III, sun at 30°, within ~25 %): for water itself it
   grows 1.45 times, for particles up to 4 times, less where the reflectance is already high (r_rs). Before, E/π was mixed in
   below the horizon too: on steep slopes, seen along nearly horizontal rays, clear water got a grey veil, red 80 times
   too bright.
   One function for the view from under water, for the light on the path through a crest and to the floor, and
   for the body seen from above. */
vec3 waterRad(vec3 v, vec3 E, float t){
  vec3 r = waterRrs(t), eta = 0.5 * uWaterBw / waterBb(t);
  vec3 h = 1.0 + (1.0 + min(v.y, 0.0)) * (0.45 * eta + 3.0 * (1.0 - eta) / (1.0 + 60.0 * r));
  float w = pow(clamp(v.y, 0.0, 1.0), 2.5);
  return E * mix(r * h, vec3(0.31831), w);
}
/* Light scattered back by a bubble cloud in the upper water, as a share of E, 1/sr: bb — backscattering of the bubbles at
   the surface, 1/m (it falls e times over z metres), vy — vertical part of the view ray in water. A fit to the same Monte Carlo
   (bubble phase function with a mean cosine of 0.8, back fraction 0.03; bb 0.02–0.2 at z = 1.5, spread ~12 %). The water between the
   bubbles absorbs red: the cloud is turquoise. */
const float BUBBLES_MOST = 0.296;   /* that of a dense cloud */
vec3 waterBubbles(float bb, float z, float vy, float t){
  vec3 x = 4.65 * bb / (1.0 / z + 5.43 * waterA(t)) * (1.0 + 2.33 * (1.0 + min(vy, 0.0)));
  x = pow(x, vec3(1.325));
  return BUBBLES_MOST * x / (1.0 + x);
}
/* The body seen from above along the refracted ray T (the view direction in water): the radiance in water is
   divided by n² = 1.7689 on the way out into air and by 1 − 1.7·r_rs — light reflected by the surface back into
   the body (R_rs = 0.52·r_rs/(1 − 1.7·r_rs), QAA; the surface transmission (1 − F) is in water.frag). */
vec3 waterLinf(vec3 T, float t){
  return waterRad(T, uEdUp, t) / (1.7689 * (1.0 - 1.7 * waterRrs(t)));
}

/* Air haze — clear marine air: uHaze — attenuation by Koschmieder, 3.91 / visibility, 1/m (3.91 ≈ ln 50, a 2 % contrast
   threshold). The visibility is that of the scene (air.visibility, js/ocean/settings.js); in the seas of the page it is 23 km
   (the MODTRAN Rural-VIS-23km model), 1.7·10⁻⁴ 1/m. The former 0.0012 1/m meant a visibility of 3.3 km: a light veil lay on
   the dark water already at the boat, and the water nearby looked matte. */
vec3 applyHaze(vec3 col, vec3 hazeCol, float dist){ return mix(col, hazeCol, 1.0 - exp(-dist * uHaze)); }

/* Sea spray haze (uMistC) near the surface in strong wind: density rho0*exp(-y/H), the integral along the ray */
float mistDepth(float ye, float yp, float d){
  const float H = 4.0;
  ye = max(ye, 0.0);
  yp = max(yp, 0.0);
  float rho0 = 0.005 * uMist;   /* surface extinction, 1/m: slider 0.2 — visibility ~4 km, 1 — ~800 m (3.912 / rho0) */
  float dy = ye - yp;
  float avg = (abs(dy) < 0.01) ? exp(-yp / H) : H * (exp(-yp / H) - exp(-ye / H)) / dy;
  return rho0 * d * avg;
}
vec3 applyMist(vec3 col, float ye, float yp, float d, vec3 S){
  return mix(col, uMistC, 1.0 - exp(-mistDepth(ye, yp, d)));
}

/* Water surface slope (dh/dx, dh/dz) at point x, smoothed to the scale foot through mip levels */
vec2 surfSlope(vec2 x, vec3 lod){
  return textureLod(uWaves, vec3(x / uL1, 0.0), lod.x).xy + textureLod(uWaves, vec3(tile2(x), 1.0), lod.y).xy + textureLod(uWaves, vec3(tile3(x), 2.0), lod.z).xy;
}

/* Light and shade on the floor from real waves. The sun ray Tr (already refracted, going down) enters the water
   at point x and reaches the floor at y = x + D*(r0 + K*grad h): the wave slope deflects the ray.
   Brightness = 1/|det dy/dx|: under a crest the rays converge (a bright vein), under a trough they diverge (a shadow).
   blur — blurring by the water body, m: it increases the step of slope averaging, and the caustic pattern fades. */
float waveCaustic(vec3 p, vec3 Tr, float blur){
  const float K = 0.25;                                  /* 1 - 1/1.33 */
  float D = max(-p.y, 0.0);
  vec2 r0 = Tr.xz / max(-Tr.y, 0.3);
  float foot = max(0.05 * D, 0.4) + blur;                /* waves shorter than this are blurred at such a depth */
  vec3 lod = max(log2(foot * 256.0 / vec3(uL1, TILE2_M, TILE3_M)), 0.0);
  vec2 x = p.xz - D * r0;
  x = p.xz - D * (r0 + K * surfSlope(x, lod));    /* refinement of the ray entry point */
  vec2 sxp = surfSlope(x + vec2(foot, 0.0), lod), sxm = surfSlope(x - vec2(foot, 0.0), lod);
  vec2 szp = surfSlope(x + vec2(0.0, foot), lod), szm = surfSlope(x - vec2(0.0, foot), lod);
  float hxx = (sxp.x - sxm.x) / (2.0 * foot);
  float hzz = (szp.y - szm.y) / (2.0 * foot);
  float hxz = 0.5 * ((sxp.y - sxm.y) + (szp.x - szm.x)) / (2.0 * foot);
  float kd = K * D;
  float det = (1.0 + kd * hxx) * (1.0 + kd * hzz) - kd * kd * hxz * hxz;
  return clamp(1.05 / (abs(det) + 0.2), 0.0, 5.0);
}

/* Fine sand relief: ridges ~0.9 m with sharp crests and ripples ~0.24 m. x — height, yz — its slope over p. fp — metres per pixel,
   detail fades when it becomes finer than a pixel. The slope goes through the formulas together with the height: by three heights 4 cm apart, each from six hashed noises, it took half the time of the floor */
vec3 sandN(vec2 p){ return vec3(0.5, 0.0, 0.0) + 0.55 * fnoiseDL(p, 0.0); }
vec3 floorDetail(vec2 p, float fp){
  float w1 = 1.0 - smoothstep(0.25, 0.7, fp), w2 = 1.0 - smoothstep(0.06, 0.18, fp);
  if (w1 <= 0.0) return vec3(0.0);
  /* bent place w with its derivatives over p.x, p.y; ang — direction of the ridges, ga — its slope */
  vec3 bx = sandN(p * 0.18), by = sandN(p * 0.18 + 7.7), n = sandN(p * 0.07 + 3.0);
  vec2 w = p + 2.0 * vec2(bx.x, by.x), wx = vec2(1.0 + 0.36 * bx.y, 0.36 * by.y), wy = vec2(0.36 * bx.z, 1.0 + 0.36 * by.z);
  /* The ridges have one direction, the slow noise n in their phase bends them by up to ~25°. A direction that itself changes from place to place would multiply with the distance from the zero of the world: a kilometre away the
     ripples were five times shorter, six kilometres away finer than a pixel */
  const vec2 dir = vec2(1.0, 0.0), e = vec2(0.4536, 0.8912);
  vec2 g = vec2(dot(wx, dir), dot(wy, dir));
  /* ridges: (1 − |sin|)² × 0.45…1 */
  vec3 a = sandN(w * 0.5), b = sandN(w * 0.35 + 4.0);
  float ph = dot(w, dir) * 3.5 + 25.0 * n.x + 2.2 * a.x, s = sin(ph), r = 1.0 - abs(s), q = 0.45 + 0.55 * b.x, r1 = r * r * q;
  vec2 gp = 3.5 * g + 1.75 * n.yz + 1.1 * vec2(dot(a.yz, wx), dot(a.yz, wy));
  /* the crest is rounded over ~4 cm: it is seen as a thin line */
  vec2 g1 = -2.0 * r * q * clamp(14.0 * s, -1.0, 1.0) * cos(ph) * gp + r * r * 0.1925 * vec2(dot(b.yz, wx), dot(b.yz, wy));
  vec3 o = 0.07 * w1 * vec3(r1, g1);
  if (w2 > 0.0){   /* fine ripples — visible only up close */
    vec3 c = sandN(p * 1.5);
    float u = dot(w, e) * 26.0 + 185.0 * n.x + 4.0 * c.x + 5.0 * r1;
    vec2 gu = 26.0 * vec2(dot(wx, e), dot(wy, e)) + 12.95 * n.yz + 6.0 * c.yz + 5.0 * g1;
    o += 0.008 * w2 * vec3(0.5 + 0.5 * sin(u), 0.5 * cos(u) * gu);
  }
  return o;
}

/* Distant floor: its mean colour under the same light, without detail and caustics. Cheap and without a tone jump:
   with distance only details disappear, not the floor itself. */
/* The prints of what stands on the floor (js/scene/imprint.js), three maps, the finest first. uPrint — of each: its middle in the world, m, half the side of the square where it is right, 1 / its side; uPrintK: x — up to this distance from
   the eye everything is drawn as geometry, and of its print only the shade is left; y — 1: there are prints */
uniform sampler2DArray uPrintC, uPrintH;
uniform vec4 uPrint[5];
uniform vec2 uPrintK;
/* The finest map that reaches w, in the world, and is not finer than fp, m, by much: its number and, x, how far it counts there: at its edge the next one takes over */
int printMap(vec2 w, float fp, int from, out float k){
  k = 0.0;
  for (int l = from; l < 5; l++){
    vec2 d = abs(w - uPrint[l].xy);
    float e = uPrint[l].z - max(d.x, d.y);
    if (e > 0.0 && (l == 4 || fp * uPrint[l].w < 0.0025)){ k = smoothstep(0.0, 0.15 * uPrint[l].z, e); return l; }
  }
  return -1;
}
/* What lies on the ground at w: rgb — the light that the things reflect, for that of the ground; a — how much of the ground is left between them; dark — what they take of its light. dist — from the eye, m */
vec4 groundPrint(vec2 w, float fp, float dist, out float dark){
  vec4 c = vec4(0.0, 0.0, 0.0, 1.0);
  dark = 0.0;
  if (uPrintK.y < 0.5) return c;
  float k, k2, seen = smoothstep(uPrintK.x, 1.25 * uPrintK.x, dist);
  int l = printMap(w, fp, 0, k), m;
  if (l < 0) return c;
  vec4 q = textureLod(uPrintC, vec3(w * uPrint[l].w, float(l)), 0.0);
  float d = textureLod(uPrintH, vec3(w * uPrint[l].w, float(l)), 0.0).g;
  if (k < 1.0){
    vec4 q2 = c; float d2 = 0.0;
    if (l < 4 && (m = printMap(w, fp, l + 1, k2)) > 0){
      q2 = mix(c, textureLod(uPrintC, vec3(w * uPrint[m].w, float(m)), 0.0), k2); d2 = k2 * textureLod(uPrintH, vec3(w * uPrint[m].w, float(m)), 0.0).g;
    }
    q = mix(q2, q, k); d = mix(d2, d, k);
  }
  c = mix(c, vec4(0.5 * q.rgb, q.a), seen);
  dark = d * c.a;   /* the shade lies on the ground, not on the thing that throws it */
  return c;
}
float printHigh(vec2 w, int l){ return 8.0 * textureLod(uPrintH, vec3(w * uPrint[l].w, float(l)), 0.0).r; }   /* 8 — PRINT_HIGH */
/* The height of the things in the prints at which a ray that comes to the ground at w has met them, m; way — how far it goes aside for a metre down. g — their slope there */
float printLift(vec2 w, vec2 way, float fp, out vec2 g){
  float k, h = 0.0, t = 7.0;
  g = vec2(0.0);
  int l = printMap(w, fp, 0, k);
  if (l < 0 || l > 3) return 0.0;
  for (int i = 0; i < 5; i++){   /* from the highest ones down; between the last two steps along a straight line */
    float a = printHigh(w - way * t, l), n = t - 1.4;
    if (a >= t) break;
    float b = printHigh(w - way * n, l);
    if (b >= n){
      float u = t, v = n;   /* over it and in it: in the finest map a step is many texels, there it is halved to the place */
      if (l < 2) for (int j = 0; j < 3; j++){ float c = 0.5 * (u + v), q = printHigh(w - way * c, l); if (q >= c){ v = c; b = q; } else { u = c; a = q; } }
      h = v + (u - v) * clamp((b - v) / max(b - v + u - a, 1e-3), 0.0, 1.0); break;
    }
    t = n;
  }
  if (h <= 0.05) return 0.0;
  float e = 1.0 / (1024.0 * uPrint[l].w);
  vec2 q = w - way * h;
  g = clamp(vec2(printHigh(q + vec2(e, 0.0), l) - printHigh(q - vec2(e, 0.0), l), printHigh(q + vec2(0.0, e), l) - printHigh(q - vec2(0.0, e), l)) / (2.0 * e), -1.5, 1.5);
  return h * k;
}
vec3 floorColorFar(vec3 p, vec3 S, vec4 lie){
  float depth = max(-p.y, 0.0);
  /* floor irradiance: sun and sky that entered the water, attenuated by Kd (Lee's Kd already accounts for the sun
     angle); radiance — albedo · E / π */
  vec3 E = (uSunE * max(S.y, 0.0) * 0.97 * (1.0 - uSurfLoss) * uScatK + waterEdSky(S))
         * exp(-ABSORB * depth);
  return (floorAlbMean() * lie.a + lie.rgb) * E * 0.31831;
}

/* Floor blur factor by the water body, m of blur per metre of underwater ray path.
   On a 35 m path this is ~0.28 m: sand grain and fine ripples fade, sand ridges (dunes) stay visible,
   caustics become a little softer. */
const float FLOOR_BLUR_K = 0.008;

/* Normal and albedo of the floor by the last floorColor: whoever calls it adds the light of the lamps by them (lampsMatte, common/lamps.glsl) */
vec3 gFlN, gFlAlb;
/* Floor colour: sand with dunes and grain, soft seagrass meadows.
   Lighting: refracted sun with wave caustics + diffuse light.
   fp — metres per pixel on the floor, blur — blur by the water body, m.
   lite — reduced computation for the top view and distance: without fine ripples, grain and leaf stripes,
   which are blurred by the water body there and not visible.
   f — floor point (floorAt: height, slope, albedo parameters from the floor tile, coral head share), q — its xz. */
vec3 floorColor(FloorPt f, vec2 q, vec3 S, float t, float fp, float blur, bool lite, vec4 lie){
  vec3 p = vec3(q.x, f.h, q.y);
  q += uOrg;   /* p — local, for the waves above; q — in the world, for the pattern of the floor */
  float fpEff = max(fp, blur);   /* blur by water scattering adds to the pixel size */

  /* normal: coarse relief + fine sand ripples. Relief slope — from the floor tile at three scales (averaged over the
     tile cell, floorRelief) plus coral head slopes (analytically, coralHeads). */
  vec2 gH = f.g;
  float d0 = 0.0;
  vec3 Nf;
  if (lite){
    Nf = normalize(vec3(-gH.x, 1.0, -gH.y));
  } else {
    vec3 fine = uFloorLook.y * floorDetail(q, fpEff);
#ifdef FLOOR_SAND
    /* the ripples end where pieces of corals lie: on the open clean sand they are whole */
    fine *= 1.0 - uRubble * max(0.75 * smoothstep(0.36, 0.66, 0.65 * vnoise(q / 9.0 + 31.7) + 0.35 * vnoise(q / 2.3 + 5.1)), gFoot);
#endif
    d0 = fine.x;
    Nf = normalize(vec3(-gH.x - fine.y, 1.0, -gH.y - fine.z));
  }

  /* sand: large tone patches, light dune crests, grain */
  float wGrain = 1.0 - smoothstep(0.01, 0.04, fpEff);
  float wMid   = 1.0 - smoothstep(0.05, 0.2, fpEff);
  /* Albedo of the ground, tone patches ±15 % */
  float fbS = f.b.r;   /* sand tone from the floor tile */
  vec3 alb = uFloorGround * mix(0.85, 1.15, fbS);
  if (!lite){
    alb *= 0.92 + 0.16 * clamp(d0 / 0.07, 0.0, 1.0);
    if (wMid > 0.0) alb *= 1.0 + (wGrain > 0.0 ? wGrain * 0.16 * (vnoise(q * 60.0) - 0.5) : 0.0) + wMid * 0.10 * (vnoise(q * 11.0) - 0.5);
#ifdef FLOOR_SAND
    vec2 near = vec2(0.0);
    coralSand(p.xz, q, fpEff, near, alb);
    Nf = normalize(Nf / Nf.y - vec3(near.x, 0.0, near.y));
#endif
  }

  /* soft seagrass meadows: patches of two scales, leaf stripes only up close */
  float wB = 1.0 - smoothstep(0.1, 0.35, fpEff);
  float grass = f.b.g;   /* seagrass from the floor tile */
  float blades = 0.5;
  float gm;
  if (lite){
    gm = grass * 0.68;
  } else {
    if (uFloorLook.z > 0.0){   /* leaf stripes — only where there are meadows */
      blades = vnoise(vec2(q.x * 6.0 + 1.6 * sin(t * 0.6 + q.y * 0.3), q.y * 1.1));
      gm = grass * mix(0.68, smoothstep(0.25, 0.65, blades + 0.35 * grass), wB);
    } else gm = 0.0;
  }
  gm *= uFloorLook.z;
  alb = mix(alb, ALB_GREEN * mix(0.6, 1.0, blades), gm * 0.95);
  /* Corals: on heads — colony colour in patches of ~3 m, rough
     surface darker in pits (fbm ~0.3 m, fades with pixel size) */
  if (floorCoral()){
    float m = f.m;
    if (m > 0.0){
      float k = f.b.b * 3.0;   /* colonies in patches (~3 m, from the floor tile): brown, red calcareous, green */
      vec3 cc = k < 1.0 ? mix(ALB_BROWN, ALB_RED, k) : (k < 2.0 ? mix(ALB_RED, ALB_GREEN, k - 1.0) : mix(ALB_GREEN, ALB_BROWN, k - 2.0));
      float wR = 1.0 - smoothstep(0.08, 0.3, fpEff);
      cc *= 0.75 + 0.5 * mix(0.5, f.b.a, wR);   /* colony roughness (~0.3 m, fine tile scale) */
      alb = mix(alb, cc, m);
    }
  }

  alb = alb * lie.a + lie.rgb;   /* what stands there, as its print (groundPrint) */
  gFlN = Nf; gFlAlb = alb;
  /* light: under water the sun shines along the refracted ray */
  float depth = max(-p.y, 0.0);
  /* Floor irradiance: sun along the refracted ray Tr — horizontal irradiance E_sun·S.y·0.97 (Fresnel at
     entry), on a tilted facet ·(Nf·(−Tr))/(−Tr.y), with caustics; sky — irradiance of the entering sky, on
     a tilted facet (0.5 + 0.5·Nf.y). Attenuation with depth by Kd (Lee: the sun angle is already in it).
     Radiance — albedo · E / π, in the same units as the water body (waterRad). */
  vec3 Esun = vec3(0.0);
  if (S.y > 0.0){
    vec3 Tr = refract(-S, vec3(0.0, 1.0, 0.0), 0.75);
    float c = mix(waveCaustic(p, Tr, blur), 1.0, 0.6 * uStorm);    /* under clouds the light is diffuse, the pattern weaker */
    Esun = uSunE * S.y * 0.97 * (1.0 - uSurfLoss) * uScatK   /* «Light in water» */
         * max(dot(Nf, -Tr), 0.0) / max(-Tr.y, 0.05) * c;
  }
  vec3 E = (Esun + waterEdSky(S) * (0.5 + 0.5 * Nf.y)) * exp(-ABSORB * depth);
  return alb * E * 0.31831;
}
/* A point p seen from cam through the air: spray haze and clear-air haze, for the floor of the wire mode and the objects of a host */
vec3 airFog(vec3 col, vec3 cam, vec3 p, vec3 dir, float dist){
  if (uMist > 0.0) col = applyMist(col, cam.y, p.y, dist, uSun);   /* no haze — not computed */
  /* haze colour — as of water (water.frag): horizon in the view direction, at the nadir — without azimuth and without sun */
  float lhD = length(dir.xz);
  vec2 sAz = normalize(uSun.xz + 1e-4);
  vec3 hazeC = skySun(vec3(-sAz.y, 0.0, sAz.x), uSun);
  if (lhD > 1e-5) hazeC = mix(hazeC, skySun(vec3(dir.x / lhD, 0.0, dir.z / lhD), uSun), smoothstep(0.05, 0.25, lhD));
  return applyHaze(col, hazeC, dist);
}
/* An object of the host, lit as in air (col), at point p, z metres under the water: the light fades on the way down, and the waves gather it into veins, as on
   the floor. The facet is not known here, so the veins are softer than on the floor (0.6, by eye) */
vec3 underLit(vec3 col, vec3 p, float z, float blur){
  float c = uSun.y > 0.0 ? mix(1.0, waveCaustic(p, refract(-uSun, vec3(0.0, 1.0, 0.0), 0.75), blur), 0.6 * (1.0 - 0.6 * uStorm)) : 1.0;
  return col * c * exp(-uKdT * z);
}
