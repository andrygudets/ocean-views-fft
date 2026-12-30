/* How far the floor and things are seen in the water, by its mean light, counted on the processor (scene layer): from the light that entered the water, its losses on the way down and on the way to the eye. Channel by channel, as the
   page draws the water: the numbers are those of the frame environment (env.js), nothing is taken from tables again. What stands in the water, the floor too, is drawn as it is and only hazed by the water, never mixed with what is
   behind it: so a limit follows the same law, or a thing would vanish while it is still seen.
   Straight down through s metres of water a thing of the brightness A lies on a ground of the brightness G. What reaches the surface, t = exp(−(Kd + c)·s), c = a + b_w + b_p·(1 − 0.924), as in waterCt (common/lighting.glsl):
     bg = body + sky + (G − body)·t — the ground, the body of the water before it and the mirror of the sky, 0.02 of the zenith;
     x = (A − G)·t — what the thing adds to it. The pattern of the floor is blurred by the surface besides (fpF, scene/water.frag): a detail of D metres keeps D²/(D² + 2π·(σ·s)²) of it. Only the ripples and the waves shorter than
       the detail tear it, σ = 0.25·√(half the variance of their slopes), the longer ones only move the image. The image of a thing they break and do not blur.
   It is seen while x is at least 1 % of the luminance of bg and changes the screen by 2/255.
   Three short numbers carry this to a slanted ray: it is seen until s = B / (c + K·|y|) metres in the water, y — the vertical part of its direction there; c — what a metre of the way takes from the image, K — what a metre of
   depth takes from the light, both at the limit, B = z·(c + K), z — the limit straight down, m. The depths are counted from the water over the place, not from the mean level.
   Who asks. The nodes of the water mesh, for the floor (scene/nodes.frag), by sightFrame: the limits of the mean water, which they carry to the water and the light of their place. And the sieve on the processor, which drops before
   the graphics card what cannot be noticed at all: the floor as a whole (floorLost, js/scene/render.js), by sightFrame too, and the things of a host (objectNear, js/scene/objects.js), by sightThings. It knows neither the place nor
   the thing, so its limits are estimates from above: the clearest water that may be met, the lightest thing, SIGHT_SIEVE of the threshold. What it lets through is judged on the card by the same rule */
const SIGHT_LEAST = 0.01, SIGHT_NEAR = 0.5, SIGHT_FAR = 400;   /* least contrast that the eye sees; the limits are looked for between these distances, m: nothing in the water is drawn farther (underRange, underwater.js) */
const SIGHT_WHITE = 0.9;   /* albedo of the lightest thing */
const SIGHT_THIN = 0.1;   /* density of the plankton between its clouds, a share of the mean: the same number as in underRange (underwater.js), change them together */
const SIGHT_SPARSE = 0.6;   /* scattering of the other particles in the clearest of their patches, a share of the mean: that of waterBp in common/lighting.glsl, change them together */
const SIGHT_SIEVE = 0.5;   /* share of the threshold for the sieve: a margin for what its estimates leave out */
const SIGHT_LUMA = [0.2126, 0.7152, 0.0722], lumaOf = v => v.reduce((p, x, i) => p + x * SIGHT_LUMA[i], 0);
const sightDetail = look => look.heads ? 3 : look.meadows > 0 ? 6 : 1;   /* size of the largest details of the pattern of a floor, m: coral heads, meadows, the ridges and patches of the sand */

/* Variance of the slopes of the waves shorter than side metres, by the table of the ocean: a copy of lostAt of scene/objsee.frag, change them together */
function sightLost(side){
  const L = ocean.lostVar, m = Math.min(Math.max(Math.log2(side * LOST_K / LOST_FP0), 0), LOST_N - 1), i = Math.floor(m);
  return L[i] + (L[Math.min(i + 1, LOST_N - 1)] - L[i]) * (m - i);
}
/* The longest way at which seen(s) is still 1 or more, m; it falls with the way. 0 — nothing is seen even at SIGHT_NEAR */
function sightEnd(seen){
  if (!(seen(SIGHT_NEAR) >= 1)) return 0;
  let lo = SIGHT_NEAR, hi = SIGHT_FAR;
  for (let i = 0; i < 14; i++){ const m = 0.5 * (lo + hi); if (seen(m) >= 1) lo = m; else hi = m; }
  return lo;
}

