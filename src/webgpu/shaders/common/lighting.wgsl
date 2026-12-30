/* The waves of the three cascades of the FFT, a layer each — coarse, middle, fine: slopes (RG) with λJxx and λJzz (BA); λJxz (R) with the height (G) */

/* Water of the selected sea (common/ocean/seas.js): absorption a, scattering by particles b_p and by the water
   itself b_w of the Jerlov type (Solonenko, Mobley 2015), channels R/G/B — 600/550/450 nm, in red more, as the eye sees it
   (RED_MORE), already multiplied by the correction of the «Clarity» slider and, b_p, by the «Particles» slider; in a and b_p
   is also the silt at the camera (below). Scattering by water is symmetric (back fraction 0.5), by particles strongly forward: mean cosine g = 0.924, back fraction 0.0183 (after Petzold). From a, b_w, b_p — every quantity below,
   the same for water above, below and for the floor. t — «water body» patches (0 — 1.4× more particles, 1 — 0.6×),
   0.5 — average water. */

/* Per-frame constants from JS (common/scene/env.js, the same formulas in double): the sky irradiance that entered the
   water (waterEdSky), and the diffuse attenuation of average water waterKd(WATER_T). Not computed per pixel. */

/* Light of the frame (common/scene/celestial.js, skyState): the source sea.sun is the sun by day and the moon by night. sea.sunE — its irradiance with the
   fade at the horizon (with the part clouds scatter): water body, foam, floor, spray; sea.discC, sea.haloC — the disc of the sun and the halo in
   the sky; sea.skyHor, sea.skyZen — sky at the horizon and the zenith; sea.twiC, sea.twiD — twilight glow and its azimuth; sea.cloudC, sea.mistC —
   colours of clouds and spray haze */

/* sea.glareC — glow of the eye and of the air around the disc; sea.discQ — radius of the disc, rad, and its height to width, share of it
   the overcast leaves */

const WATER_GP: f32 = 0.924; const WATER_BBP: f32 = 0.0183;
const WATER_T: f32 = 0.5;   /* average water: floor and underwater view */
/* Plankton on top of the water of the sea (common/ocean/seas.js, planktonIOP): absorption, scattering, backscattering at its mean density.
   gPlk — density here to the mean one: a pass that knows the place sets it, the per-frame constants from JS are for 1 */

var<private> gPlk: f32 = 1.0;
/* Silt that the waves raise from the floor (common/ocean/seas.js): scattering of particles, and SILT_A of it, by colours, is absorption. sea.waterA and sea.waterBp hold that at the camera, and so do the per-frame constants
   from JS. gSilt — the silt here less that one, 1/m: over a floor with a map of heights a pass that knows the ground sets it by siltPlace; without a map the silt is the same everywhere, and it stays 0 */

const SILT_A: vec3f = vec3f(0.01, 0.02, 0.05);
var<private> gSilt: f32 = 0.0;
/* gSilt over ground h metres deep: a copy of siltAt, change them together */
fn siltPlace(h: f32) -> f32 {
  let u = sea.siltW.xz / sinh(min(sea.siltW.yw * max(h, 0.5), vec2f(50.0)));
  let x = max(dot(u, u) / (sea.siltK.x * sea.siltK.x) - 1.0, 0.0);
  return sea.siltK.y * x / (1.0 + x / 12.0) - sea.siltK.z;
}
fn waterA(t: f32) -> vec3f { return sea.waterA + gSilt * SILT_A + sea.plkA * gPlk; }
fn waterBp(t: f32) -> vec3f { return (sea.waterBp + gSilt) * mix(1.4, 0.6, t) + sea.plkBp * gPlk + 35.0 * (1.0 - gPlk) * sea.plkCh; }   /* 35 = 0.7 / backward share 0.02 */
/* backscattering */
fn waterBb(t: f32) -> vec3f { return 0.5 * sea.waterBw + WATER_BBP * (sea.waterBp + gSilt) * mix(1.4, 0.6, t) + sea.plkBb * gPlk + 0.7 * (1.0 - gPlk) * sea.plkCh; }
/* image attenuation along the path, 1/m: absorption and scattering; what particles scatter forward (by an angle
   ~g) is not lost: it leaves the image of a small detail and comes to the eye from around it. So it does not take from the brightness, only
   from the contrast of a pattern (imageKeep), and their contribution here is b_p·(1 − g) */
