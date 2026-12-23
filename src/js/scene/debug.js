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
  const net = [0, 0, (g[0] + 1) / NODES_W, (g[1] + 1) / NODES_H], pw = sees ? 4 * objects.panel[0] + objects.tiles[0] : 1, panel = k => sees ? [k * objects.panel[0] / pw, 0, objects.panel[0] / pw, 1] : [0, 0, 1, 1], slopes = { rows: [[1.5, 0, 0, 0], [0, 1.5, 0, 0], [0, 0, 0, 0]], add: 0.5 };
  const marks = sees ? [4 * objects.panel[0] / pw, 0, objects.tiles[0] / pw, objects.tiles[1] / objects.panel[1]] : [0, 0, 1, 1];
  const list = [
    { by: ['fft-first', 'fft', 'fft-last'], name: ['waves 1000 m', 'волны 1000 м'], tex: ocean.disp1, ...dbgBoth(1, 0.8 * hs) },
    { by: 0, name: ['waves 447 m', 'волны 447 м'], tex: ocean.disp2, ...dbgBoth(1, 0.5 * hs) },
    { by: 0, name: ['waves 80 m', 'волны 80 м'], tex: ocean.disp3, ...dbgBoth(1, 0.15 * hs) },
    { by: 0, name: ['slopes 447 m', 'наклоны 447 м'], tex: ocean.nrm2, ...slopes },
    { by: ['jac'], name: ['compression', 'сжатие воды'], tex: ocean.jac, ...dbgBoth(0, 0.6) },
    { by: ['breakmask'], name: ['breaking', 'обрушение'], tex: ocean.breakMask, on: P.brk > 0, ...dbgUp(0, 1) },
    { by: ['foam'], name: ['foam', 'пена'], tex: ocean.foam, ...dbgUp(0, 1) },
    { by: 0, name: ['bubbles', 'пузыри'], tex: ocean.foam, ...dbgUp(1, 1) },
    { by: ['plume'], name: ['spray clouds', 'шлейфы брызг'], tex: ocean.plume, on: F.spray, ...dbgUp(0, 1) },
    { by: ['sprayfog', 'fogcomp'], name: ['spray, picture', 'брызги, картинка'], tex: fogFB ? fogFB.tex[0] : cloudTex, on: !!(F.spray && fogFB), ...dbgRgb(1) },
    { by: ['ripmap'], name: ['ripples', 'рябь'], arr: ripTex, tex: cloudTex, on: P.rip > 0, ...dbgRgb(1) },
    { by: ['clouds', 'skymap'], name: ['sky map', 'карта неба'], tex: skyMapTex, ...dbgRgb(0.7) },
    { by: ['floortex', 'floor'], name: ['floor: height', 'дно: высота'], tex: F.floorTex[0], on: env.bottom, ...dbgUp(0, 1) },
    { by: 0, name: ['floor: patches', 'дно: пятна'], tex: F.floorTex[1], on: env.bottom, ...dbgRgb(1) },
    { by: ['watermap'], name: ['water: turbidity, top', 'вода: муть, верх'], tex: wmTex[0], ...dbgRgb(2) },
    { by: 0, name: ['water: turbidity, low', 'вода: муть, низ'], tex: wmTex[1], ...dbgRgb(2) },
    { by: 0, name: ['water: brightness', 'вода: яркость'], tex: wmTex[3], ...dbgRgb(0.5 / Math.max(...env.lsea, 1e-6)) },
    { by: 0, name: ['water: under foam', 'вода: под пеной'], tex: wmTex[0], ...dbgUp(3, 1) },
    { by: ['nodes'], name: ['nodes: height', 'узлы: высота'], tex: nodeTex[0], part: net, ...dbgBoth(1, hs) },
    { by: 0, name: ['nodes: seen, m', 'узлы: видно, м'], tex: nodeTex[2], part: net, ...dbgUp(3, 120) },
    { by: 0, name: ['nodes: floor', 'узлы: дно'], tex: nodeTex[2], part: net, mode: 1, on: env.bottom && !F.under, ...dbgUp(2, 0.01) },
    { by: ['waterline'], name: ['waterline', 'линия воды'], tex: wlTex, on: F.nearSurf, ...dbgBoth(0, 0.5) },
    { by: ['sunmap', 'undershaft'], name: ['sun shafts', 'лучи в воде'], tex: F.shaftTex, on: F.shaftTex !== cloudTex && F.wet, ...dbgUp(0, 2) },
  ];
  if (eng) list.push(
    { by: ['objsee', 'marker'], name: ['SEEN through the water', 'ВИДНО сквозь воду'], tex: sees ? objects.packed : cloudTex, part: panel(0), mode: 3, on: !!plan, rows: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 0]],
      note: plan ? plan.looks.filter(l => l.refracted > 0).length + L(' of ', ' из ') + plan.looks.length : '' },
    { by: ['objtile', 'objpack'], name: ['refracted: marks', 'прелом.: метки'], tex: sees ? objects.packed : cloudTex, part: marks, mode: 2, on: sees && plan.looks.some(l => l.refracted > 0), rows: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 0]] },
    { by: ['mirror'], name: ['reflected: marks', 'отраж.: метки'], tex: mirrorFB ? mirrorFB.tex[0] : cloudTex, part: net, mode: 2, on: sees && !!mirrorFB && plan.looks.some(l => l.reflected > 0), rows: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 0]] },
    { by: ['picture: direct', 'objects'], name: ['objects: direct', 'предметы: прямо'], tex: plan && plan.rect ? objects.color : cloudTex, only: plan && plan.rect && plan.rect.map(v => 0.5 * v + 0.5), on: !!(plan && plan.rect), ...dbgRgb(4) },
    { by: ['picture: refracted'], name: ['objects: refracted', 'предметы: прелом.'], tex: sees ? objects.packed : cloudTex, part: panel(0), on: sees && plan.looks.some(l => l.refracted > 0), ...dbgRgb(4) },
    { by: ['picture: reflected'], name: ['objects: reflected', 'предметы: отраж.'], tex: sees ? objects.packed : cloudTex, part: panel(1), on: sees && plan.looks.some(l => l.reflected > 0), ...dbgRgb(4) });
  /* Shares of the time of the card. Pictures of one stage: the first carries the time of all, by 0 — the others. What has no picture of its own stands in one line */
  const ms = gpuClock.ms, all = ms ? Object.values(ms).reduce((a, b) => a + b, 0) : 0, taken = new Set();
  let total = '';
  if (all > 0){
    const share = names => names.reduce((a, n) => { taken.add(n); return a + (ms[n] || 0); }, 0) / all, text = v => (v > 0 && v < 0.001 ? '< 0.1' : (100 * v).toFixed(1)) + ' %';
    for (const q of list) if (q.by) q.time = (q.note ? q.note + ', ' : '') + text(share(q.by)); else if (q.by === 0) q.time = L('same stage', 'тот же этап');
    const parts = [[L('water', 'вода'), ['water', 'water, full']], [L('sky', 'небо'), ['sky']], [L('edges', 'края'), ['aa']]].map(([n, p]) => n + ' ' + text(share(p)));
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
    return { tex: { uT: q.tex, uTA: ripTex },
      uni: { uRect: [2 * (x + 0.5 * w) / W - 1, 1 - 2 * (y + 0.5 * h) / H, w / W, h / H], uPx: [w, h], uMode: GPU.i(q.mode || 0), uArr: q.arr ? 1 : 0, uPart: q.part || [0, 0, 1, 1], uOnly: q.only || [0, 0, 1, 1],
             uR: q.rows[0], uG: q.rows[1], uB: q.rows[2], uAdd: [q.add || 0, q.add || 0, q.add || 0] } };
  });
  names.push({ text: total, time: '', x: 0.006, y: 0.955 });   /* what has no picture of its own, above the frame rate */
  return { part: { name: 'debug', prog: progDebug, state: { depthMask: false }, draws }, names };
}