/* The water of the frame for these limits: a, bp, bbp — absorption, scattering and backscattering of the particles, 1/m; loss — of the image, 1/m, as waterCt; K — attenuation of the light by depth; body, sky — what the eye over the
   water sees of the water itself and in its mirror. Mean water: all that is at the camera, as in the constants of the frame. clear — the clearest that may be met in the frame: the gaps between the clouds of plankton and between the patches of
   the other particles and, over a map of heights, a place with no silt. K is that of the mean water in both: the picture dims the light of the day by it everywhere (uKdT) */
function sightWater(env, P, clear){
  const thin = clear && env.plkQ[0] > 0 ? SIGHT_THIN : 1, silt = clear && P.floor.map ? env.silt : 0;
  const a = env.waterA.map((v, i) => Math.max(v - silt * SILT_A[i], 0) + thin * env.plkA[i]), rest = env.waterBp.map(v => Math.max(v - silt, 0) * (clear ? SIGHT_SPARSE : 1)), bbp = rest.map((v, i) => 0.0183 * v + thin * env.plkBb[i]);
  const bp = rest.map((v, i) => v + thin * env.plkBp[i]);
  return {
    a, bp, bbp, loss: a.map((v, i) => v + WATER_BW[i] + bp[i] * (1 - 0.924)), K: env.kdT, body: clear ? lseaJS(a, bbp, WATER_BW, env.edUp) : env.lsea,
    sky: sightZenith(env).map(v => 0.02 * v),
  };
}
/* Brightness of a horizontal ray without an end for an eye in the water, a share of the irradiance at its depth, one channel: a copy of underIn (common/underwater.glsl) for d.y = 0 and an endless way, without the glow of the direct
   beam and with the mean of the shafts, 1: change them together. bw — scattering of the water, the rest as in sightWater */
function sightRay(a, bp, bbp, bw, K){
  const bb = 0.5 * bw + bbp, u = bb / (a + bb), r = 0.089 * u + 0.125 * u * u, eta = 0.5 * bw / bb, c = a + bw + bp * (1 - 0.924);
  return r * Math.max(1 + 0.45 * eta + 3 * (1 - eta) / (1 + 60 * r), (c + K) / c);
}
/* The sky at the zenith with its clouds, taken back out of the light of the sky (edSkyJS, env.js: change them together) */
function sightZenith({ edSky, sky, surfLoss }){ return edSky.map((v, i) => Math.max(v / (3.14159 * 0.5 * 0.94 * (1 - surfLoss)) - sky.hor[i], 0)); }

const sightUni = ({ B, c, K }) => [B, c, K];   /* a limit for the shader */
/* uSeen of scene/watersurface.glsl: where a ray that looks for the things of a host may stop */
function sightRays(env, P, time){
  const s = host.engine ? sightThings(env, P, time) : null, of = l => l ? [Math.max(l.B, 0), l.c, l.K] : [0, 1, 1];
  return GPU.v4a([...of(s && s.tone), s ? s.side : 0, ...of(s && s.tint), 0, env.waterBp[1] + env.plkBp[1], sightDetail(P.floor.look || {}), 0, 0]);
}
/* What the mean water takes from the image, 1/m, by luminance, and the least brightness that is noticed over it from above, with the sky in it (leastOver): to them the nodes compare the water and the light of their place */
function sightMean(env, P){ const w = sightWater(env, P, false); return [lumaOf(w.loss), leastOver(lumaOf(w.body) + lumaOf(w.sky))]; }
/* The least brightness that the eye notices over the luminance L: 1 % of it, and more where that would change the screen by less than 2/255. leastOver, stepOver and tintOver of common/noticed.glsl are copies: change them together */
function leastOver(L){ return Math.max(SIGHT_LEAST * L, stepOver(L)); }
/* The change of brightness that changes the screen by 2/255 over the brightness L of one colour */
function stepOver(L){ const d = SIGHT_LEAST * Math.max(L, 1e-7); return d * LAMP_SEEN / Math.max(toneJS(L + d) - toneJS(L), 1e-9); }
/* The least change of one colour that is noticed as another tint, over its brightness L: SIGHT_TINT of it, and 2/255 on the screen */
const SIGHT_TINT = 0.08;   /* the eye tells tints by contrasts several times larger than those of luminance (the size by eye, on frames of the night and of the day); SEE_TINT of common/noticed.glsl */
function tintOver(L){ return Math.max(SIGHT_TINT * L, stepOver(L)); }
/* The same two numbers as sightMean for the limit of the tint, by the colour that ends it (its by) */
function sightTone(env, P, by){ const w = sightWater(env, P, false), of = v => v.reduce((p, x, i) => p + x * by[i], 0); return [of(w.loss), tintOver(of(w.body) + of(w.sky))]; }

