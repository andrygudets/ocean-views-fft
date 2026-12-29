/* Debug view: the working textures of the frame in rectangles over the right half of the finished picture, four columns (two in a narrow window), each
   texture stretched whole over its rectangle. What was not counted in this frame is not shown. The host writes the names (they are text) and draws the part itself, or takes debugDraw */
let progDebug = null;
const DBG_GREY = i => [0, 1, 2].map(() => [0, 1, 2, 3].map(k => k === i ? 1 : 0)), DBG_RGB = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]];
/* rows of colours and their shift for: component i from 0 to top; component i from −top to top; the colours themselves by a gain */
const dbgUp = (i, top) => ({ rows: DBG_GREY(i).map(r => r.map(v => v / top)) }), dbgBoth = (i, top) => ({ rows: DBG_GREY(i).map(r => r.map(v => 0.5 * v / top)), add: 0.5 });
const dbgRgb = k => ({ rows: DBG_RGB.map(r => r.map(v => v * k)) });

/* List of the pictures: name [en, ru], tex, on — counted in this frame, and how to show it. objects — of the host, as for sceneParts */
function debugList(F, objects){
  const { P, env } = F, hs = ocean.hs + 0.2, eng = !!host.engine, plan = objects && objects.plan, sees = !!(plan && plan.water), g = F.fan.uGrid;
  const floor = F.uni.uBottom > 0;   /* the passes of this frame look for the floor: not if there is none or it is too deep to be noticed (floorLost, js/scene/render.js) */
  const net = [0, 0, (g[0] + 1) / nodeFB.w, (g[1] + 1) / nodeFB.h], panel = k => sees ? [k / 3, 0, 1 / 3, 1] : [0, 0, 1, 1], slopes = { rows: [[1.5, 0, 0, 0], [0, 1.5, 0, 0], [0, 0, 0, 0]], add: 0.5 };
  const list = [
    { by: ['fft-first', 'fft', 'fft-last'], name: ['waves longer than 25 m: height', 'волны длиннее 25 м: высота'], tex: ocean.disp1, ...dbgBoth(1, 0.8 * hs) },
    { by: 0, name: ['waves 7–25 m: height', 'волны 7–25 м: высота'], tex: ocean.disp2, ...dbgBoth(1, 0.5 * hs) },
    { by: 0, name: ['waves shorter than 7 m: height', 'волны короче 7 м: высота'], tex: ocean.disp3, ...dbgBoth(1, 0.15 * hs) },
    { by: 0, name: ['waves 7–25 m: slope', 'волны 7–25 м: наклон'], arr: ocean.waves, layer: 1, tex: cloudTex, ...slopes },
    { by: ['jac'], name: ['water squeezed by the waves', 'сжатие воды волнами'], tex: ocean.jac, ...dbgBoth(0, 0.6) },
    { by: 0, name: ['where the crests break', 'где рушатся гребни'], tex: ocean.jac, on: P.brk > 0, ...dbgUp(3, 1) },
    { by: ['foam'], name: ['foam on the water', 'пена на воде'], tex: ocean.foam, ...dbgUp(0, 1) },
    { by: 0, name: ['bubbles under the water', 'пузыри под водой'], tex: ocean.foam, ...dbgUp(1, 1) },
    { by: ['plume'], name: ['spray over the sea, from above', 'брызги над морем, сверху'], tex: ocean.plume, on: F.spray, ...dbgUp(0, 1) },
    { by: ['sprayfog', 'fogcomp'], name: ['spray in the frame', 'брызги в кадре'], tex: fogFB ? fogFB.tex[0] : cloudTex, on: !!(F.spray && fogFB), ...dbgRgb(1) },
    { by: ['ripmap'], name: ['ripples: slope', 'мелкая рябь: наклон'], arr: ripTex, tex: cloudTex, on: true, ...dbgRgb(1) },
    { by: ['clouds', 'skymap'], name: ['sky for the reflections', 'небо для отражений'], tex: skyMapTex, ...dbgRgb(0.7) },
    { by: ['floortex', 'floor'], name: ['floor: relief', 'дно: рельеф'], arr: F.floorTex[0], tex: cloudTex, on: floor, ...dbgUp(0, 1) },
    { by: 0, name: ['floor: pattern', 'дно: рисунок'], tex: F.floorTex[1], on: floor, ...dbgRgb(1) },
    { by: ['watermap'], name: ['turbidity near the surface', 'муть у поверхности'], tex: wmRead.uWmU, on: F.waterMap.on, ...dbgRgb(2) },
    { by: 0, name: ['turbidity in the depth', 'муть в глубине'], tex: wmRead.uWmD, on: F.waterMap.on, ...dbgRgb(2) },
    { by: 0, name: ['colour of the water itself', 'собственный цвет воды'], tex: wmRead.uWmL, on: F.waterMap.on, ...dbgRgb(0.5 / Math.max(...env.lsea, 1e-6)) },
    { by: 0, name: ['water hidden by foam and bubbles', 'вода, закрытая пеной и пузырями'], tex: wmRead.uWmU, on: F.waterMap.on, ...dbgUp(3, 1) },
    { by: ['nodes'], name: ['mesh of the water: height', 'сетка воды: высота'], tex: nodeTex[0], part: net, ...dbgBoth(1, hs) },
    { by: 0, name: ['is the floor seen (green: its pattern, yellow: only its tone, red: no)', 'видно ли дно (зелёное: рисунок, жёлтое: только тон, красное: нет)'], tex: nodeTex[2], part: net, mode: 1, on: floor && !F.under, ...dbgUp(2, 1) },
    { by: ['waterline'], name: ['lens over or under the water', 'объектив над водой или под ней'], tex: wlTex, on: F.nearSurf, ...dbgBoth(0, 0.5) },
    { by: ['sunmap', 'undershaft'], name: ['shafts of light in the water', 'лучи света в воде'], tex: F.shaftTex, on: F.shaftTex !== cloudTex && F.wet, ...dbgUp(0, 2) },
  ];
  if (eng) list.push(
    { by: ['objsee'], name: ['objects noticeable through the water', 'предметы, заметные сквозь воду'], tex: sees ? objects.packed : cloudTex, part: panel(0), mode: 3, on: !!plan, rows: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 0]],
      note: plan ? plan.looks.filter(l => l.refracted > 0).length + L(' of ', ' из ') + plan.looks.length + (F.sieve ? L(', boxes dropped before: ', ', отсеяно заранее коробок: ') + F.sieve.dropped : '') : '' },   /* a box may hold a whole object or a group (objectNear, js/scene/objects.js) */
    { by: ['mirror'], name: ['where to look for objects in the water', 'где искать предметы в воде'], tex: mirrorFB ? mirrorFB.tex[0] : cloudTex, part: net, mode: 2, on: sees && !!mirrorFB && plan.looks.some(l => l.refracted > 0), rows: [[0, 0, 1, 0], [0, 0, 0, 1], [0, 0, 0, 0]] },
    { by: 0, name: ['where to look for reflections', 'где искать отражения предметов'], tex: mirrorFB ? mirrorFB.tex[0] : cloudTex, part: net, mode: 2, on: sees && !!mirrorFB && plan.looks.some(l => l.reflected > 0), rows: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 0]] },
    { by: ['picture: direct', 'objects'], name: ['objects seen directly', 'предметы, видимые напрямую'], tex: plan && plan.rect ? objects.color : cloudTex, only: plan && plan.rect && plan.rect.map(v => 0.5 * v + 0.5), on: !!(plan && plan.rect), ...dbgRgb(4) },
    { by: ['picture: refracted', 'objpack'], name: ['objects through the water', 'предметы сквозь воду'], tex: sees ? objects.packed : cloudTex, part: panel(0), on: sees && plan.looks.some(l => l.refracted > 0), ...dbgRgb(4) },
    { by: ['picture: reflected'], name: ['reflections of objects', 'отражения предметов'], tex: sees ? objects.packed : cloudTex, part: panel(1), on: sees && plan.looks.some(l => l.reflected > 0), ...dbgRgb(4) });
  /* Shares of the time of the card. Pictures of one stage: the first carries the time of all, by 0 — the others. What has no picture of its own stands in one line */
  const ms = gpuClock.ms, all = ms ? Object.values(ms).reduce((a, b) => a + b, 0) : 0, taken = new Set();
  let total = '';
  if (all > 0){
    const share = names => names.reduce((a, n) => { taken.add(n); return a + (ms[n] || 0); }, 0) / all, text = v => (v > 0 && v < 0.001 ? '< 0.1' : (100 * v).toFixed(1)) + ' %';
    for (const q of list) if (q.by) q.time = (q.note ? q.note + ', ' : '') + text(share(q.by)); else if (q.by === 0) q.time = L('counted with the previous one', 'считается вместе с предыдущей');
    const parts = [[L('water', 'вода'), ['water', 'water, plankton', 'water, full', 'water: place', 'water: nodes']], [L('sky', 'небо'), ['sky']], [L('edge smoothing', 'сглаживание краёв'), ['aa']]].map(([n, p]) => n + ' ' + text(share(p)));
    total = L('graphics card ', 'видеокарта ') + all.toFixed(1) + L(' ms', ' мс') + ': ' + [...parts, L('other', 'прочее') + ' ' + text(Math.max(1 - [...taken].reduce((a, n) => a + (ms[n] || 0), 0) / all, 0))].join(', ');
  } else total = ms ? '' : L('no timer of the graphics card', 'нет таймера видеокарты');
  return { list: list.filter(q => q.on === undefined || q.on), total };   /* what was not counted in this frame is not shown */
}

