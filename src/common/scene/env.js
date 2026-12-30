/* Frame environment (scene layer): sun, clouds, sea spray haze, water of the selected sea, floor.
   Computed from the frame parameters P and the simulation (ocean); passed to shaders as a set of uniforms (sceneUniforms). */

/* Water of the selected sea: clear water (absorption Pope, Fry 1997, scattering b_w), its plankton and Jerlov type impurities
   multiplied by k — so that the disc visibility (Lee 2015) with the plankton of the scene equals the "Clarity" slider (seas.js,
   clarityK). More or less plankton than the scene has changes the water, not k. Turbidity set by the slider
   comes from the impurities, not from the water itself, and the colour of the body changes with their composition:
   for types II–III these are scattering particles — more turbid means lighter and greener; for types I–IA — mostly
   absorbing dissolved organic matter — more turbid means darker. Previously the slider scaled the water itself too,
   the scattering-to-absorption ratio did not change, and in the open sea clarity almost did not change the picture. */
const clarCache = { of: '', k: 1 };   /* impurity multiplier for the "Clarity" slider: computed when it, the type or the plankton of the scene changes */

/* Copy of the formulas of common/lighting.glsl and common/noise.glsl in double — for the per-frame constants that
   otherwise every pixel would compute: the sky at the zenith, waterEdSky, waterKd(WATER_T). Change together with the GLSL. */
const smoothJS = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mixJS = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function hash21JSi(x, y){   /* hash21 from an integer cell: multiplications modulo 2^32, as uint in GLSL */
  const qx = Math.imul(x | 0, 1597334673) >>> 0, qy = Math.imul(y | 0, 3812015801 | 0) >>> 0;
  const n = Math.imul((qx ^ qy) >>> 0, 1597334673) >>> 0;
  return (n >>> 8) / 16777216;
}
function vnoiseJS(px, py){
  const ix = Math.floor(px), iy = Math.floor(py);
  let fx = px - ix, fy = py - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash21JSi(ix, iy), b = hash21JSi(ix + 1, iy), c = hash21JSi(ix, iy + 1), d = hash21JSi(ix + 1, iy + 1);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}
function fbmJS(px, py){
  let s = 0, a = 0.5;
  for (let i = 0; i < 3; i++){ s += a * vnoiseJS(px, py); px = px * 2.03 + 11.7; py = py * 2.03 + 11.7; a *= 0.5; }
  return s;
}
/* Zenith of the sky (skySun of the shader at d = (0, 1, 0), without the disc): sky, halo and clouds */
function zenithJS(k, storm, time){
  const sd = Math.max(k.light[1], 0), h = Math.pow(sd, 100) * 0.4 + Math.pow(sd, 6) * 0.15;
  let col = k.zen.map((v, i) => v + k.halo[i] * h);
  if (storm > 0){
    const tt = time * (0.01 + 0.02 * storm);
    const c = smoothJS(0.5 - 0.35 * storm, 0.85 - 0.2 * storm, fbmJS(tt, tt));
    col = mixJS(col, k.cloudC, c * (0.6 + 0.3 * storm) * smoothJS(0, 0.15, storm));
  }
  return col;
}
/* waterEdSky: π/2 · (sky at the zenith + sky at the horizon) · 0.94 · (1 − uSurfLoss) */
function edSkyJS(k, storm, time, surfLoss){
  return zenithJS(k, storm, time).map((v, i) => 3.14159 * 0.5 * (v + k.hor[i]) * 0.94 * (1 - surfLoss));
}
/* waterKd(WATER_T): diffuse attenuation by Lee for mean water (b_p · mix(1.4; 0.6; 0.5) = b_p) */
function kdJS(a, bbp, bw, Sy){
  const th = Math.acos(Math.min(Math.max(Sy, 0), 1)) * 180 / Math.PI;
  return a.map((ai, i) => {
    const bb = 0.5 * bw[i] + bbp[i], eta = 0.5 * bw[i] / bb;
    return (1 + 0.005 * th) * ai + 4.259 * (1 - 0.265 * eta) * (1 - 0.52 * Math.exp(-10.8 * ai)) * bb;
  });
}

/* Irradiance of a horizontal plane that entered the water: the light (sunE — skyState, celestial.js, scat — «Light in
   water») and the sky edSky, minus what surface foam reflects. For the light of the body the plane is horizontal: r_rs is defined
   against its irradiance, not against a facet */
function waterEdUpJS(sunE, Sy, scat, surfLoss, edSky){
  return sunE.map((v, i) => v * Math.min(Math.max(Sy, 0), 1) * scat * (1 - surfLoss) + edSky[i]);
}
/* waterLinf(straight down, WATER_T): r_rs of average water × irradiance, on the way out into air */
function lseaJS(a, bbp, bw, edUp){
  return a.map((ai, i) => {
    const bb = 0.5 * bw[i] + bbp[i], u = bb / (ai + bb), r = 0.089 * u + 0.125 * u * u;
    return edUp[i] * r / (1.7689 * (1 - 1.7 * r));
  });
}