/* Share of the contrast of a detail of D metres that s metres of water leave: a copy of imageKeep of common/lighting.glsl, change them together; b — scattering of the particles, 1/m */
function imageKeepJS(b, s, D){ const t = Math.max(b * s, 1e-6), sharp = Math.exp(-t), th = Math.min(Math.atan2(0.5 * D, s) * Math.sqrt(3 / Math.max(t, 1)), Math.PI); return sharp + (1 - sharp) / (1 + Math.pow(0.06 / th, 0.9)); }
/* The limit { B, c, K, z, by } — by: shares of the colours in c and K — for a thing against the ground it lies on, both as brightness over the surface, in the water w. part — share of the threshold that it has to reach. blur — what the surface blurs of a detail: 1 / (1 + blur·s²) of it is left, 1/m²; D — size of the detail, m, by which the scattering of the water blurs it, 0 — none, it is the whole floor. tint — not by luminance but by the colour that is seen the longest
   as another tint: on a dark sea the blue of the ground still shows where its luminance is nothing any more, and its colour would end with an edge */
function sightLimit(w, thing, ground, { blur = 0, D = 0, tint = false, part = 1 } = {}){
  const keep = s => D > 0 ? imageKeepJS(w.bp[1], s, D) : 1;
  const lit = s => w.K.map((k, i) => Math.exp(-(k + w.loss[i]) * s)), left = s => lit(s).map((t, i) => (thing[i] - ground[i]) * t * keep(s) / (1 + blur * s * s));
  const steps = s => { const t = lit(s), x = left(s); return w.body.map((v, i) => { const bg = v + w.sky[i] + (ground[i] - v) * t[i]; return [bg, (toneJS(bg + x[i]) - toneJS(bg)) / LAMP_SEEN, Math.abs(x[i]) / tintOver(bg)]; }); };
  const most = q => Math.max(...q.map(v => v[2]));
  const z = sightEnd(s => {
    const q = steps(s);
    return (tint ? most(q) : Math.min(Math.abs(lumaOf(left(s))) / Math.max(lumaOf(q.map(v => v[0])), 1e-9) / SIGHT_LEAST, Math.abs(lumaOf(q.map(v => v[1]))))) / part;
  });
  /* the losses at the limit, by what is left there of each channel; of a tint only the channel counts that is seen the longest */
  const at = Math.max(z, SIGHT_NEAR), q = tint ? steps(at) : null, top = tint ? most(q) : 0;
  let share = tint ? q.map(v => top > 0 && v[2] === top ? 1 : 0) : left(at).map((v, i) => Math.abs(v) * SIGHT_LUMA[i]);
  const all = share.reduce((p, v) => p + v, 0);
  share = all > 0 ? share.map(v => v / all) : SIGHT_LUMA;
  const mean = v => v.reduce((p, x, i) => p + x * share[i], 0), c = mean(w.loss) + 2 * blur * at / (1 + blur * at * at) + Math.log(keep(at) / keep(1.05 * at)) / (0.05 * at), K = mean(w.K);
  return { B: z * (c + K), c, K, z, by: share };
}