/* Places of n pictures in the frame W × H, pixels from the top left corner: [{ x, y, w, h }]. big — number of the one that takes the whole width of the columns, above the others, −1 — none;
   the others then get smaller and stand in more columns */
function debugPlaces(n, W, H, big){
  const cols = W > 1.2 * H ? 4 : 2, h = Math.floor(H / Math.ceil(n / cols)), w = Math.floor(Math.min(1.5 * h, 0.5 * W / cols)), all = cols * w, left = W - all;
  const net = (count, cols, w, h, top) => Array.from({ length: count }, (_, i) => ({ x: left + (i % cols) * w, y: top + Math.floor(i / cols) * h, w, h }));
  if (big < 0) return net(n, cols, w, h, 0);
  const top = Math.floor(all / 1.5);
  let c = cols;
  while (c < n && Math.ceil((n - 1) / c) * Math.floor(all / c / 1.5) > H - top) c++;
  const out = net(n - 1, c, Math.floor(all / c), Math.floor(all / c / 1.5), top);
  out.splice(big, 0, { x: left, y: 0, w: all, h: top });
  return out;
}

/* The part of the frame (as those of js/scene/render.js) and the names with their places, in shares of the frame from the top left corner: [{ text, time — share of the
   time of the graphics card, x, y, w, h, id }]. P.debugBig — id of the enlarged picture, '' — none */
