/* Frame environment (scene layer): sun, clouds, sea spray haze, water of the selected sea, floor.
   Computed from the frame parameters P and the simulation (ocean); passed to shaders as a set of uniforms (sceneUniforms). */

/* Water of the selected sea: clear water (absorption Pope, Fry 1997, scattering b_w) and Jerlov type impurities
   multiplied by k — so that the disc visibility (Lee 2015) equals the "Clarity" slider (seas.js, clarityK). Turbidity
   comes from the impurities, not from the water itself, and the colour of the body changes with their composition:
   for types II–III these are scattering particles — more turbid means lighter and greener; for types I–IA — mostly
   absorbing dissolved organic matter — more turbid means darker. Previously the slider scaled the water itself too,
   the scattering-to-absorption ratio did not change, and in the open sea clarity almost did not change the picture. */
const clarCache = { s: -1, t: '', k: 1 };   /* impurity multiplier for the "Clarity" slider: computed when it changes */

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

/* Mean albedo of the floor by its type: a copy of floorAlbMean (common/lighting.glsl) */
const FLOOR_ALB = [[0.427, 0.400, 0.254], [0.518, 0.456, 0.339], [0.370, 0.317, 0.229], [0.08, 0.07, 0.05]];
const BIO_C = [0.005, 0.075, 0.2125];   /* colour of a flash of the plankton, ~475 nm */
const PLK_VAR = 0.0316;   /* measured on the tile */
/* Frame environment. Called before the simulation step: the floor drop takes Hs of the previous frame. */
function sceneEnv(P, time){
  const sea = SEAS[P.sea];
  if (P.clar !== clarCache.s || sea.type !== clarCache.t){ clarCache.s = P.clar; clarCache.t = sea.type; clarCache.k = clarityK(sea.type, P.clar); }
  const wIOP = waterIOP(sea.type, clarCache.k);
  /* silt from the floor goes on top of the clarity of the sea: the slider stays the clarity of calm water */
  const silt = P.bottom ? siltB(sea.floor, P) : 0;
  wIOP.a = wIOP.a.map((v, i) => v + silt * SILT_A[i]);
  wIOP.bp = wIOP.bp.map(v => v + silt);
  /* plankton: its mean density; bbp — backscattering of all particles, for the per-frame constants */
  const plk = planktonIOP(P.plk, P.cocco), aAll = wIOP.a.map((v, i) => v + plk.a[i]), bbp = wIOP.bp.map((v, i) => 0.0183 * v + plk.bb[i]);
  const k = skyState(placeMoon(celestial(sea.lat, sea.doy, P.day, P.hour), P.moon), P.cloud), sun = k.light;
  const surfLoss = 0.5 * Math.min(3.84e-6 * Math.pow(P.U, 3.41), 1);
  const edSky = edSkyJS(k, P.cloud, time, surfLoss);
  const edUp = waterEdUpJS(k.sunE, sun[1], P.scat, surfLoss, edSky);
  /* zenith angle of the light for Kd: where the light is weak it is the diffuse light of the sky (~50°) */
  const kdS = 0.65 + (Math.max(sun[1], 0) - 0.65) * Math.min(1, k.lightW * 4);
  /* the beam of the light refracted by flat water, down */
  const sy = Math.max(sun[1], 0), sunTr = [-sun[0] / 1.33, -Math.sqrt(1 - (1 - sy * sy) / 1.7689), -sun[2] / 1.33];
  /* The direct beam under water, on which the shafts of light and the glow around the sun depend. At the surface a low sun or moon is mostly reflected (Fresnel);
     clouds leave of the direct light sunB / sunE; a tenth stays under full cover, so that the shafts never vanish while there is light */
  const ci = Math.max(sun[1], 1e-3), ct = -sunTr[1], rs = (ci - 1.33 * ct) / (ci + 1.33 * ct), rp = (1.33 * ci - ct) / (1.33 * ci + ct);
  const beam = (1 - 0.5 * (rs * rs + rp * rp)) * Math.max(k.sunB[1] / Math.max(k.sunE[1], 1e-6), 0.1);
  const kdT = kdJS(aAll, bbp, WATER_BW, kdS), bio = P.bio * k.bioK, sig = 5.5 * P.plkVar, row = 0.4 * smooth(3, 8, P.U);   /* wind rows: weaker than the clouds, or they stretch them into stripes (by eye) */
  return {
    sunTr, beam: Math.min(beam, 1), plkA: plk.a, plkBp: plk.bp, plkBb: plk.bb, plkCh: plk.ch,
    /* patches (common/plankton.glsl): a log-normal density with the mean kept at 1; PLK_VAR — variance of one noise of the tile */
    plkQ: [sig, row, P.plk > 0 || P.cocco > 0 || bio > 0 ? 1 : 0, 0.5 * sig * sig * PLK_VAR * (1.755 + row * row)],
    /* Night glow. bio — brightness of fully shaken water: 100 cells/ml of 6·10⁸ photons, spent in a layer of 0.5 m, are about as bright as foam under the full
       moon (0.04 against 0.06 cd/m²). The night of the page is compressed: starlight to moonlight is 1 : 13 instead of 1 : 285, the power 0.45 — the glow by the same law.
       bioBig — share of the light in large sparks; bioN — how many of them, 1/m³, of 10¹¹ photons each: their number follows the plankton, not their brightness */
    bio: bio > 0 ? k.bioK * Math.pow(P.bio / 100, 0.45) : 0, bioK: k.bioK, bioBig: sea.bio[1], bioN: 6000 * P.bio * sea.bio[1],
    /* share of the skin of the water that sparks: wind stress, Pa, ρ·Cd·U² with Cd = (0.8 + 0.065·U)·10⁻³ (Wu 1982), against the thresholds of the cells, 0.02–0.3 Pa,
       and the number of sparks; the largest share is by eye */
    bioS: 0.5 * smooth(0.02, 0.4, 1.2e-3 * (0.8 + 0.065 * P.U) * P.U * P.U) * Math.min(6000 * P.bio * sea.bio[1] / 2400, 1),
    /* flashes of ~475 nm: at the source, and what the water of this sea lets through from 0.3 and 1.5 m: blue stays blue in clear water and turns green in the Black Sea */
    bioP: BIO_C, bioC: BIO_C.map((v, i) => v * Math.exp(-0.3 * kdT[i])), bioD: BIO_C.map((v, i) => v * Math.exp(-1.5 * kdT[i])),
    sea, sun, sky: k, edSky, edUp,
    lsea: lseaJS(aAll, bbp, WATER_BW, edUp),
    kdT,
    storm: P.cloud,   /* cloud cover — separate from wind */
    mist: P.mist * smooth(12, 30, P.U),   /* sea spray haze — only at strong wind */
    bottom: P.bottom ? 1 : 0,
    floorDepth: sea.floorDepth,
    /* the floor is lowered to the depth the waves are computed for (floorDepthAt, ocean/spectrum.js) */
    floorDrop: P.bottom ? P.depth - sea.floorDepth : 0,
    waterA: wIOP.a, waterBp: wIOP.bp, waterBw: WATER_BW,
    /* surface foam reflects part of the light, less of it enters the body: foam fraction by Monahan,
       W = 3.84·10⁻⁶·U^3.41, foam albedo ~0.5 */
    surfLoss,
    scatK: P.scat,   /* "Light in water" slider */
  };
}