fn waterCt(t: f32) -> vec3f { return waterA(t) + sea.waterBw + waterBp(t) * (1.0 - WATER_GP); }
/* Share of the contrast of a detail D metres large against what is around it that s metres of water leave; b — scattering of the particles, 1/m, that of green for all the colours, or details would take a tint.
   For the waves seen from below and for the pattern of the floor seen from above; the edges of things are blurred by their pictures (objMeet, scene/watersurface.wgsl; webgl/scene/soften.js).
   What is not scattered stays, and of the light scattered forward what turns by less than half the angular size of the detail: its share by the law of Fournier and Forand
   with the backward share of Petzold's particles, fitted within 0.03. That of Henyey and Greenstein will not do here: it has 0.17 of the light within 3° in place of 0.45, and the waves came out woolly. Every further scattering widens the angle.
   By the same law the limits of sight of the floor and of the things are counted (imageKeepJS, common/scene/sight.js; scene/objsee.frag): change them together */
fn imageKeep(b: f32, s: f32, D: f32) -> f32 {
  let t = max(b * s, 1e-6); let sharp = exp(-t); let th = min(atan2(0.5 * D, s) * sqrt(3.0 / max(t, 1.0)), 3.14159265);
  return sharp + (1.0 - sharp) / (1.0 + pow(0.06 / th, 0.9));
}
/* The size for it, m: of the waves of the surface seen from below */
const KEEP_PATTERN: f32 = 1.0;
/* diffuse attenuation of irradiance with depth, 1/m, after Lee et al. 2005, 2013:
   (1 + 0.005·θ)·a + 4.259·(1 − 0.265·η_w)·(1 − 0.52·e^(−10.8·a))·b_b, θ — the sun zenith angle in degrees,
   η_w — the water fraction of the backscattering */
fn waterKd(t: f32) -> vec3f {
  let a = waterA(t); let bb = waterBb(t); let eta = 0.5 * sea.waterBw / bb;
  let th = degrees(acos(clamp(sea.sun.y, 0.0, 1.0)));
  return (1.0 + 0.005 * th) * a + 4.259 * (1.0 - 0.265 * eta) * (1.0 - 0.52 * exp(-10.8 * a)) * bb;
}
/* diffuse attenuation of multiply scattered light (diffusion approximation): √(3a(a + b')) */
fn waterMuD(t: f32) -> vec3f { let a = waterA(t); return sqrt(3.0 * a * (a + sea.waterBw + waterBp(t) * (1.0 - WATER_GP))); }
/* reflectance of the water body below the surface r_rs = L_u/E_d, 1/sr (QAA, Lee et al. 2002): 0.089·u + 0.125·u², u = b_b/(a + b_b) */
fn waterRrs(t: f32) -> vec3f { let bb = waterBb(t); let u = bb / (waterA(t) + bb); return 0.089 * u + 0.125 * u * u; }

/* The floor (src/floors): albedo of its ground and the mean one of all that lies there, for the light from the floor under water (floorMean, common/scene/env.js) */

fn floorAlbMean() -> vec3f { return sea.floorMean; }
/* Measured albedo of what grows on the floor (Maritorena, Morel, Gentili 1994, fig. 6; HydroLight/OSOAA data), at 600/550/450 nm:
   green algae (Boodlea), brown algae (Turbinaria and Sargassum), red coralline algae. For living coral no measurements were found: it is
   taken like brown algae (their colour comes from symbiotic algae), an estimate. */
const ALB_GREEN: vec3f = vec3f(0.215, 0.269, 0.055);
const ALB_BROWN: vec3f = vec3f(0.094, 0.058, 0.024);
const ALB_RED: vec3f = vec3f(0.179, 0.073, 0.073);

