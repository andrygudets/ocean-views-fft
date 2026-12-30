/* Sun, moon and stars: directions from the latitude and the day of the year of the sea (common/ocean/scenes.js) and the local solar time.
   World axes: +x — east, +y — up, +z — south. Low-precision formulas, errors of degrees: no equation of time, circular orbits, the
   moon goes along the ecliptic. */
const RAD = Math.PI / 180, MOON_AGE0 = 10;   /* age of the moon at the start, days: three quarters lit, up from the evening, sets about 2 at night; then the Milky Way is seen */

/* lat — latitude, doy — day of the year, day — days since the start (whole), hour — local solar time, 0…24.
   sun, moon — unit directions; elong — angle of the moon from the sun along its path, rad (π — full moon); eq — axes of the
   equatorial frame in the world (x — the vernal equinox, z — the celestial pole): for the stars */
function celestial(lat, doy, day, hour){
  const t = day + (hour - 12) / 24, eps = 23.44 * RAD, sp = Math.sin(lat * RAD), cp = Math.cos(lat * RAD);
  const lamS = 2 * Math.PI * (doy - 80 + t) / 365.25, elong = 2 * Math.PI * (MOON_AGE0 + t) / 29.53;
  const eclToEq = l => ({ dec: Math.asin(Math.sin(eps) * Math.sin(l)), ra: Math.atan2(Math.cos(eps) * Math.sin(l), Math.cos(l)) });
  const s = eclToEq(lamS), m = eclToEq(lamS + elong);
  const lst = s.ra + (hour - 12) * 15 * RAD;   /* sidereal time: the hour angle of the sun is counted from noon */
  /* pole, the point of the equator on the meridian, west */
  const P = [0, sp, -cp], M = [0, cp, sp], W = [-1, 0, 0];
  const dir = b => { const h = lst - b.ra, c = Math.cos(b.dec);
    return [0, 1, 2].map(i => M[i] * c * Math.cos(h) + W[i] * c * Math.sin(h) + P[i] * Math.sin(b.dec)); };
  const cl = Math.cos(lst), sl = Math.sin(lst);
  return { sun: dir(s), moon: dir(m), elong,
           eq: [[0, 1, 2].map(i => M[i] * cl + W[i] * sl), [0, 1, 2].map(i => M[i] * sl - W[i] * cl), P] };
}

/* The moon by the panel: mode 'auto' — by the calendar (c as it is), 'manual' — at elevation h, degrees, in the direction of the calendar one and with the
   lit share lit (0 — new, 1 — full), 'off' — below the horizon. Its lit side always looks to the sun. c — celestial(…) */
function placeMoon(c, m){
  if (m.mode === 'auto') return c;
  const h = (m.mode === 'off' ? -60 : m.h) * RAD, r = Math.hypot(c.moon[0], c.moon[2]), k = Math.cos(h) / Math.max(r, 1e-6);
  const moon = r > 1e-6 ? [c.moon[0] * k, Math.sin(h), c.moon[2] * k] : [Math.cos(h), Math.sin(h), 0];
  return Object.assign({}, c, { moon, elong: Math.acos(1 - 2 * m.lit) });
}
const moonLit = c => 0.5 * (1 - Math.cos(c.elong));   /* lit share of the moon disc */

/* Brightness from day to night by the sun elevation, degrees: interpolation of the logarithm between the keys. Real light falls about
   10⁵–10⁶ times; here ~60 times, as for an eye or a camera that adapts. Chosen by eye. */
