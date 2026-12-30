/* Lamps: the sources of light besides the sun and the moon. A host gives a list of them with every frame (prepare, js/api.js), lampsOf makes F.lamps of it — what all who light something by them read.
   A lamp of a host is { at, color, power, peak, reach }: at — [x, y, z], world, m; color — [r, g, b], linear; power — the irradiance at 1 m, in the units of light() (js/api.js); peak — its power at full
   brightness, power when not given; reach — 0…1, 1 when not given: 0 — it lights nothing around it and nothing is counted for it, 1 — its light reaches as far as the rule says.
   Whether a thing is seen in the light of a lamp is asked at its full brightness (F.sources): the answer comes some frames later, and a flash must not switch things on and off.
   The rule: the range is the distance at which the lamp adds 2/255 to the colour on the screen of a white matte surface facing it, on top of the light of the frame: farther away nobody sees it. So a
   lamp reaches farther at night than by day; under water the water takes its light as well. reach is a share of this distance.
   Water mirrors a lamp, and lets it through, far brighter than a matte surface: this glint has a range of its own by the same rule, for a surface that answers seaAnswer times stronger.
   At d metres the irradiance is power/d²·(1 − (d/R)⁴)², R — the range, under water times exp(−Kd·d): the window brings the light to zero at R without an edge. It is the window of a PointLight of
   three.js with a distance, so that everything around a lamp is lit alike, whoever draws it */