/* Share of the sky the clouds cover in direction d (0 — clear): the clouds appear only with the slider */
fn cloudA(d: vec3f) -> f32 {
  if (d.y <= 0.02 || sea.storm <= 0.0) { return 0.0; }   /* cloud cover 0 — the noise is not computed (a reflection in every water pixel, the sky) */
  let uv = d.xz / (d.y + 0.15) * 0.6;   /* |uv| ≤ 3.53 at d.y > 0.02; the wind shift is in the texture */
  let c = smoothstep(0.5 - 0.35 * sea.storm, 0.85 - 0.2 * sea.storm, textureSampleLevel(cloudT, clampS, (uv + 3.6) / 7.2, 0.0).r * 0.875);
  return c * mix(0.6, 0.9, sea.storm) * smoothstep(0.02, 0.2, d.y) * smoothstep(0.0, 0.15, sea.storm);
}
/* Sky in direction d without the disc of the sun; S — the light source. The disc and the glow around it are addSun: the reflection in water
   takes only skySun, the sun on the water is the glint and must not be counted twice. The moon disc and the stars are only in sky.wgsl */
fn skySun(d: vec3f, S: vec3f) -> vec3f {
  /* Colour — mediump (FP16 where the driver offers it: ≤ 2 steps, numpy); proximity to the sun — through
     om = |d − S|²/2 = 1 − d·S (unit vectors): in FP16 the difference 1 − d·S loses precision. */
  let y = max(d.y, 0.0);
  var col = mix(sea.skyHor, sea.skyZen, pow(y, 0.45));
  let dS = d - S;
  let om = 0.5 * dot(dS, dS);
  let sd = max(1.0 - om, 0.0);
  let s2 = sd * sd; let s4 = s2 * s2; let s8 = s4 * s4; let s16 = s8 * s8; let s32 = s16 * s16; let s64 = s32 * s32;   /* powers by multiplication */
  col += sea.haloC * (s64 * s32 * s4 * 0.4 + s4 * s2 * 0.15);
  if (sea.twiC.r > 0.0){
    let az = 0.5 + 0.5 * dot(d.xz, sea.twiD) / max(length(d.xz), 1e-3);
    col += sea.twiC * exp(-6.0 * y) * az * az * az;
  }
  col *= mix(vec3f(1.0), sea.warmC, exp(-12.0 * om));   /* golden sky around a low sun, ~20° */
  return mix(col, sea.cloudC, cloudA(d));
}
/* Offset from the centre S of a disc flattened by refraction, q — height to width: the offset is stretched back to a circle */
fn discOff(d: vec3f, S: vec3f, q: f32) -> vec3f {
  let e = d - S; let U = normalize(vec3f(-S.x * S.y, 1.0001 - S.y * S.y, -S.z * S.y));
  return e + U * dot(e, U) * (1.0 / q - 1.0);
}
/* Glow around a disc of radius r: 1 at the centre, falls about as the square of the angle, like the glare in the eye */
fn glareAt(t2: f32, r: f32) -> f32 { return pow(1.0 + t2 / (2.2 * r * r), -1.3); }
/* Sky c with the disc of the sun and the light around it. px — angle of a pixel; A — cover of the clouds here (cloudA).
   The light of the disc is added to that of the sky: the air in front of the sun shines too, and a disc drawn in place of the sky came out darker than
   the sky beside it. Clouds hide the disc, then its glow, and scatter the light forward into a wide bright patch in place of the sun.
   px 0 — the glow without the disc */