function keyLog(keys, x){   /* keys: [elevation, value or colour], from high to low */
  if (x >= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (x >= keys[i][0]){
    const [x0, a] = keys[i - 1], [x1, b] = keys[i], f = (x - x0) / (x1 - x0);
    return a.map((w, c) => { const v = Math.max(w, 1e-5); return v * Math.pow(b[c] / v, f); });   /* a colour of a scene may have a zero, which has no logarithm */
  }
  return keys[keys.length - 1][1];
}

/* Colour of the direct light of the sun or the moon by its elevation, degrees. From 20° down — transmission of the air at 600/550/450 nm for the
   air mass of Kasten and Young (1989): Rayleigh scattering, ozone and sea haze of optical depth ~0.09 (Smirnov et al. 2009); above — by eye */
const lightTint = e => keyLog([[25, [1, 0.95, 0.85]], [20, [1, 0.94, 0.70]], [10, [1, 0.88, 0.48]], [5, [1, 0.80, 0.26]], [3, [1, 0.70, 0.13]],
                               [1, [1, 0.50, 0.05]], [0, [1, 0.40, 0.03]]], e);
/* The disc of the sun or the moon as the eye sees it: [radius, rad; height to width]. High in the sky 1.7 times the real 0.267°, at the horizon 1.5
   times more: the eye takes a low disc for a larger one, though its angle is the same. Refraction flattens it by up to 1/7 (Sæmundsson) */
function discShape(e){
  const h = Math.max(e, 0), R = x => 1.02 / Math.tan((x + 10.3 / (x + 5.11)) * RAD);   /* refraction, arcminutes */
  return [0.267 * RAD * 1.7 * (1 + 0.5 * Math.exp(-h / 12)), 1 - (R(h - 0.267) - R(h + 0.267)) / 32];
}

/* The light of the sky for the frame: c — celestial(…), storm — cloud cover, own — what the scene sets (P.sky, common/ocean/settings.js): zenith, horizon, sunset — colours of the clear sky by day overhead and
   at the horizon, and what the horizon goes to with the sun low; night — brightness of the night, 1 — as the keys below have it.
   One light source for the whole scene, light: the sun down to −5° (its direct light is already zero at −3°), below that the moon;
   both are zero at the change, so nothing jumps. */
function skyState(c, storm, own){
  const Sy = c.sun[1], e = Math.asin(Math.max(-1, Math.min(1, Sy))) / RAD, y = Math.max(Sy, 0);
  const sf = 1 - smoothJS(0, 0.5, y), night = 1 - smoothJS(-11, -5, e), dayK = e > -5;
  const dark = Math.pow(own.night, 1 - smoothJS(-12, 0, e));   /* in full from the end of nautical twilight, by day 1. Not for the stars, the disc of the moon and the plankton */
  const lit = moonLit(c);
  const moonK = night * lit * lit * smoothJS(-0.02, 0.12, c.moon[1]);
  const eM = Math.asin(Math.max(-1, Math.min(1, c.moon[1]))) / RAD;
  const tint = lightTint(eM).map((v, i) => v / [1, 0.95, 0.85][i]);   /* a low moon is orange */
  const base = lightTint(e), discS = discShape(e), discM = discShape(eM);
  const rise = smoothJS(-0.05, 0.1, Sy);
  const moonE = mixJS([0.75, 0.75, 0.8], [0.6, 0.78, 1], smoothJS(3, 20, eM)).map((v, i) => 0.2 * v * tint[i] * moonK * dark);
  /* irradiance of the light: whole (0.35 under overcast) and the direct beam (0 under overcast: the clouds hide the disc) */
  const E = dayK ? base.map(v => 2 * v * rise) : moonE;
  const all = 1 + (0.35 - 1) * storm, beam = (1 - 0.5 * storm) * (1 - smoothJS(0.5, 0.95, storm));

  /* sky: horizon and zenith */
  /* low — the sun by the horizon: the sky and the glow dim, as for a camera that adapts to the sun in the frame, or the disc has nothing to be brighter than (by eye) */
  const low = 1 - smoothJS(1, 10, e);
  const hor0 = mixJS(own.horizon, own.sunset, sf * 0.65).map(v => v * (1 - 0.35 * low)), zen0 = own.zenith.map(v => v * (1 + (0.35 - 1) * sf));
  let hor = keyLog([[0, hor0], [-4, [0.42, 0.30, 0.36]], [-8, [0.11, 0.11, 0.17]], [-12, [0.035, 0.045, 0.075]], [-18, [0.011, 0.017, 0.029]]], e);
  let zen = keyLog([[0, zen0], [-4, [0.018, 0.045, 0.13]], [-8, [0.010, 0.022, 0.065]], [-12, [0.005, 0.011, 0.032]], [-18, [0.0035, 0.006, 0.015]]], e);
  hor = hor.map((v, i) => (v + moonK * [0.010, 0.016, 0.028][i]) * dark);
  zen = zen.map((v, i) => (v + moonK * [0.005, 0.010, 0.022][i]) * dark);
  /* K — brightness of clouds and spray haze at night against the day formulas */
  const K = keyLog([[0, [1, 1, 1]], [-5, [0.35, 0.36, 0.42]], [-10, [0.08, 0.09, 0.12]], [-18, [0.022, 0.027, 0.038]]], e)
    .map((v, i) => (v + moonK * [0.03, 0.036, 0.048][i]) * dark);
  hor = mixJS(hor, [0.40, 0.44, 0.48].map((v, i) => v * K[i]), storm * 0.8);
  zen = mixJS(zen, [0.16, 0.19, 0.23].map((v, i) => v * K[i]), storm * 0.8);
  const up = Math.min(Math.max(Sy + 0.2, 0), 1);
  /* droplets scatter all colours alike: at sunset clouds and haze take the colour of the reddened light; under overcast less */
  const warm = (1 - smoothJS(1, 14, e)) * smoothJS(-8, -1, e) * (1 - 0.7 * storm);
  const wC = mixJS([1, 1, 1], [1.25, 0.84, 0.64], warm), wF = mixJS([1, 1, 1], [1.15, 0.91, 0.76], warm);
  const lit3 = (col, k, w) => col.map((v, i) => v * k * K[i] * w[i]);
  /* the disc by day blinds, near the horizon the eye can look at it: a red disc. Its colour is purer than that of the light, which also comes from
     the glow around */
  const discL = keyLog([[10, [120]], [5, [30]], [3, [8]], [1, [4.5]], [0, [3.5]]], e)[0];
  const glareL = keyLog([[10, [6]], [5, [2]], [3, [0.9]], [1, [0.45]], [0, [0.3]]], e)[0] * beam * smoothJS(-0.05, 0.01, Sy);
  /* twilight glow at the horizon over the place where the sun is, from +3° to −16° */
  const tw = (1 - smoothJS(-3, 3, e)) * smoothJS(-16, -4, e) * (1 - 0.85 * storm), sl = Math.max(Math.hypot(c.sun[0], c.sun[2]), 1e-3);
  /* the moon disc: axis along it toward the sun */
  const d = c.sun[0] * c.moon[0] + c.sun[1] * c.moon[1] + c.sun[2] * c.moon[2];
  let ax = c.sun.map((v, i) => v - d * c.moon[i]);
  const al = Math.hypot(ax[0], ax[1], ax[2]);
  ax = al > 1e-4 ? ax.map(v => v / al) : norm(cross(c.moon, [0.3, 1, 0.2]));
  return {
    light: dayK ? c.sun : c.moon, hor, zen, lightW: dayK ? rise : moonK,
    sunE: E.map(v => v * all),                          /* on water, foam, floor, spray */
    sunB: E.map(v => v * beam),      /* the glint on the water */
    disc: base.map(v => v * v * discL), discQ: [discS[0], discS[1], beam * smoothJS(-0.06, -0.04, Sy)],
    glare: base.map(v => v * glareL),
    halo: dayK ? base.map(v => 2 * v * all * (1 - 0.6 * low) * smoothJS(-0.08, 0, Sy)) : moonE.map(v => v * all),
    warmC: mixJS([1, 1, 1], [1, 0.76, 0.46], warm),
    cloudC: lit3([0.9, 0.9, 0.9], (0.45 + 0.7 * up) * (1 - 0.5 * storm), wC),
    mistC: lit3([0.82, 0.86, 0.90], (0.35 + 1.1 * up) * (1 - 0.4 * storm), wF),
    twiC: [0.9, 0.32, 0.10].map(v => v * tw * 0.55 * Math.pow(Math.min(1, K[0]), 0.5)), twiD: [c.sun[0] / sl, c.sun[2] / sl],
    moon: c.moon, moonAx: ax, moonPh: [Math.abs(Math.sin(c.elong)), -Math.cos(c.elong)],   /* the axis looks to the sun, for a waning moon (elong > π) too */
    moonC: tint.map((v, i) => v * Math.sqrt(v) * [1, 0.96, 0.88][i] * (0.6 + 0.4 * smoothJS(0, 15, eM)) * (0.6 + 0.8 * night) * smoothJS(-0.02, 0.02, c.moon[1])),
    moonQ: discM, moonG: tint.map((v, i) => v * [1, 0.98, 0.94][i] * 0.22 * lit * night * smoothJS(-0.01, 0.03, c.moon[1]) * (1 - 0.8 * storm)),
    bioK: 1 - smoothJS(-12, -6, e),   /* plankton glows only at night, from the end of civil twilight: by day the cells are inhibited. At 0 nothing of it is computed */
    stars: (1 - smoothJS(-14, -6, e)) * (1 - 0.5 * moonK), eq: c.eq,
  };
}
