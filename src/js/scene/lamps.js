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
/* The distance of the rule, m: kd — attenuation of the light on its way, 1/m, L0 — brightness of the surface without the lamp. What the lamp adds only falls with the distance: bisection over ln d */
function lampRange(color, power, kd, L0){
  const c0 = L0.map(toneJS), seen = d => color.some((c, i) => toneJS(L0[i] + LAMP_WHITE / Math.PI * c * power / (d * d) * Math.exp(-kd[i] * d)) - c0[i] > LAMP_SEEN);
  let a = Math.log(0.01), b = Math.log(5000);
  for (let i = 0; i < 40; i++){
    const m = 0.5 * (a + b);
    if (seen(Math.exp(m))) a = m; else b = m;
  }
  return Math.exp(a);
}
/* The water at the lamps: one probe, made with the first lamp. asked — list of points → whose they are; levels — lamp of the host → the last known height of the water at it, m */
const lampWater = { probe: null, answer: null, asked: new WeakMap(), levels: new WeakMap() };
/* The lamps of the frame, two lists. lamps — those that shine now: [{ at — local coordinates, color, power, range — m, for all that is matte, glint — m, for the surface of the sea, wet — it is under the water,
   level — height of the water over or under it, m, reach — of the host, of — the lamp of the host }]; sources — the same at full brightness, power and the ranges by peak, also those that are dark now: only for the question whether
   something is seen, never for the light itself.
   list — of the host; of in it — the object a lamp is known by from frame to frame, the lamp itself when not given; env — sceneEnv, P — frame parameters; eye — the eye, local. Left out are the lamps that are off or
   light nothing, and of more than LAMPS_MAX in a list the farthest from the eye. The level comes some frames after the question, the mean one, 0, stands for it until then */