/* Mean albedo of a floor by its look (src/floors): the ground, with 0.3 of it under full meadows, 0.35 under coral heads. Counted only here, the shaders get it (uFloorMean, uFloorC).
   ALB_GREEN, ALB_BROWN — copies of those of common/lighting.glsl */
const ALB_GREEN = [0.215, 0.269, 0.055], ALB_BROWN = [0.094, 0.058, 0.024];
function floorMean({ ground, meadows, heads }){ return mixJS(mixJS(ground, ALB_GREEN, 0.3 * meadows), ALB_BROWN, heads ? 0.35 : 0); }
const BIO_C = [0.005, 0.075, 0.2125];   /* colour of a flash of the plankton, ~475 nm */
const PLK_VAR = 0.0316;   /* measured on the tile */
/* The eyes get used to the light. Under water by day they see 2.5 times brighter than in the air: so it is on photographs from under the surface, against the frame of this page with the exposure of the air. They need time for it: whoever
   dives finds the water dark at first, whoever comes up is dazzled. To more light they get used faster than to the dark; the times are by eye. All the light of the sky, the sun and the moon is multiplied by eyes.k, and with it goes all that is
   counted from it: water, floor, things and what is noticed of them. The lamps and the glow of the plankton keep their brightness, but not their colour (below): they are for the night, and at night eyes.k is 1, for its light is brought up already (keyLog, celestial.js) */
const EYES_WATER = 2.5, EYES_LIGHT = 0.7, EYES_DARK = 2;   /* s: in this time the difference, in the logarithm, falls e times */
/* They get used to the colour of the light too: for a diver near things are not as blue as for a camera. How far, and how fast, by measurements:
     the degree D of the adaptation, 0…1, by the colour and the brightness of the field and by its angular size — the model D_M2 of Ma, Hanselaer, Teunissen and Smet 2020 (The effect of adapting field size on chromatic adaptation, Optics Express 28,
       eq. 14b, 16, 18; blue light in a wide field: 0.76 ± 0.03 in their table 2). How its coordinates are meant is not written there: taken as ln(L/(L + M)) and ln(S/(L + M)) of the cones of Hunt, Pointer and Estevez,
       it gives their numbers for D65, the lamp A and black bodies of 2000 K and more with an error of 0.073, as they do (0.070). The field of a diver is wide and bright by day: 75° and more, over 1000 cd/m²;
     the adaptation itself — by von Kries, each kind of cones by itself: D·white/light + 1 − D;
     the time — Rinner and Gegenfurtner 2000 (Vision Research 40): about 60 % of it at once, as much again in 0.5 s as between 1 s and 2 min, there with a half-life of 20 s.
   So 0.8 of it follow the light within a frame or two, the rest slowly; but over the water all of it is gone in about a second (EYES_AIR), on purpose: by the measurements the air would look pink for half a minute after a dive. The light is that from a white thing EYES_NEAR m before the eye, the field it looks at. All the light by day is multiplied by eyes.hue, in the water and over it, as by eyes.k: what
   is far away stays blue, for the water on the way has taken the rest. Not at night: the rods, by which one sees then, know no colours */