/* Brightness over the surface of a matte thing just under it, by its albedo; on the way out into air it falls by n² */
const sightLit = (env, albedo) => env.edUp.map((v, i) => v / Math.PI / 1.7689 * albedo[i]);
/* The limits in the water w, for an eye in the air.
   Pattern — a dark spot of sightDetail on the ground, half as light as it. Even tone — the floor as a whole against open water, by its mean colour or by that of its ground alone, whichever is seen farther: between coral heads and
   meadows the sand is lighter than the mean. It is seen by its luminance (even) or as another tint (tint). All only with a floor. waves — { rip — variance of the slopes of the ripples, lost(side) — that of the waves
   shorter than side metres } */
function sightPattern(w, env, P, waves){
  const { look } = P.floor, D = sightDetail(look), ground = sightLit(env, look.ground);
  return sightLimit(w, ground.map(v => 0.5 * v), ground, { D, blur: 2 * Math.PI * 0.0625 * 0.5 * (waves.rip + waves.lost(D)) / (D * D) });
}
function sightEven(w, env, P, tint, part = 1){ return [env.floorMean, P.floor.look.ground].map(a => sightLimit(w, sightLit(env, a), w.body, { tint, part })).reduce((p, q) => q.z > p.z ? q : p); }
/* How deep the lightest thing is seen from the air in the water w, by its luminance or as another tint: a thing high over the floor, against open water, where it stands out more than on any floor and more than the darkest one.
   white — brightness in the air of a white side turned to where it is the lightest: a host lights its things by lights of its own. Without a blur all sizes have one limit */
function sightThing(w, white, tint, part){ return sightLimit(w, white.map(v => SIGHT_WHITE * v / 1.7689), w.body, { tint, part }); }
/* How far such a thing is seen by an eye in the water, m: both right under the surface, where the light is the brightest. The water alone takes from it, no surface lies between. Behind it is the darkest water, that seen straight down
   and in the mirror of the surface from below. The threshold is that of judge (scene/objsee.frag) for a large spot, by luminance or as another tint, change them together */
function sightSide(w, white, part){
  const behind = w.body.map(v => 1.7689 * v), least = leastOver(lumaOf(behind)), tint = behind.map(tintOver);
  return sightEnd(s => {
    const x = white.map((v, i) => Math.abs(SIGHT_WHITE * v - behind[i]) * Math.exp(-w.loss[i] * s));
    return Math.max(lumaOf(x) / least, ...x.map((v, i) => v / tint[i])) / part;
  });
}
/* The limits for the floor in the mean water. The nodes ask by the water of their own place, and the light fades with depth in the picture as in the mean water everywhere (uKdT): with the limits of the clearest one the clearness would
   count twice */
function sightFloor(env, P, waves){ const w = sightWater(env, P, false); return { pattern: sightPattern(w, env, P, waves), even: sightEven(w, env, P, false), tint: sightEven(w, env, P, true) }; }

/* How deep a dark thing of STAND_SIDE m that stands on the floor is noticed against its ground, m, by its luminance or as another tint: deeper nothing is made there */
const STAND_SIDE = 5, STAND_ALBEDO = 0.1;
function sightStand(env, P, waves){
  const w = sightWater(env, P, false), thing = sightLit(env, [0, 0, 0].fill(STAND_ALBEDO)), ground = sightLit(env, P.floor.look.ground), blur = 2 * Math.PI * 0.0625 * 0.5 * (waves.rip + waves.lost(STAND_SIDE)) / (STAND_SIDE * STAND_SIDE);
  return Math.max(...[false, true].map(tint => sightLimit(w, thing, ground, { D: STAND_SIDE, blur, tint }).z));
}
/* Deeper than this, m, no floor is noticed anywhere in the frame: by its tone in the clearest water at SIGHT_SIEVE of the threshold; a dark floor stands out more in the mean water, which is brighter: its limits, mean, count too */
function sightDeep(env, P, mean){
  const w = sightWater(env, P, true);
  return Math.max(...[mean.pattern, mean.even, mean.tint, sightEven(w, env, P, false, SIGHT_SIEVE), sightEven(w, env, P, true, SIGHT_SIEVE)].map(l => l.z));
}