function lampsOf(list, env, P, eye){
  const w = lampWater, on = list.filter(({ power, peak = 0, reach = 1 }) => Math.max(power, peak) > 0 && reach > 0);
  if (!on.length){
    if (w.probe) w.probe.at([]);
    return { lamps: [], sources: [] };
  }
  if (!w.probe) w.probe = waterProbe(2 * LAMPS_MAX);   /* the lists may hold different lamps */
  const a = w.probe.read();
  if (a && a !== w.answer){ w.answer = a; w.asked.get(a.points).forEach((of, i) => w.levels.set(of, a.y[i])); }
  const { uWhiteA, uWhiteW } = whites(env), air = uWhiteA.map(v => LAMP_WHITE * v), answer = seaAnswer(P.U);
  const all = on.map(q => {
    const { at: [x, y, z], color, power, peak = 0, reach = 1, of = q } = q, at = [x - world.ox, y, z - world.oz], level = w.levels.get(of) ?? 0, wet = y < level;
    const L0 = wet ? uWhiteW.map((v, i) => LAMP_WHITE * v * Math.exp(-env.kdT[i] * (level - y))) : air;
    const by = power => {
      const [range, glint] = [power, answer * power].map(p => reach * lampRange(color, p, wet ? env.kdT : [0, 0, 0], L0));
      return { lamp: { at, color, power, range, glint, wet, level, reach, of }, none: Math.max(range, glint) < LAMP_LEAST ? 1 : 0, far: Math.hypot(...sub(at, eye)) };
    };
    const full = by(Math.max(power, peak));
    return { full, now: power === full.lamp.power ? full : power > 0 ? by(power) : null };
  });
  /* those without a range come last, but the water is asked about for them too: by its level they may get one */
  const nearest = a => a.sort((p, q) => p.none - q.none || p.far - q.far).slice(0, LAMPS_MAX);
  const lamps = nearest(all.map(q => q.now).filter(Boolean)), sources = nearest(all.map(q => q.full));
  const ask = new Map([...sources, ...lamps].map(q => [q.lamp.of, q.lamp.at])), points = [...ask.values()].map(at => [at[0] + world.ox, at[2] + world.oz]);
  w.asked.set(points, [...ask.keys()]);
  w.probe.at(points);
  const some = a => a.filter(q => !q.none).map(q => q.lamp);
  return { lamps: some(lamps), sources: some(sources) };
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
function lampsInFrame({ lamps, views: { wide: [tx, ty] }, v: { eye, Fw, Rt, Ut } }){
  return lamps.some(q => {
    const a = sub(q.at, eye), R = lampFar(q), f = dot(a, Fw), d = Math.max(f, 0);
    return f > -R && Math.abs(dot(a, Rt)) < d * tx + R * Math.hypot(1, tx) && Math.abs(dot(a, Ut)) < d * ty + R * Math.hypot(1, ty);
  });
}
/* The horizontal part, in the air, of the way broken at the flat water: a copy of bendAir (common/bend.glsl), they change together */
function bendAirJS(L, A, D){
  let a = Math.max(L / (1 + 0.75 * D / A), L - 1.134 * D);
  for (let i = 0; i < 3; i++){
    const q = Math.hypot(a, A), s = 0.75 * a / q, c = Math.sqrt(1 - s * s), b = q * c;
    a -= (a - L + D * s / c) / (1 + 0.75 * D * A * A / (b * b * b));
  }
  return a;
}
/* Of the light that the water scatters only what the waves have gathered above the mean is drawn (scene/undershaft.frag): this share of it is what the brightest places of the frame show (measured on frames of lamps of
   0.5–15 in clear and turbid water: where it gives less than LAMP_SEEN, nothing is seen) */
const SHAFT_SHARE = 0.05;
/* The lamps over the water whose light makes shafts in it that a camera in the water sees (scene/undershaft.frag), as in F.lamps, their power fading to 0 at the threshold: a lamp comes and goes without a jump.
   The rule is that of the ranges, LAMP_SEEN on the screen, but for the shafts themselves: the light that the water scatters to this eye along the beam from the lamp to it, over the darkest that the water is.
   So a weak lamp costs nothing, by day nearly every lamp drops out, and a strong one is seen from afar. An empty list — no shafts of lamps. F — the frame, of it are read v, env, P, wet, lamps, camSurfY */
function raysOf({ v, env, P, wet, lamps, camSurfY }){
  if (!waterLit || !wet || !(P.rays > 0)) return [];   /* waterLit — js/scene/programs.js: a page that draws alone has no lamps */
  /* z — depth of the eye, for this estimate not less than 2 m: right at the surface the beam to the eye has no way in the water, but a ray that looks down or aside gathers light on its own way */
  const { eye, Fw, th, asp } = v, z = Math.max(camSurfY - eye[1], 2), corner = Math.atan(th * Math.hypot(1, asp));
  /* waterCt(0.5) and beamB() of the shaders */
  const bp = env.waterBp.map((b, i) => b + env.plkBp[i]), c = bp.map((b, i) => env.waterA[i] + env.plkA[i] + WATER_BW[i] + b * (1 - 0.924)), b = bp.map(b => Math.max(b, 0.02)), was = env.lsea.map(toneJS);
  return lamps.flatMap(q => {
    if (q.wet) return [];
    /* the beam from the lamp to the eye, broken at the water: ca, ct — its cosines in the air and in the water, S — its way in the water */
    const dx = q.at[0] - eye[0], dz = q.at[2] - eye[2], h = Math.hypot(dx, dz), A = Math.max(q.at[1] - q.level, 0.01), x = bendAirJS(h, A, z);
    const la = Math.hypot(x, A), sa = x / la, ca = A / la, sw = 0.75 * sa, ct = Math.sqrt(1 - sw * sw), S = z / ct;
    const rs = (0.75 * ca - ct) / (0.75 * ca + ct), rp = (ca - 0.75 * ct) / (ca + 0.75 * ct), T = 1 - 0.5 * (rs * rs + rp * rp);
    /* light that is scattered on the beam, s metres under the surface, and comes to the eye: lampRay (common/lamps.glsl) for the points of the beam */
    const I = [0, 0, 0];
    for (let k = 0; k < 8; k++){
      const s = (k + 0.5) / 8 * S, g = h > 0.01 ? sa / (x + s * sw) : 1 / (A + 0.75 * s), E = T * g / (ct * (A / (ca * ca) + s / ct * 0.75 * ca / ct));
      for (let i = 0; i < 3; i++) I[i] += S / 8 * E * Math.exp(-env.kdT[i] * s - c[i] * (S - s));
    }
    /* beamPhase (common/underwater.glsl), at the angle between the beam and the nearest ray of the frame */
    const k = h > 0.01 ? sw / h : 0, cos = Fw[0] * dx * k + Fw[1] * ct + Fw[2] * dz * k, a = Math.max(Math.acos(Math.min(Math.max(cos, -1), 1)) - corner, 0);
    const g = Math.max(0.924 * Math.exp(-0.08 * b[1] * S), 0.6), ph = (1 - g * g) / (12.566 * Math.pow(1 + g * g - 2 * g * Math.cos(a), 1.5));
    const add = Math.max(...I.map((v, i) => toneJS(env.lsea[i] + SHAFT_SHARE * q.color[i] * q.power * q.reach * q.reach * b[i] * ph * v * P.scat * Math.min(P.rays, 1)) - was[i]));
    const seen = smooth(LAMP_SEEN, 2 * LAMP_SEEN, add);
    return seen > 0 ? [{ ...q, power: q.power * seen * q.reach * q.reach }] : [];
  });
}