const EYES_FIELD = 0.867 * (1 - Math.exp(-0.060 * 75)), EYES_NEAR = 2, EYES_FAST = 0.8, EYES_SLOW = 20 / Math.LN2, EYES_AIR = 0.3;   /* EYES_SLOW, EYES_AIR — s */
const CONES = [[0.30568, 0.62274, 0.04530], [0.15771, 0.76972, 0.08807], [0.01930, 0.11920, 0.95050]], CONES_BACK = [[5.62001, -4.57096, 0.15569], [-1.15504, 2.25752, -0.15413], [0.03074, -0.19030, 1.06825]];   /* from the channels of the page (sRGB, linear) to the cones, rows L, M, S, and back */
const eyes = { k: 0, hue: [1, 1, 1], quick: [1, 1, 1], slow: [1, 1, 1] };   /* k: 0 — there has been no frame; quick, slow — the two parts of hue */
/* By how much the channels are brighter for an eye that has got used to the light e: its luminance stays */
function eyesHue(e){
  const luma = 0.2126 * e[0] + 0.7152 * e[1] + 0.0722 * e[2], w = e.map(v => Math.max(v / luma, 1e-4)), [l, m, s] = CONES.map(q => dot(q, w));
  const a = (Math.log(l / (l + m)) + 0.73) / 0.11, b = (Math.log(s / (l + m)) + 0.10) / 1.33, D = EYES_FIELD * Math.exp(-0.5 * a * a - 0.5 * b * b - 0.58 * a * b);
  const [L, M, S] = [l, m, s].map((v, i) => D * CONES[i][0] + D * CONES[i][1] + D * CONES[i][2] + (1 - D) * v);   /* the cones of the light after that: of the white of the page, as far as D goes */
  const c = CONES_BACK.map(q => Math.max(dot(q, [L, M, S]), 1e-4)), k = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return c.map((v, i) => v / k / w[i]);
}
/* deep — depth of the eye under the water over it, m; kd — losses of the light on the way down, 1/m, by channels; sunY — height of the sun, the sine; dt — s, of the camera: on pause it goes on */
function eyesStep(deep, sunY, kd, dt){
  const day = smooth(-0.1, 0.1, sunY), wet = smooth(-0.15, 0.15, deep) * day, to = eyesHue(kd.map(v => Math.exp(-v * (Math.max(deep, 0) + EYES_NEAR) * wet))), rate = s => eyes.k > 0 ? 1 - Math.exp(-dt / s) : 1;
  eyes.quick = eyes.quick.map((v, i) => v * Math.pow(to[i] / v, rate(0.07 / Math.LN2))); eyes.slow = eyes.slow.map((v, i) => v * Math.pow(to[i] / v, rate(deep > 0 ? EYES_SLOW : EYES_AIR)));
  eyes.hue = eyes.quick.map((v, i) => Math.pow(v, EYES_FAST) * Math.pow(eyes.slow[i], 1 - EYES_FAST));
  const want = Math.pow(EYES_WATER, smooth(-0.15, 0.15, deep) * day);
  eyes.k = eyes.k > 0 ? eyes.k * Math.pow(want / eyes.k, 1 - Math.exp(-dt / (want < eyes.k ? EYES_LIGHT : EYES_DARK))) : want;
}
const SKY_LIGHT = ['hor', 'zen', 'sunE', 'sunB', 'disc', 'glare', 'halo', 'cloudC', 'mistC', 'twiC', 'moonC', 'moonG'];   /* what of skyState is brightness */
/* Frame environment. deep, dt — for the eyes (above). Called before the simulation step: the floor drop takes Hs of the previous frame. */
function sceneEnv(P, time, deep, dt){
  const clarOf = [P.type, P.clar, ...P.held].join();
  if (clarOf !== clarCache.of){ clarCache.of = clarOf; clarCache.k = clarityK(P.type, P.clar, planktonIOP(...P.held)); }
  const wIOP = waterIOP(P.type, clarCache.k);
  wIOP.bp = wIOP.bp.map(v => v * P.snow);   /* the slider «Particles»: the scattering of all that drifts in the water, the plankton too (below): in clear seas there is hardly anything else. The silt has a slider of its own */
  /* silt from the floor goes on top of the clarity of the sea: the slider stays the clarity of calm water. Over a map of heights it is that of the ground about the camera (floorHere, webgl/scene/floortex.js): all the
     constants of the frame hold it, and so does the view under water; the water seen from above takes that of its place (siltPlace, common/lighting.glsl) */
  const floorDrop = P.bottom ? P.depth - P.floor.depth : 0, waves = siltWaves(P.floor.look.silt, P);
  const silt = siltAt(waves, floorHere({ floor: P.floor, floorDepth: P.floor.depth, floorDrop }));
  wIOP.a = wIOP.a.map((v, i) => v + silt * SILT_A[i]);
  wIOP.bp = wIOP.bp.map(v => v + silt);
  /* plankton: its mean density; bbp — backscattering of all particles, for the per-frame constants */
  const plk = planktonIOP(P.plk, P.cocco);
  for (const n of ['bp', 'bb', 'ch']) plk[n] = plk[n].map(v => v * P.snow);
  const aAll = wIOP.a.map((v, i) => v + plk.a[i]), bbp = wIOP.bp.map((v, i) => 0.0183 * v + plk.bb[i]);
  const at = placeMoon(celestial(P.place.lat, P.place.doy, P.day, P.hour), P.moon), k = skyState(at, P.cloud, P.sky), sun = k.light;
  /* zenith angle of the light for Kd: where the light is weak it is the diffuse light of the sky (~50°) */
  const kdS = 0.65 + (Math.max(sun[1], 0) - 0.65) * Math.min(1, k.lightW * 4);
  const kdT = kdJS(aAll, bbp, WATER_BW, kdS);
  eyesStep(deep, at.sun[1], kdT, dt);
  for (const n of SKY_LIGHT) k[n] = k[n].map((v, i) => v * eyes.k * eyes.hue[i]);
  const surfLoss = 0.5 * Math.min(3.84e-6 * Math.pow(P.U, 3.41), 1);
  const edSky = edSkyJS(k, P.cloud, time, surfLoss);
  const edUp = waterEdUpJS(k.sunE, sun[1], P.scat, surfLoss, edSky);
  /* the beam of the light refracted by flat water, down */
  const sy = Math.max(sun[1], 0), sunTr = [-sun[0] / 1.33, -Math.sqrt(1 - (1 - sy * sy) / 1.7689), -sun[2] / 1.33];
  /* The direct beam under water, on which the shafts of light and the glow around the sun depend. At the surface a low sun or moon is mostly reflected (Fresnel);
     clouds leave of the direct light sunB / sunE; a tenth stays under full cover, so that the shafts never vanish while there is light */
  const ci = Math.max(sun[1], 1e-3), ct = -sunTr[1], rs = (ci - 1.33 * ct) / (ci + 1.33 * ct), rp = (1.33 * ci - ct) / (1.33 * ci + ct);
  const beam = (1 - 0.5 * (rs * rs + rp * rp)) * Math.max(k.sunB[1] / Math.max(k.sunE[1], 1e-6), 0.1);
  const flash = BIO_C.map((v, i) => v * eyes.hue[i]), bio = P.bio * k.bioK, sig = 5.5 * P.plkVar, row = 0.4 * smooth(3, 8, P.U);   /* wind rows: weaker than the clouds, or they stretch them into stripes (by eye) */
  return {
    sunTr, beam: Math.min(beam, 1), plkA: plk.a, plkBp: plk.bp, plkBb: plk.bb, plkCh: plk.ch,
    /* patches (common/plankton.glsl): a log-normal density with the mean kept at 1; PLK_VAR — variance of one noise of the tile */
    plkQ: [sig, row, P.plk > 0 || P.cocco > 0 || bio > 0 ? 1 : 0, 0.5 * sig * sig * PLK_VAR * (1.755 + row * row)],
    /* Night glow. bio — brightness of fully shaken water: 100 cells/ml of 6·10⁸ photons, spent in a layer of 0.5 m, are about as bright as foam under the full
       moon (0.04 against 0.06 cd/m²). The night of the page is compressed: starlight to moonlight is 1 : 13 instead of 1 : 285, the power 0.45 — the glow by the same law.
       bioBig — share of the light in large sparks; bioN — how many of them, 1/m³, of 10¹¹ photons each: their number follows the plankton, not their brightness */
    bio: bio > 0 ? k.bioK * Math.pow(P.bio / 100, 0.45) : 0, bioK: k.bioK, bioBig: P.sparks, bioN: 6000 * P.bio * P.sparks,
    /* share of the skin of the water that sparks: wind stress, Pa, ρ·Cd·U² with Cd = (0.8 + 0.065·U)·10⁻³ (Wu 1982), against the thresholds of the cells, 0.02–0.3 Pa,
       and the number of sparks; the largest share is by eye */
    bioS: 0.5 * smooth(0.02, 0.4, 1.2e-3 * (0.8 + 0.065 * P.U) * P.U * P.U) * Math.min(6000 * P.bio * P.sparks / 2400, 1),
    /* flashes of ~475 nm: at the source, and what the water of this sea lets through from 0.3 and 1.5 m: blue stays blue in clear water and turns green in the Black Sea */
    bioP: flash, bioC: flash.map((v, i) => v * Math.exp(-0.3 * kdT[i])), bioD: flash.map((v, i) => v * Math.exp(-1.5 * kdT[i])),
    sun, sky: k, edSky, edUp,
    lsea: lseaJS(aAll, bbp, WATER_BW, edUp),
    kdT,
    storm: P.cloud,   /* cloud cover — separate from wind */
    mist: P.mist * smooth(12, 30, P.U),   /* sea spray haze — only at strong wind */
    haze: P.haze,     /* extinction of clear air, 1/m */
    bottom: P.bottom ? 1 : 0,
    floor: P.floor, floorMean: floorMean(P.floor.look), floorDepth: P.floor.depth,
    /* the floor is lowered to the depth the waves are computed for (floorDepthAt, common/ocean/spectrum.js) */
    floorDrop,
    waterA: wIOP.a, waterBp: wIOP.bp, waterBw: WATER_BW,   /* with the silt at the camera, without the plankton */
    silt, siltWaves: waves,   /* that silt, 1/m; what gives it at another place (seas.js) */
    /* surface foam reflects part of the light, less of it enters the body: foam fraction by Monahan,
       W = 3.84·10⁻⁶·U^3.41, foam albedo ~0.5 */
    surfLoss,
    hue: Math.log(eyes.k) / Math.log(EYES_WATER),   /* 1 — under water by day, 0 — in the air and at night: the last pass keeps the hue of the water (scene/aa.frag) */
    scatK: P.scat,   /* "Light in water" slider */
  };
}