const LAMPS_MAX = 8;
const LAMP_WHITE = 0.92, LAMP_SEEN = 2 / 255, LAMP_LEAST = 0.05;   /* albedo of the surface of the rule; what is seen on the screen; a shorter range is none, m */
/* One channel of toneCurve, a copy of common/tone.glsl: they change together */
function toneJS(x){
  x = x >= 0 ? Math.min(x, 64) : 0;
  return Math.pow(Math.min((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 1), 1 / 2.2);
}
/* How many times stronger than the surface of the rule the sea may answer: the largest value of the GGX lobe at a grazing view, a fit over the variance of the slopes, that of Cox and Munk, U — wind, m/s
   (numpy: 24 at 0.054, 246 at 0.01) */
const seaAnswer = U => 0.4277 * Math.pow(0.003 + 0.00512 * Math.min(U, 14), -1.38);
/* What a surface of the brightness L0 needs on top of it to change by LAMP_SEEN on the screen: per colour, linear; Infinity — it is too bright already. toneJS turned round, a square equation */
const lampStep = L0 => L0.map(v => {
  const t = toneJS(v) + LAMP_SEEN, y = Math.pow(t, 2.2), a = 2.51 - 2.43 * y, b = 0.03 - 0.59 * y;
  return t < 1 ? (Math.sqrt(b * b + 0.56 * a * y) - b) / (2 * a) - v : Infinity;
});
/* The distance of the rule, m: kd — attenuation of the light on its way, 1/m, step — lampStep of the surface. Without water a root; in it d²·exp(kd·d) = C by the steps of Newton in ln d: from the root without water
   they only go down to the answer */
function lampRange(color, power, kd, step){
  return Math.min(Math.max(...color.map((c, i) => {
    const C = LAMP_WHITE / Math.PI * c * power / step[i];
    if (!(C > 0)) return 0;
    let u = 0.5 * Math.log(C);
    for (let k = 0; k < 24 && kd[i] > 0; k++){
      const w = kd[i] * Math.exp(u), du = (2 * u + w - Math.log(C)) / (2 + w);
      u -= du;
      if (du < 1e-5) break;
    }
    return Math.exp(u);
  })), 5000);
}
/* How bright a lamp of the power 1 is at the eye, a rough estimate that costs next to nothing: its light falls with the distance d, m, and the water takes its share on the part of the way that is in it, by the kd of the brightest of
   the three colours. up, eyeUp — heights of the lamp and of the eye over the water, m. What the surface mirrors and how it breaks the way is left out: it changes the order of the lamps little */
function lampBright(color, kd, up, eyeUp, d){
  const wet = d * (Math.max(-up, 0) + Math.max(-eyeUp, 0)) / Math.max(Math.abs(up) + Math.abs(eyeUp), 1e-6);
  return 1 / Math.max(d * d, 1e-4) * Math.max(...color.map((c, i) => c * Math.exp(-kd[i] * wet)));
}
/* The water at the lamps: one probe, made with the first lamp. asked — list of points → whose they are; levels — lamp of the host → the last known height of the water at it, m */
const lampWater = { probe: null, answer: null, asked: new WeakMap(), levels: new WeakMap() };
/* The first sieve, by the camera alone, before the choice of the brightest and before anything on the graphics card asks where the light is seen: may the lamp q, as in F.lamps, change anything on the screen at all? Beyond
   its range nobody sees its light, so only the sphere of the range counts.
   far — how far this camera sees the sea: to the edge of the mesh, the horizon of the page, and in the water to the range of sight; an object in the air is seen from the water farther. The sphere has to come that near
   and into the frame: into that of the wider camera, straight or mirrored in the water, as the box of an object (objectNear, js/scene/objects.js).
   To a camera in the water the water itself glows in the light of a lamp, on whatever side of the eye it is: there only the distance counts, glow — the water for it (glowWater), null for a camera in the air.
   v — view (sceneView), deep — the camera is in the water and sees no air but through its surface, wet — the camera is in the water or at it */
function lampMay(q, { v, wide, far, deep, glow }){
  const d = Math.hypot(...sub(q.at, v.eye)), R = lampFar(q);
  if (glow && glowMay(q, d, glow)) return true;
  if (d - R > far && !(deep && !q.wet && d - q.range < RAD_RMAX)) return false;
  return sphereInFrame(q.at, R, v, wide) || sphereInFrame([q.at[0], -q.at[1], q.at[2]], R, v, wide);
}
/* The lamps of the frame, two lists. lamps — those that shine now: [{ at — local coordinates, color, power, range — m, for all that is matte, glint — m, for the surface of the sea, wet — it is under the water,
   level — height of the water over or under it, m, reach — of the host, of — the lamp of the host }]; sources — the same at full brightness, power and the ranges by peak, also those that are dark now: only for the question whether
   something is seen, never for the light itself; some — the host has lamps that shine or flash, here or elsewhere.
   list — of the host; of in it — the object a lamp is known by from frame to frame, the lamp itself when not given; env — sceneEnv, P — frame parameters; cam — the camera: { v, range, under, nearSurf } as in the frame F.
   Three sieves: left out are the lamps that are off or light nothing, those whose light cannot come into the frame (lampMay), and of more than LAMPS_MAX in a list the least bright at the eye (lampBright).
   The level comes some frames after the question, the mean one, 0, stands for it until then; it is asked for lamps out of the frame too, while there is room */
function lampsOf(list, env, P, { v, range: sight, under, nearSurf }){
  const w = lampWater, eye = v.eye, on = list.filter(({ power, peak = 0, reach = 1 }) => Math.max(power, peak) > 0 && reach > 0);
  if (!on.length){
    if (w.probe) w.probe.at([]);
    return { lamps: [], sources: [], some: false };
  }
  if (!w.probe) w.probe = waterProbe(2 * LAMPS_MAX);   /* the lists may hold different lamps */
  const a = w.probe.read();
  if (a && a !== w.answer){ w.answer = a; w.asked.get(a.points).forEach((of, i) => w.levels.set(of, a.y[i])); }
  const { uWhiteA, uWhiteW } = whites(env), air = lampStep(uWhiteA.map(v => LAMP_WHITE * v)), answer = seaAnswer(P.U), deep = under && !nearSurf;
  const cam = { v, wide: wideView(v), far: deep ? sight : RAD_RMAX, deep, glow: (under || nearSurf) && P.scat > 0 ? glowWater(env, P, ocean.camSurfY - eye[1]) : null };
  const all = on.map(q => {
    const color = q.color.map((v, i) => v * eyes.hue[i]);   /* as the eye that has got used to the water sees it (js/scene/env.js) */
    const { at: [x, y, z], power, peak = 0, reach = 1, of = q } = q, at = [x - world.ox, y, z - world.oz], level = w.levels.get(of) ?? 0, wet = y < level;
    const step = wet ? lampStep(uWhiteW.map((v, i) => LAMP_WHITE * v * Math.exp(-env.kdT[i] * (level - y)))) : air, kd = wet ? env.kdT : [0, 0, 0];
    const by = power => { const [range, glint] = [power, answer * power].map(p => reach * lampRange(color, p, kd, step)); return { at, color, power, range, glint, wet, level, reach, of }; };
    const full = by(Math.max(power, peak));
    return { full, now: power === full.power ? full : power > 0 ? by(power) : null, bright: reach * reach * lampBright(color, env.kdT, y - level, eye[1] - level, Math.hypot(...sub(at, eye))) };
  });
  const brightest = key => all.filter(q => q[key] && lampFar(q[key]) >= LAMP_LEAST && lampMay(q[key], cam)).sort((p, q) => q[key].power * q.bright - p[key].power * p.bright).slice(0, LAMPS_MAX).map(q => q[key]);
  const lamps = brightest('now'), sources = brightest('full');
  /* the water is asked about at the lamps of both lists first, then at the brightest of the rest: by its level they may come into them */
  const ask = new Map([...sources, ...lamps].map(q => [q.of, q.at]));
  for (const { full } of all.slice().sort((p, q) => q.full.power * q.bright - p.full.power * p.bright)) if (ask.size < 2 * LAMPS_MAX) ask.set(full.of, full.at);
  const points = [...ask.values()].map(at => [at[0] + world.ox, at[2] + world.oz]);
  w.asked.set(points, [...ask.keys()]);
  w.probe.at(points);
  return { lamps, sources, some: true };
}
/* The lamps of the frame F for a pass with common/lamps.glsl, by default those that shine; with them the white of lampsReal */
function lampUni(F, list = F.lamps){
  const place = new Float32Array(4 * LAMPS_MAX), light = new Float32Array(4 * LAMPS_MAX), glints = new Float32Array(LAMPS_MAX);
  list.forEach(({ at, color, power, range, glint, level }, i) => {
    place.set([...at, range], 4 * i);
    light.set([...color.map(v => v * power), level - at[1]], 4 * i);
    glints[i] = glint;
  });
  return { uWhiteA: whites(F.env).uWhiteA, uLampN: GPU.i(list.length), uLampP: GPU.v4a(place), uLampC: GPU.v4a(light), uLampG: GPU.fv(glints) };
}
/* Can the light of some lamp be seen in the water at all: is the lamp nearer to the eye than its range and the range of sight together. far — which range counts: for the floor and the particles that of all that is matte,
   for the surface of the water the larger of the two */
const lampFar = ({ range, glint }) => Math.max(range, glint);
const lampsNear = (F, far = q => q.range) => F.lamps.some(q => far(q) >= LAMP_LEAST && Math.hypot(...sub(q.at, F.v.eye)) < far(q) + F.range);
/* The same for the water seen from the air, a coarse test before anything is counted for it: does the sphere of some lamp, by the larger range, reach into the frame. The view is that of the wider camera (objectViews,
   js/scene/objects.js): a ray bent at the edge of the frame meets what is outside it. Where exactly the light is seen, tell the marks at the nodes of the water (scene/lampmark.frag) */
const lampsInFrame = ({ lamps, views: { wide }, v }) => lamps.some(q => sphereInFrame(q.at, lampFar(q), v, wide));
/* The horizontal part, in the air, of the way broken at the flat water: a copy of bendAir (common/bend.glsl), they change together */
function bendAirJS(L, A, D){
  let a = Math.max(L / (1 + 0.75 * D / A), L - 1.134 * D);
  for (let i = 0; i < 3; i++){
    const q = Math.hypot(a, A), s = 0.75 * a / q, c = Math.sqrt(1 - s * s), b = q * c;
    a -= (a - L + D * s / c) / (1 + 0.75 * D * A * A / (b * b * b));
  }
  return a;
}
/* The glow of the water that a lamp lights (scene/undershaft.frag, SHAFT_LAMPS). GLOW_LENS, GLOW_AGAIN, GLOW_STEPS — LAMP_LENS, LAMP_AGAIN and LAMP_STEPS there: change them together */
const GLOW_LENS = 0.15, GLOW_AGAIN = 0.4, GLOW_STEPS = 12;
/* The water of the frame for this glow, the mean one, by colours: c, b — waterCt(0.5) and beamB() of the shaders, 1/m; kd — attenuation of the light by its way, 1/m; dark — the darkest that this water is for an eye at the depth z, m:
   that seen straight down with no floor (waterRrs, common/lighting.glsl); step — lampStep of it; scat — the slider «Light in water» */
function glowWater(env, P, z){
  const bp = env.waterBp.map((b, i) => b + env.plkBp[i]), a = env.waterA.map((v, i) => v + env.plkA[i]);
  const dark = a.map((v, i) => { const bb = 0.5 * WATER_BW[i] + 0.0183 * env.waterBp[i] + env.plkBb[i], u = bb / (v + bb); return (0.089 * u + 0.125 * u * u) * env.edUp[i] * Math.exp(-env.kdT[i] * Math.max(z, 0)); });
  return { c: bp.map((b, i) => a[i] + WATER_BW[i] + b * (1 - 0.924)), b: bp.map(b => Math.max(b, 0.02)), kd: env.kdT, dark, step: lampStep(dark), scat: P.scat };
}
/* May the lamp q, as in F.lamps, d metres from the eye, light the water w (glowWater) before it so that it is seen at all: an estimate from above by the distance alone, for the sieve lampMay.
   A lamp in the water: its brightest ray passes GLOW_LENS from it, there beamPhase adds up over all the angles to 2.1, and at least d metres of water take from it. A lamp A metres over the water: at r metres from it its light is at most
   1.78 / r², for the surface gathers it into a cone, and r is not less than A; beamPhase is at most 26.5. The nearer half of the way to the lamp gives not more than 4 / (c·d²), all the rest 4 / A·exp(−c·d/2). 2 — raysOf takes the eye
   that deep at least */
function glowMay(q, d, { b, c, kd, step, scat }){
  const A = Math.max(q.at[1] - q.level, GLOW_LENS), s = Math.max(d - 2, GLOW_LENS);
  return q.color.some((C, i) => C * q.power * q.reach * q.reach * scat * b[i] * (q.wet ? 2.1 / GLOW_LENS * Math.exp(-Math.min(kd[i], c[i]) * d) : 1.78 * 26.5 * (4 / (c[i] * s * s) + 4 / A * Math.exp(-0.5 * c[i] * s))) > step[i]);
}
/* Light of the lamp q that the water w scatters to the eye along the ray d, end metres long, by colours: lampGlow (scene/undershaft.frag) in the mean water, without the waves and the clouds of plankton; change them together. All places are from the
   eye, z metres deep: Q — the lamp or, when it hangs A metres over the water, the place on the surface below it */
function glowAlong({ color, power, wet }, { b, c, kd, scat }, Q, A, z, d, end){
  const t0 = dot(Q, d), h = Math.max(Math.hypot(...Q.map((v, i) => v - d[i] * t0)), GLOW_LENS), a0 = Math.atan(-t0 / h), a1 = Math.atan((end - t0) / h), L = [0, 0, 0];
  for (let k = 0; k < GLOW_STEPS; k++){
    const u = (k + 0.5) / GLOW_STEPS, s = h * Math.tan(a0 + (a1 - a0) * u * u), t = Math.max(t0 + s, 0), r2 = h * h + s * s, v = Q.map((x, i) => x - d[i] * t);
    let E, way, cos;   /* irradiance without the loss in the water, way of the light in it, cosine of the angle of the scattering */
    if (wet){ way = Math.max(Math.hypot(...v), 0.01); E = 1 / r2; cos = -s / Math.sqrt(r2); }
    else {   /* lampRayBy (common/lamps.glsl) */
      const D = Math.max(z - d[1] * t, 0.01), l = Math.hypot(v[0], v[2]), x = bendAirJS(l, A, D), la = Math.hypot(x, A), sa = x / la, ca = A / la, sw = 0.75 * sa, cw = Math.sqrt(1 - sw * sw);
      const rs = (0.75 * ca - cw) / (0.75 * ca + cw), rp = (ca - 0.75 * cw) / (ca + 0.75 * cw), side = l > 1e-4 ? sw / l : 0;
      way = D / cw;
      E = (1 - 0.5 * (rs * rs + rp * rp)) * (l > 0.01 ? sa / l : 1 / (A + 0.75 * D)) / (cw * (A / (ca * ca) + D / (cw * cw) * 0.75 * ca / cw));
      cos = (d[0] * v[0] + d[2] * v[2]) * side + d[1] * cw;
    }
    const tau = b[1] * (t + way), g = Math.max(0.924 * Math.exp(-0.08 * tau), 0.6), ph = (1 - g * g) / (12.566 * Math.pow(1 + g * g - 2 * g * cos, 1.5));   /* beamPhase (common/underwater.glsl) */
    const w = 2 * u * (a1 - a0) * r2 / (h * GLOW_STEPS) * E * ph / (1 + GLOW_AGAIN * tau) * power * scat;
    for (let i = 0; i < 3; i++) L[i] += w * color[i] * b[i] * Math.exp(-kd[i] * way - c[i] * t);
  }
  return L;
}
/* The lamps whose light makes the water glow for a camera in it (scene/undershaft.frag), as in F.lamps, on any side of the surface and of the eye, in the frame or not; their power fades to 0 at the threshold: a lamp comes and goes without a jump.
   The rule: the brightest ray of this frame gets from the lamp at least SIGHT_LEAST of the luminance of the darkest water at this depth (glowWater), and LAMP_SEEN on the screen. So a weak lamp costs nothing, by day nearly every lamp drops
   out, and a strong one is seen from afar. An empty list — no glow. F — the frame, of it are read v, env, P, wet, lamps, camSurfY */
function raysOf({ v, env, P, wet, lamps, camSurfY }){
  if (!waterLit || !wet || !lamps.length || !(P.scat > 0)) return [];   /* waterLit — js/scene/programs.js: a page that draws alone has no lamps */
  const { eye, Fw, Ut, th, asp } = v, corner = Math.atan(th * Math.hypot(1, asp)), depth = camSurfY - eye[1], w = glowWater(env, P, depth);
  const was = w.dark.map(toneJS), least = SIGHT_LEAST * lumaOf(w.dark), range = underRange(env), ground = env.bottom ? floorHere(env) : Infinity;
  /* the ray of the frame nearest to the direction to; the frame is taken as the cone around it */
  const nearest = to => {
    const cos = dot(to, Fw);
    if (Math.acos(Math.min(Math.max(cos, -1), 1)) <= corner) return to;
    const side = to.map((x, i) => x - Fw[i] * cos), l = Math.hypot(...side);
    return Fw.map((x, i) => x * Math.cos(corner) + (l > 1e-6 ? side[i] / l : Ut[i]) * Math.sin(corner));
  };
  return lamps.flatMap(q => {
    /* z — depth of the eye, for a lamp over the water not less than 2 m here: right at the surface its beam to the eye has no way in the water, but a ray that looks down or aside gathers light on its own way */
    const z = Math.max(depth, q.wet ? 0.01 : 2), A = Math.max(q.at[1] - q.level, 0.01), dx = q.at[0] - eye[0], dz = q.at[2] - eye[2], Q = [dx, q.wet ? q.at[1] - eye[1] : z, dz], to = [norm(Q)];
    if (!q.wet){   /* the beam to the eye, broken at the water; from afar the place under a low lamp is brighter */
      const h = Math.hypot(dx, dz), x = bendAirJS(h, A, z), sw = 0.75 * x / Math.hypot(x, A), k = h > 1e-4 ? sw / h : 0;
      to.push([dx * k, Math.sqrt(1 - sw * sw), dz * k]);
    }
    const seen = Math.max(...to.map(p => {
      const d = nearest(p), end = Math.min(range, d[1] > 0 ? z / d[1] : ground < Infinity ? Math.max(ground - z, 0.1) / Math.max(-d[1], 1e-3) : Infinity), L = glowAlong(q, w, Q, A, z, d, end).map(x => x * q.reach * q.reach);
      return Math.min(lumaOf(L) / Math.max(least, 1e-12), Math.max(...L.map((x, i) => toneJS(w.dark[i] + x) - was[i])) / LAMP_SEEN);
    }));
    const part = smooth(1, 2, seen);
    return part > 0 ? [{ ...q, power: q.power * part * q.reach * q.reach }] : [];
  });
}