fn addSun(c0: vec3f, d: vec3f, S: vec3f, px: f32, A: f32) -> vec3f {
  var c = c0;
  if (sea.discQ.z + sea.haloC.r <= 0.0) { return c; }
  let e = discOff(d, S, sea.discQ.y);
  let t2 = dot(e, e); let r = sqrt(t2) / sea.discQ.x; let tau = 8.0 * A;
  let in1 = select(0.0, 1.0 - smoothstep(-0.8, 0.8, (r - 1.0) * sea.discQ.x / px), px > 0.0);
  let limb = 0.55 + 0.45 * sqrt(max(1.0 - r * r, 0.0));   /* the edge of the sun is darker */
  c += sea.glareC * glareAt(t2, sea.discQ.x) * exp(-0.4 * tau)
     + sea.haloC * (exp(-20.0 * t2) * A * (1.0 - A) * 1.2);
  return c + sea.discC * (limb * in1 * sea.discQ.z * exp(-tau));
}

/* π · mean sky radiance (zenith and horizon against the sun equally) · 0.94 · (1 − sea.surfLoss) — computed by JS
   (common/scene/env.js, edSkyJS) from skySun: it does not depend on the pixel. */
fn waterEdSky(S: vec3f) -> vec3f { return sea.edSky; }
/* Radiance of the water body under water along view direction v at irradiance E: down — r_rs·E (light scattered
   back by the body), toward the horizon it grows by the factor h, up — to E/π by v.y^2.5 (this part is fitted by eye).
   h is fitted to a Monte Carlo of the scattering in numpy (types I–III, sun at 30°, within ~25 %): for water itself it
   grows 1.45 times, for particles up to 4 times, less where the reflectance is already high (r_rs). Before, E/π was mixed in
   below the horizon too: on steep slopes, seen along nearly horizontal rays, clear water got a grey veil, red 80 times
   too bright.
   One function for the view from under water, for the light on the path through a crest and to the floor, and
   for the body seen from above. */
fn waterRad(v: vec3f, E: vec3f, t: f32) -> vec3f {
  let r = waterRrs(t); let eta = 0.5 * sea.waterBw / waterBb(t);
  let h = 1.0 + (1.0 + min(v.y, 0.0)) * (0.45 * eta + 3.0 * (1.0 - eta) / (1.0 + 60.0 * r));
  let w = pow(clamp(v.y, 0.0, 1.0), 2.5);
  return E * mix(r * h, vec3f(0.31831), w);
}
/* Light scattered back by a bubble cloud in the upper water, as a share of E, 1/sr: bb — backscattering of the bubbles at
   the surface, 1/m (it falls e times over z metres), vy — vertical part of the view ray in water. A fit to the same Monte Carlo
   (bubble phase function with a mean cosine of 0.8, back fraction 0.03; bb 0.02–0.2 at z = 1.5, spread ~12 %). The water between the
   bubbles absorbs red: the cloud is turquoise. */
const BUBBLES_MOST: f32 = 0.296;   /* that of a dense cloud */
fn waterBubbles(bb: f32, z: f32, vy: f32, t: f32) -> vec3f {
  var x = 4.65 * bb / (1.0 / z + 5.43 * waterA(t)) * (1.0 + 2.33 * (1.0 + min(vy, 0.0)));
  x = pow(x, vec3f(1.325));
  return BUBBLES_MOST * x / (1.0 + x);
}
/* The body seen from above along the refracted ray T (the view direction in water): the radiance in water is
   divided by n² = 1.7689 on the way out into air and by 1 − 1.7·r_rs — light reflected by the surface back into
   the body (R_rs = 0.52·r_rs/(1 − 1.7·r_rs), QAA; the surface transmission (1 − F) is in water.wgsl). */
fn waterLinf(T: vec3f, t: f32) -> vec3f {
  return waterRad(T, sea.edUp, t) / (1.7689 * (1.0 - 1.7 * waterRrs(t)));
}

/* Air haze — clear marine air: sea.haze — attenuation by Koschmieder, 3.91 / visibility, 1/m (3.91 ≈ ln 50, a 2 % contrast
   threshold). The visibility is that of the scene (air.visibility, common/ocean/settings.js); in the seas of the page it is 23 km
   (the MODTRAN Rural-VIS-23km model), 1.7·10⁻⁴ 1/m. The former 0.0012 1/m meant a visibility of 3.3 km: a light veil lay on
   the dark water already at the boat, and the water nearby looked matte. */