function debugPart(F, objects){
  if (!progDebug) progDebug = program('debug', DEBUG_VS, DEBUG_FS);
  const { W, H } = F.v, { list, total } = debugList(F, objects), places = debugPlaces(list.length, W, H, list.findIndex(q => q.name[0] === F.P.debugBig)), names = [];
  const draws = list.map((q, i) => {
    const { x, y, w, h } = places[i];
    names.push({ text: L(...q.name), time: q.time || '', x: x / W, y: y / H, w: w / W, h: h / H, id: q.name[0] });
    return { tex: { uT: q.tex, uTA: q.arr || ripTex },
      uni: { uRect: [2 * (x + 0.5 * w) / W - 1, 1 - 2 * (y + 0.5 * h) / H, w / W, h / H], uPx: [w, h], uMode: GPU.i(q.mode || 0), uArr: q.arr ? 1 + (q.layer || 0) : 0, uPart: q.part || [0, 0, 1, 1], uOnly: q.only || [0, 0, 1, 1],
             uR: q.rows[0], uG: q.rows[1], uB: q.rows[2], uAdd: [q.add || 0, q.add || 0, q.add || 0] } };
  });
  /* the limits of sight that the nodes take (js/scene/sight.js, scene/nodes.frag), one line above the total; while no floor is looked for there are none */
  const far = v => v.toFixed(1) + L(' m', ' м');
  if (F.uni.uBottom && !F.under) names.push({ text: L('the floor is seen from above: its pattern to a depth of ', 'дно видно сверху: рисунок до глубины ') + far(F.sight.mean.pattern.z) + L(', its tone to ', ', тон до ') + far(Math.max(F.sight.mean.even.z, F.sight.mean.tint.z)), time: '', x: 0.006, y: 0.915 });
  /* the sieve has left nothing to look for: then there is no picture of the objects with this number either */
  if (!(objects && objects.plan) && F.sieve && F.sieve.dropped) names.push({ text: L('no objects to look for in the water, boxes dropped before: ', 'предметов в воде искать не надо, отсеяно заранее коробок: ') + F.sieve.dropped, time: '', x: 0.006, y: 0.875 });
  names.push({ text: total, time: '', x: 0.006, y: 0.955 });   /* what has no picture of its own, above the frame rate */
  return { part: { name: 'debug', prog: progDebug, state: { depthMask: false }, draws }, names };
}
