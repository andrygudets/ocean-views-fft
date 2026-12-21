/* Frame environment (scene layer): sun, clouds, fog, sea spray haze, water of the selected sea, floor.
   Computed from the frame parameters P and the simulation (ocean); passed to shaders as a set of uniforms (sceneUniforms). */

/* Water of the selected sea: clear water (absorption Pope, Fry 1997, scattering b_w) and Jerlov type impurities
   multiplied by k — so that the disc visibility (Lee 2015) equals the "Clarity" slider (seas.js, clarityK). Turbidity
   comes from the impurities, not from the water itself, and the colour of the body changes with their composition:
   for types II–III these are scattering particles — more turbid means lighter and greener; for types I–IA — mostly
   absorbing dissolved organic matter — more turbid means darker. Previously the slider scaled the water itself too,
   the scattering-to-absorption ratio did not change, and in the open sea clarity almost did not change the picture. */
const clarCache = { s: -1, t: '', k: 1 };   /* impurity multiplier for the "Clarity" slider: computed when it changes */

/* Copy of the formulas of common/lighting.glsl and common/noise.glsl in double — for the per-frame constants that
   otherwise every pixel would compute: skyCol (with the disc and clouds), waterEdSky, waterKd(WATER_T). Change together with the GLSL. */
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
function sunColorJS(S, storm){ return mixJS([1, 0.45, 0.2], [1, 0.95, 0.85], smoothJS(0, 0.4, S[1])).map(v => v * 2 * (1 + (0.35 - 1) * storm)); }
function sunDirJS(S, storm){ return mixJS([1, 0.45, 0.2], [1, 0.95, 0.85], smoothJS(0, 0.4, S[1])).map(v => v * 2 * (1 - 0.8 * storm)); }
function skyColJS(d, S, storm, time){
  const y = Math.max(d[1], 0);
  const sf = 1 - smoothJS(0, 0.5, S[1]);
  let hor = mixJS([0.45, 0.62, 0.85], [0.95, 0.5, 0.3], sf * 0.65);
  let zen = [0.05, 0.15, 0.45].map(v => v * (1 + (0.35 - 1) * sf));
  hor = mixJS(hor, [0.40, 0.44, 0.48], storm * 0.8);
  zen = mixJS(zen, [0.16, 0.19, 0.23], storm * 0.8);
  let col = mixJS(hor, zen, Math.pow(y, 0.45));
  const sd = Math.max(d[0] * S[0] + d[1] * S[1] + d[2] * S[2], 0);
  const disc = Math.pow(2, -11542.4 * (1 - sd));
  const sc = sunColorJS(S, storm), sdir = sunDirJS(S, storm), halo = Math.pow(sd, 100) * 0.4 + Math.pow(sd, 6) * 0.15;
  col = col.map((v, i) => v + sdir[i] * disc * 60 + sc[i] * halo);
  if (d[1] > 0.02 && storm > 0){
    const k = 0.6 / (d[1] + 0.15), tt = time * (0.01 + 0.02 * storm);
    const c = smoothJS(0.5 - 0.35 * storm, 0.85 - 0.2 * storm, fbmJS(d[0] * k + tt, d[2] * k + tt));
    const cc = 0.9 * (0.45 + 0.7 * Math.min(Math.max(S[1] + 0.2, 0), 1)) * (1 + (0.5 - 1) * storm);
    col = mixJS(col, [cc, cc, cc], c * (0.6 + 0.3 * storm) * smoothJS(0.02, 0.2, d[1]) * smoothJS(0, 0.15, storm));
  }
  return col;
}
/* waterEdSky: π/2 · (sky at zenith + sky at the horizon opposite the sun) · 0.94 · (1 − uSurfLoss) */
function edSkyJS(S, storm, time, surfLoss){
  const hx = -(S[0] + 1e-4), hz = -(S[2] + 1e-4), l = Math.hypot(hx, hz);
  const a = skyColJS([0, 1, 0], S, storm, time), b = skyColJS([hx / l, 0, hz / l], S, storm, time);
  return a.map((v, i) => 3.14159 * 0.5 * (v + b[i]) * 0.94 * (1 - surfLoss));
}
/* waterKd(WATER_T): diffuse attenuation by Lee for mean water (b_p · mix(1.4; 0.6; 0.5) = b_p) */
function kdJS(a, bp, bw, Sy){
  const th = Math.acos(Math.min(Math.max(Sy, 0), 1)) * 180 / Math.PI;
  return a.map((ai, i) => {
    const bb = 0.5 * bw[i] + 0.0183 * bp[i], eta = 0.5 * bw[i] / bb;
    return (1 + 0.005 * th) * ai + 4.259 * (1 - 0.265 * eta) * (1 - 0.52 * Math.exp(-10.8 * ai)) * bb;
  });
}

/* Frame environment. Called before the simulation step: the floor drop takes Hs of the previous frame. */
function sceneEnv(P, time){
  const sea = SEAS[P.sea];
  if (P.clar !== clarCache.s || sea.type !== clarCache.t){ clarCache.s = P.clar; clarCache.t = sea.type; clarCache.k = clarityK(sea.type, P.clar); }
  const wIOP = waterIOP(sea.type, clarCache.k);
  const el = P.el * Math.PI / 180, az = P.az * Math.PI / 180;
  const sun = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
  const surfLoss = 0.5 * Math.min(3.84e-6 * Math.pow(P.U, 3.41), 1);
  return {
    sea, sun,
    edSky: edSkyJS(sun, P.cloud, time, surfLoss),
    kdT: kdJS(wIOP.a, wIOP.bp, WATER_BW, sun[1]),
    storm: P.cloud,   /* cloud cover — separate from wind */
    fog: P.fog,
    mist: P.mist * smooth(12, 30, P.U),   /* sea spray haze — only at strong wind */
    bottom: P.bottom ? 1 : 0,
    floorDepth: sea.floorDepth,
    /* floor at the sea depth; lowered at high waves so that troughs do not reach the sand (hs — from the previous
       frame): margin 9 m, as before with the floor at 35 m and waves from ~20 m */
    floorDrop: Math.max(0, 1.3 * ocean.hs - (sea.floorDepth - 9)),
    waterA: wIOP.a, waterBp: wIOP.bp, waterBw: WATER_BW,
    /* surface foam reflects part of the light, less of it enters the body: foam fraction by Monahan,
       W = 3.84·10⁻⁶·U^3.41, foam albedo ~0.5 */
    surfLoss,
    scatK: P.scat,   /* "Light in water" slider */
  };
}