fn applyHaze(col: vec3f, hazeCol: vec3f, dist: f32) -> vec3f { return mix(col, hazeCol, 1.0 - exp(-dist * sea.haze)); }

/* Sea spray haze (sea.mistC) near the surface in strong wind: density rho0*exp(-y/H), the integral along the ray */
fn mistDepth(ye0: f32, yp0: f32, d: f32) -> f32 {
  var ye = ye0; var yp = yp0;
  const H = 4.0;
  ye = max(ye, 0.0);
  yp = max(yp, 0.0);
  let rho0 = 0.005 * sea.mist;   /* surface extinction, 1/m: slider 0.2 — visibility ~4 km, 1 — ~800 m (3.912 / rho0) */
  let dy = ye - yp;
  let avg = select(H * (exp(-yp / H) - exp(-ye / H)) / dy, exp(-yp / H), (abs(dy) < 0.01));
  return rho0 * d * avg;
}
fn applyMist(col: vec3f, ye: f32, yp: f32, d: f32, S: vec3f) -> vec3f {
  return mix(col, sea.mistC, 1.0 - exp(-mistDepth(ye, yp, d)));
}

/* Water surface slope (dh/dx, dh/dz) at point x, smoothed to the scale foot through mip levels */
fn surfSlope(x: vec2f, lod: vec3f) -> vec2f {
  return textureSampleLevel(wavesT, wrapS, x / sea.l1, 0, lod.x).xy + textureSampleLevel(wavesT, wrapS, tile2(x), 1, lod.y).xy + textureSampleLevel(wavesT, wrapS, tile3(x), 2, lod.z).xy;
}

/* Light and shade on the floor from real waves. The sun ray Tr (already refracted, going down) enters the water
   at point x and reaches the floor at y = x + D*(r0 + K*grad h): the wave slope deflects the ray.
   Brightness = 1/|det dy/dx|: under a crest the rays converge (a bright vein), under a trough they diverge (a shadow).
   blur — blurring by the water body, m: it increases the step of slope averaging, and the caustic pattern fades. */
fn waveCaustic(p: vec3f, Tr: vec3f, blur: f32) -> f32 {
  const K = 0.25;                                  /* 1 - 1/1.33 */
  let D = max(-p.y, 0.0);
  let r0 = Tr.xz / max(-Tr.y, 0.3);
  let foot = max(0.05 * D, 0.4) + blur;                /* waves shorter than this are blurred at such a depth */
  let lod = max(log2(foot * 256.0 / vec3f(sea.l1, TILE2_M, TILE3_M)), vec3f(0.0));
  var x = p.xz - D * r0;
  x = p.xz - D * (r0 + K * surfSlope(x, lod));    /* refinement of the ray entry point */
  let sxp = surfSlope(x + vec2f(foot, 0.0), lod); let sxm = surfSlope(x - vec2f(foot, 0.0), lod);
  let szp = surfSlope(x + vec2f(0.0, foot), lod); let szm = surfSlope(x - vec2f(0.0, foot), lod);
  let hxx = (sxp.x - sxm.x) / (2.0 * foot);
  let hzz = (szp.y - szm.y) / (2.0 * foot);
  let hxz = 0.5 * ((sxp.y - sxm.y) + (szp.x - szm.x)) / (2.0 * foot);
  let kd = K * D;
  let det = (1.0 + kd * hxx) * (1.0 + kd * hzz) - kd * kd * hxz * hxz;
  return clamp(1.05 / (abs(det) + 0.2), 0.0, 5.0);
}

/* Fine sand relief: ridges ~0.9 m with sharp crests and ripples ~0.24 m. x — height, yz — its slope over p. fp — metres per pixel,
   detail fades when it becomes finer than a pixel. The slope goes through the formulas together with the height: by three heights 4 cm apart, each from six hashed noises, it took half the time of the floor */