/* The limits of the frame, F.sight = { mean — sightFloor, deep — sightDeep, stand — sightStand, both of the last count }, null without a floor: only what the picture uses is counted. They are counted anew when something they depend on has moved by SIGHT_MOVED of itself or SIGHT_EVERY s
   have passed; between the counts they go to the new values at the rate SIGHT_RATE, 1/s: 95 % of the way in 0.3 s. While the time stands, on pause, the last ones stay, but after any change of what they depend on, that is of a
   setting, they are counted anew and taken at once: nothing would bring them there later. time — of the frame, s */
const SIGHT_MOVED = 0.05, SIGHT_EVERY = 0.25, SIGHT_RATE = 10;
/* Has one of the numbers by moved from was by more than the share of itself */
const sightMoved = (by, was, share) => by.some((v, i) => !(Math.abs(v - was[i]) <= share * Math.max(Math.abs(v), Math.abs(was[i]))));
/* What all the limits depend on: the light, the water and the floor */
const sightBy = (env, P) => [...env.edUp, ...sightZenith(env), ...env.waterA, ...env.waterBp, ...env.plkA, ...env.plkBp, ...env.plkBb, ...env.kdT, env.silt, P.floor.map ? 1 : 0, env.plkQ[0] > 0 ? 1 : 0];
const sightNow = { time: 0, at: 0, by: null, last: null, goal: null, sight: null };   /* time of the last frame and of the last count, s; what was counted by then and what stood in the last frame; the values to go to and those of the frame */
function sightFrame(env, P, waves, time){
  const w = sightNow, dt = Math.abs(time - w.time), stands = dt < 1e-4;
  w.time = time;
  if (!P.bottom) return w.goal = w.sight = null;
  const { look } = P.floor, D = sightDetail(look), by = [...sightBy(env, P), ...env.floorMean, ...look.ground, waves.rip, waves.lost(D), D];
  const anew = !w.goal || (stands ? sightMoved(by, w.last, 1e-6) : sightMoved(by, w.by, SIGHT_MOVED) || Math.abs(time - w.at) >= SIGHT_EVERY);
  if (anew){ const mean = sightFloor(env, P, waves); w.goal = { mean, deep: sightDeep(env, P, mean), stand: sightStand(env, P, waves) }; w.by = by; w.at = time; }
  if (!w.sight || (stands && anew)) w.sight = w.goal;
  else if (!stands){
    const f = 1 - Math.exp(-SIGHT_RATE * dt), to = (p, q) => p + (q - p) * f;
    const limit = (p, q) => { const c = to(p.c, q.c), K = to(p.K, q.K), z = to(p.z, q.z); return { B: z * (c + K), c, K, z, by: p.by.map((v, i) => to(v, q.by[i])) }; };
    const set = (p, q) => ({ pattern: limit(p.pattern, q.pattern), even: limit(p.even, q.even), tint: limit(p.tint, q.tint) });
    w.sight = { mean: set(w.sight.mean, w.goal.mean), deep: w.goal.deep, stand: w.goal.stand };
  }
  w.last = by;
  return w.sight;
}
/* The limits of the frame for the things of a host, for the sieve, with a floor and without: { tone, tint — sightThing; side — sightSide }. Counted only in a frame that asks: with no thing in the water nobody does; anew as above, but
   nothing leads them smoothly from count to count: what the sieve drops is not seen anyway */
const sightSeen = { at: 0, by: null, now: null };   /* as in sightNow; now — the limits */
function sightThings(env, P, time){
  const w = sightSeen, by = sightBy(env, P);
  if (!w.now || sightMoved(by, w.by, SIGHT_MOVED) || Math.abs(time - w.at) >= SIGHT_EVERY){
    const water = sightWater(env, P, true), sides = sideLight(API.light()), white = [0, 1, 2].map(i => Math.max(...sides.map(e => e[i])));
    w.now = { tone: sightThing(water, white, false, SIGHT_SIEVE), tint: sightThing(water, white, true, SIGHT_SIEVE), side: sightSide(water, white, SIGHT_SIEVE) };
    w.by = by; w.at = time;
  }
  return w.now;
}