fn sandN(p: vec2f) -> vec3f { return vec3f(0.5, 0.0, 0.0) + 0.55 * fnoiseDL(p, 0.0); }
fn floorDetail(p: vec2f, fp: f32) -> vec3f {
  let w1 = 1.0 - smoothstep(0.25, 0.7, fp); let w2 = 1.0 - smoothstep(0.06, 0.18, fp);
  if (w1 <= 0.0) { return vec3f(0.0); }
  /* bent place w with its derivatives over p.x, p.y; ang — direction of the ridges, ga — its slope */
  let bx = sandN(p * 0.18); let by = sandN(p * 0.18 + 7.7); let n = sandN(p * 0.07 + 3.0);
  let w = p + 2.0 * vec2f(bx.x, by.x); let wx = vec2f(1.0 + 0.36 * bx.y, 0.36 * by.y); let wy = vec2f(0.36 * bx.z, 1.0 + 0.36 * by.z);
  /* The ridges have one direction, the slow noise n in their phase bends them by up to ~25°. A direction that itself changes from place to place would multiply with the distance from the zero of the world: a kilometre away the
     ripples were five times shorter, six kilometres away finer than a pixel */
  const dir = vec2f(1.0, 0.0); const e = vec2f(0.4536, 0.8912);
  let g = vec2f(dot(wx, dir), dot(wy, dir));
  /* ridges: (1 − |sin|)² × 0.45…1 */
  let a = sandN(w * 0.5); let b = sandN(w * 0.35 + 4.0);
  let ph = dot(w, dir) * 3.5 + 25.0 * n.x + 2.2 * a.x; let s = sin(ph); let r = 1.0 - abs(s); let q = 0.45 + 0.55 * b.x; let r1 = r * r * q;
  let gp = 3.5 * g + 1.75 * n.yz + 1.1 * vec2f(dot(a.yz, wx), dot(a.yz, wy));
  /* the crest is rounded over ~4 cm: it is seen as a thin line */
  let g1 = -2.0 * r * q * clamp(14.0 * s, -1.0, 1.0) * cos(ph) * gp + r * r * 0.1925 * vec2f(dot(b.yz, wx), dot(b.yz, wy));
  var o = 0.07 * w1 * vec3f(r1, g1);
  if (w2 > 0.0){   /* fine ripples — visible only up close */
    let c = sandN(p * 1.5);
    let u = dot(w, e) * 26.0 + 185.0 * n.x + 4.0 * c.x + 5.0 * r1;
    let gu = 26.0 * vec2f(dot(wx, e), dot(wy, e)) + 12.95 * n.yz + 6.0 * c.yz + 5.0 * g1;
    o += 0.008 * w2 * vec3f(0.5 + 0.5 * sin(u), 0.5 * cos(u) * gu);
  }
  return o;
}

/* Distant floor: its mean colour under the same light, without detail and caustics. Cheap and without a tone jump:
   with distance only details disappear, not the floor itself. */
var<private> gPlain: bool = false;   /* the floor for the picture that the water looks into (webgl/scene/ground.js): its colour in the light above it, without what the water takes and without the veins of light: the water adds them */
fn floorColorFar(p: vec3f, S: vec3f) -> vec3f {
  let depth = select(max(-p.y, 0.0), 0.0, gPlain);
  /* floor irradiance: sun and sky that entered the water, attenuated by Kd (Lee's Kd already accounts for the sun
     angle); radiance — albedo · E / π */
  let E = (sea.sunE * max(S.y, 0.0) * 0.97 * (1.0 - sea.surfLoss) * sea.scatK + waterEdSky(S))
         * exp(-sea.kdT * depth);
  return floorAlbMean() * E * 0.31831;
}

/* Floor blur factor by the water body, m of blur per metre of underwater ray path.
   On a 35 m path this is ~0.28 m: sand grain and fine ripples fade, sand ridges (dunes) stay visible,
   caustics become a little softer. */
const FLOOR_BLUR_K: f32 = 0.008;

/* Normal and albedo of the floor by the last floorColor: whoever calls it adds the light of the lamps by them (lampsMatte, common/lamps.glsl) */
var<private> gFlN: vec3f; var<private> gFlAlb: vec3f;
/* Floor colour: sand with dunes and grain, soft seagrass meadows.
   Lighting: refracted sun with wave caustics + diffuse light.
   fp — metres per pixel on the floor, blur — blur by the water body, m.
   lite — reduced computation for the top view and distance: without fine ripples, grain and leaf stripes,
   which are blurred by the water body there and not visible.
   f — floor point (floorAt: height, slope, albedo parameters from the floor tile, coral head share), q — its xz. */
fn floorColor(f: FloorPt, q0: vec2f, S: vec3f, t: f32, fp: f32, blur: f32, lite: bool) -> vec3f {
  var q = q0;
  let p = vec3f(q.x, f.h, q.y);
  q += sea.org;   /* p — local, for the waves above; q — in the world, for the pattern of the floor */
  let fpEff = max(fp, blur);   /* blur by water scattering adds to the pixel size */

  /* normal: coarse relief + fine sand ripples. Relief slope — from the floor tile at three scales (averaged over the
     tile cell, floorRelief) plus coral head slopes (analytically, coralHeads). */
  let gH = f.g;
  var d0 = 0.0;
  var Nf: vec3f;
  if (lite){
    Nf = normalize(vec3f(-gH.x, 1.0, -gH.y));
  } else {
    var fine = sea.floorLook.y * floorDetail(q, fpEff);
    /* the ripples end where pieces of corals lie: on the open clean sand they are whole */
    if (sea.rubble > 0.0) { gFoot = footNear(p.xz, q); fine *= 1.0 - sea.rubble * max(0.75 * smoothstep(0.36, 0.66, 0.65 * vnoise(q / 9.0 + 31.7) + 0.35 * vnoise(q / 2.3 + 5.1)), gFoot); }
    d0 = fine.x;
    Nf = normalize(vec3f(-gH.x - fine.y, 1.0, -gH.y - fine.z));
  }

  /* sand: large tone patches, light dune crests, grain */
  let wGrain = 1.0 - smoothstep(0.01, 0.04, fpEff);
  let wMid = 1.0 - smoothstep(0.05, 0.2, fpEff);
  /* Albedo of the ground, tone patches ±15 % */
  let fbS = f.b.r;   /* sand tone from the floor tile */
  var alb = sea.floorGround * mix(0.85, 1.15, fbS);
  if (!lite){
    alb *= 0.92 + 0.16 * clamp(d0 / 0.07, 0.0, 1.0);
    if (wMid > 0.0) { alb *= 1.0 + (select(0.0, wGrain * 0.16 * (vnoise(q * 60.0) - 0.5), wGrain > 0.0)) + wMid * 0.10 * (vnoise(q * 11.0) - 0.5); }
    if (sea.rubble > 0.0) {   /* pieces of corals in the sand (common/sand.wgsl) */
      var near = vec2f(0.0);
      coralSand(p.xz, q, fpEff, &near, &alb);
      Nf = normalize(Nf / Nf.y - vec3f(near.x, 0.0, near.y));
    }
  }

  /* soft seagrass meadows: patches of two scales, leaf stripes only up close */
  let wB = 1.0 - smoothstep(0.1, 0.35, fpEff);
  let grass = f.b.g;   /* seagrass from the floor tile */
  var blades = 0.5;
  var gm: f32;
  if (lite){
    gm = grass * 0.68;
  } else {
    if (sea.floorLook.z > 0.0){   /* leaf stripes — only where there are meadows */
      blades = vnoise(vec2f(q.x * 6.0 + 1.6 * sin(t * 0.6 + q.y * 0.3), q.y * 1.1));
      gm = grass * mix(0.68, smoothstep(0.25, 0.65, blades + 0.35 * grass), wB);
    } else { gm = 0.0; }
  }
  gm *= sea.floorLook.z;
  alb = mix(alb, ALB_GREEN * mix(0.6, 1.0, blades), gm * 0.95);
  /* Corals: on heads — colony colour in patches of ~3 m, rough
     surface darker in pits (fbm ~0.3 m, fades with pixel size) */
  if (floorCoral()){
    let m = f.m;
    if (m > 0.0){
      let k = f.b.b * 3.0;   /* colonies in patches (~3 m, from the floor tile): brown, red calcareous, green */
      var cc = select((select(mix(ALB_GREEN, ALB_BROWN, k - 2.0), mix(ALB_RED, ALB_GREEN, k - 1.0), k < 2.0)), mix(ALB_BROWN, ALB_RED, k), k < 1.0);
      let wR = 1.0 - smoothstep(0.08, 0.3, fpEff);
      cc *= 0.75 + 0.5 * mix(0.5, f.b.a, wR);   /* colony roughness (~0.3 m, fine tile scale) */
      alb = mix(alb, cc, m);
    }
  }

  gFlN = Nf; gFlAlb = alb;
  /* light: under water the sun shines along the refracted ray */
  let depth = select(max(-p.y, 0.0), 0.0, gPlain);
  /* Floor irradiance: sun along the refracted ray Tr — horizontal irradiance E_sun·S.y·0.97 (Fresnel at
     entry), on a tilted facet ·(Nf·(−Tr))/(−Tr.y), with caustics; sky — irradiance of the entering sky, on
     a tilted facet (0.5 + 0.5·Nf.y). Attenuation with depth by Kd (Lee: the sun angle is already in it).
     Radiance — albedo · E / π, in the same units as the water body (waterRad). */
  var Esun = vec3f(0.0);
  if (S.y > 0.0){
    let Tr = refract(-S, vec3f(0.0, 1.0, 0.0), 0.75);
    var c: f32; if (gPlain) { c = 1.0; } else { c = mix(waveCaustic(p, Tr, blur), 1.0, 0.6 * sea.storm); }    /* under clouds the light is diffuse, the pattern weaker */
    Esun = sea.sunE * S.y * 0.97 * (1.0 - sea.surfLoss) * sea.scatK   /* «Light in water» */
         * max(dot(Nf, -Tr), 0.0) / max(-Tr.y, 0.05) * c;
  }
  let E = (Esun + waterEdSky(S) * (0.5 + 0.5 * Nf.y)) * exp(-sea.kdT * depth);
  return alb * E * 0.31831;
}
/* A point p seen from cam through the air: spray haze and clear-air haze, for the floor of the wire mode and the objects of a host */
fn airFog(col0: vec3f, cam: vec3f, p: vec3f, dir: vec3f, dist: f32) -> vec3f {
  var col = col0;
  if (sea.mist > 0.0) { col = applyMist(col, cam.y, p.y, dist, sea.sun); }   /* no haze — not computed */
  /* haze colour — as of water (water.wgsl): horizon in the view direction, at the nadir — without azimuth and without sun */
  let lhD = length(dir.xz);
  let sAz = normalize(sea.sun.xz + 1e-4);
  var hazeC = skySun(vec3f(-sAz.y, 0.0, sAz.x), sea.sun);
  if (lhD > 1e-5) { hazeC = mix(hazeC, skySun(vec3f(dir.x / lhD, 0.0, dir.z / lhD), sea.sun), smoothstep(0.05, 0.25, lhD)); }
  return applyHaze(col, hazeC, dist);
}
/* An object of the host, lit as in air (col), at point p, z metres under the water: the light fades on the way down, and the waves gather it into veins, as on
   the floor. The facet is not known here, so the veins are softer than on the floor (0.6, by eye) */
/* keep — share of the contrast of the veins of light that the water leaves on the way to the eye (imageKeep), where no later pass takes it; the mean light stays */
fn underLit(col: vec3f, p: vec3f, z: f32, blur: f32, keep: f32) -> vec3f {
  var c: f32; if (sea.sun.y > 0.0) { c = mix(1.0, waveCaustic(p, refract(-sea.sun, vec3f(0.0, 1.0, 0.0), 0.75), blur), 0.6 * (1.0 - 0.6 * sea.storm) * keep); } else { c = 1.0; }
  return col * c * exp(-sea.kdT * z);
}
