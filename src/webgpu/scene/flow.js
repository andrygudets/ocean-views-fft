/* What the nearest body changes in the water around it, on the card (webgpu/shaders/scene/flow.wgsl, its waves in flowmap.wgsl). The water reads it through webgpu/shaders/common/wakeat.wgsl: its height goes into the mesh of the sea, its slopes and its ripples into the light, and where it has churned the water the ripples of the sea are calmed */
const FLOW = gpuStruct('Flow', { home: 'vec2f', path: 'vec2f', dt: 'f32', first: 'u32', fresh: 'u32', fore: 'f32', long: 'f32', wide: 'f32', along: 'vec2f', ripple: 'f32', widest: 'f32', stress: 'f32', eddies: 'f32', full: 'f32', lee: 'vec2f', dies: 'f32', light: 'vec2f', goes: 'vec2f', reach: 'f32' });
const FLOW_METRES = 32, FLOW_MAP = 256, FLOW_N = 128, FLOW_CELL = FLOW_METRES / FLOW_N;   /* side of the grids, m, as FLOW_SIDE in shaders/common/wakeat.wgsl; points of the map of the waves to a side: its FFT takes lines of 256; columns to a side for the calm and the ripples, and how wide one is, m */
/* What the module of a body says of its waves (wake, at core.bodies); what it leaves out is as here. size — of the water where its waves run, 1 — by flowSize; dies — how fast the waves die, 1 — by FLOW_DIES, 0 — they only fade to the edge;
   ripple — how strong the ripples of the body are, variance, 1 — as counted; far — farther from the eye there is no such water, m. What stands at 0 is not counted at all: the shaders do not have it */
const WAKE_USUAL = { size: 1, dies: 1, ripple: 3, far: 80 };
/* For a host (wakes, webgpu/api.js): on — all such waves; show — a line on the water to where they run (scene/zones.wgsl); now — the numbers of the body whose water is counted, the nearest one, to be read and set; null — there is none */
const flowSet = { on: true, show: false, now: null };
const FLOW_DIES = 0.056;   /* how fast the waves of a body die, m²/s: a wave of the number k loses this · k² of itself in a second, one of 1 m half of it in 0.3 s, one of 4 m in 5 s; by eye. By it goes the size of that water too */
const FLOW_PASSES = ['Place', 'Hull', 'MapX', 'MapZ', 'MapTurn', 'MapBack', 'Churn', 'Rise', 'Show', 'Ask', 'Bends', 'Seen', 'Fine'], FLOW_ON_MAP = ['Show', 'Ask', 'Bends', 'Seen', 'Fine'];   /* the last ones go over the points of the map: what the water reads */
/* Which programs the numbers of a body ask for */
const flowKey = w => String(+(w.ripple > 0));
const flowPrograms = new Map();   /* of every such kind that was asked for: { name of the pass: program } */
function flowLater(w){
  const key = flowKey(w), f = v => v.toFixed(5);
  if (!flowPrograms.has(key)){
    const texts = [FLOW_N, FLOW_MAP].map(n => NUMBERS + NOISE + COMPLEX + FFT + CUBIC + BREAKFIELD + WATERHEIGHT + BODIES + HULLS + EGG + `
const FLOW_N: i32 = ${n}; const FLOW_CELL: f32 = ${f(FLOW_METRES / n)}; const MAP_N: i32 = ${FLOW_MAP}; const MAP_CELL: f32 = ${f(FLOW_METRES / FLOW_MAP)}; const FLOW_OWN: bool = ${w.ripple > 0};
` + FLOW_CS + FLOWMAP_CS), made = gpuLater(() => FLOW_PASSES.map(p => gpuCompute('water at a body, ' + p, texts[+FLOW_ON_MAP.includes(p)], 'main' + p)));
    flowPrograms.set(key, () => { const all = made(); return all.every(p => p.pipeline) ? Object.fromEntries(FLOW_PASSES.map((p, k) => [p, all[k]])) : null; });
  }
  return flowPrograms.get(key)();
}
const flowSea = gpuLater(() => [gpuCompute('waves at a body x', NUMBERS + COMPLEX + SPECTRUM + FFT + WAVESX_CS, 'mainOrbit'), gpuCompute('waves at a body z', NUMBERS + COMPLEX + FFT + WAVESZ_CS, 'mainOrbit')]);
Object.assign(gpuThings, { flowSeen: gpuBuffer('water at a body, where', 56, 'storage to'), flowBends: gpuBuffer('water at a body, bends', 4 * 1024, 'storage'), flowT: blank, flowFineT: blank });
/* What the card told of the water at the body, some frames late (mainAsk); born — of which body */
const flowAsk = gpuBuffer('water at a body, asked', 16, 'storage from'), flowTell = gpuTell(flowAsk, (got, born) => { const [slope] = new Float32Array(got); if (slope >= 0) flowHeard = { slope, born }; });
/* And where the body was then, in the world: also while its waves rest */
const flowWhere = gpuBuffer('body, where', POSE_BYTES, 'to from'), flowFind = gpuTell(flowWhere, (got, { born, ox, oz }) => { const a = new Float32Array(got); flowAt = { at: [a[3] + ox, a[7], a[11] + oz], born }; });
let flowAt = null, flowHeard = null, flowNow = null, flowBody = null, flowBorn = 0, flowPath = [0, 0];
function flowRoom(w){
  const at = (label, bytes, use = '') => gpuBuffer('water at a body, ' + label, bytes, 'storage' + use), one = (label, size = FLOW_N) => gpuTexture('water at a body, ' + label, 'rgba16float', { size, use: 'sample store' }), rows = [], points = FLOW_MAP ** 2;
  cascades.forEach((c, k) => { const M = Math.min(Math.ceil(c.kmax * c.L / (2 * Math.PI)), N / 2 - 1); for (let y = 0; y < N; y++) if (y <= M || y >= N - M) rows.push(k, y); });
  return { key: flowKey(w), shown: one('shown', FLOW_MAP), map: [at('map', 8 * points, ' to'), at('map, lines 0', 20 * points), at('map, lines 1', 20 * points)], light: null, churn: [0, 1].map(k => one('turbulence ' + k)), rise: [0, 1].map(k => one('height ' + k)), numbers: gpuParams(FLOW, 'flow'), time: null, rests: false,
    place: at('place', 176), pieces: at('pieces of the hull', 16 * 1024), wet: at('pieces under the water', 4), columns: at('columns', 4 * FLOW_N * FLOW_N + 256, ' to'), every: gpuBuffer('water at a body, all columns', flowColumns(), 'storage'), count: 0, laid: '', rows: gpuBuffer('water at a body, rows', new Uint32Array(rows), 'storage'), window: at('sea, where', 48), half: at('sea, half', 12 * 8 * 32 * N), orbit: at('sea', 12 * 8 * 32 * 32) };
}
function flowStop(){
  if (!flowNow) return;
  const old = Object.values(flowNow).flat().filter(v => v && v.id);
  gpuAfter.push(() => old.forEach(gpuDrop));   /* this frame has read them already: the camera */
  flowNow = flowBody = null; gpuThings.flowT = gpuThings.flowFineT = blank; gpuList.clearBuffer(gpuThings.flowSeen.buffer);
}
/* What the wind does here. stress — its friction velocity, m/s: Cd = (0.8 + 0.065·U)·10⁻³ (Wu 1982); eddies — l·u^0.6 of the turbulence, which stays as it dies: eddies of half the radius of the body at 0.3 m/s (an estimate); full — the most variance of slopes of the ripples of the body, that of the ripples of the sea of the same lengths, 2–14 cm, in a wind of 16 m/s, where the
   measurements end; lee — half the width of the lee of the body, and how long its calm part is, m: 1.8·W / ((L/H)^0.3·(1 + 0.24·W/H)), as behind a building W wide, L long and H high (Röckle 1990) */
function flowWind(P, { widest, above: { high, wide } }){
  return { widest, stress: P.U * Math.sqrt((0.8 + 0.065 * P.U) * 1e-3), eddies: 0.5 * widest * Math.pow(0.3, 0.6), full: ripPart(ripLevels(16), RIP_CUT[2], RIP_CUT[3]), lee: high > 0 && wide > 0 ? [wide / 2, 1.8 * wide / (Math.pow(wide / high, 0.3) * (1 + 0.24 * wide / high))] : [0, 0] };
}
const CALM_WIND = 3;   /* m/s, the least wind of the page: there the egg is a circle */
/* How large the water is that is counted, m: an egg down the current (shaders/common/egg.wgsl). { fore, long, wide }: fore — radius of the small circle, which has the body in its middle: so far its waves get against the water that is carried past it; wide — radius of the large one: so far they get aside; long — from the body to the far end: so far they get with the water. heard — what the card told of the water at the body (mainAsk): slope — mean square of the slopes on a ring around it.
   Waves that run out in rings lose slope² as 1/r, and as they die (FLOW_DIES); they are seen while they add 3 % to the slopes of the sea, 0.003 + 0.00512·U. Behind the body it holds its lee too, three times the calm part: farther the wind is whole again (leeAt). The track of calmed water has no length of its own, it fades at the end of this */
function flowSize(P, { widest, lee }, w, heard){
  const sea = (1.03 ** 2 - 1) * (0.003 + 0.00512 * Math.min(P.U, 16)), flow = Math.hypot(...currentAt(P, 0)), k = w.size;
  const far = (current, least) => Math.max(heard ? flowFar(widest, heard.slope / sea, FLOW_DIES * w.dies, current) : 0, least), aside = far(0, 5 * widest);   /* from the hull at least the length of one of its waves: pressed down in less than that they would look cut off */
  const fore = Math.min(far(-flow, 5 * widest), 12), long = Math.min(far(flow, widest + Math.max(3 * lee[1], 4 * widest)), 22);
  /* without wind it is a circle; it stretches with the wind up to that in which the ripples are as rough as they get */
  const round = Math.min(aside, 15), s = Math.min(Math.max((P.U - CALM_WIND) / (16 - CALM_WIND), 0), 1), by = v => round + (v - round) * s;
  return eggOf({ fore: Math.max(k * by(fore), widest + 1.2), long: k * by(long), wide: k * round });
}
/* The same with the large circle no smaller than the small one and not before it */
function eggOf({ fore, long, wide }){ const far = Math.max(long, fore); return { fore, long: far, wide: Math.min(Math.max(wide, fore), (fore + far) / 2) }; }
/* How far the edge of the egg is, m: a copy of that of shaders/common/egg.wgsl */
function eggEdge(x, y, r, R, h){
  const b = Math.min(Math.max((r - R) / Math.max(h, 1e-3), -1), 1), a = Math.sqrt(1 - b * b), q = Math.abs(y), k = a * x - b * q;
  return k >= a * h ? R - Math.hypot(q, x - h) : k <= 0 ? r - Math.hypot(q, x) : r - a * q - b * x;
}
/* How far from a body of the radius widest its waves are seen, m, when 0.75 m from it they have s times the slope² that is still seen: slope² falls as 1/r and, on the way at the speed of their groups, by 2·dies·k² a second. They are taken twice as long as the body is wide: an estimate.
   current — the water goes past the body so fast, m/s, below 0 — against these waves: they get on slower there and die nearer to the body, or do not get on at all */
function flowFar(widest, s, dies, current){
  const r0 = widest + 0.75, k = 2 * Math.PI / (4 * widest), goes = 0.5 * Math.sqrt(G / k) + current;
  if (s <= 1 || goes <= 0.01) return r0;
  const a = 2 * dies * k * k / goes;
  let from = r0, to = r0 * s;
  for (let i = 0; i < 30; i++){ const r = (from + to) / 2; if (r0 * s / r * Math.exp(-a * (r - r0)) > 1) from = r; else to = r; }
  return from;
}
/* The map for the light (mainFine), a strip that holds the egg: { half, points } — half its length and half its width, m; points along it and across, so many that one is about 1.5 pixels wide where the strip comes nearest to the eye: fewer as the eye goes away. was — the map that stands: its points change only when it is worth it */
const LIGHT_POINTS = [64, 128, 256, 512];
function flowLight({ fore, long, wide }, [ax, az], [x, z], eye, was){
  const half = [(fore + long) / 2, wide].map(v => Math.min(v, 15.5) + FLOW_CELL), off = (long - fore) / 2, d = [eye[0] - x - off * ax, eye[2] - z - off * az];
  const away = [d[0] * ax + d[1] * az, d[1] * ax - d[0] * az].map((v, k) => Math.max(Math.abs(v) - half[k], 0)), dot = 1.5 * pixelNow * Math.max(Math.hypot(...away, eye[1]), 0.5);
  return { half, points: half.map((h, k) => { const want = 2 * h / dot, old = was && [was.w, was.h][k]; return old && want < 1.2 * old && want > 0.4 * old ? old : LIGHT_POINTS.find(v => v >= want) || LIGHT_POINTS[LIGHT_POINTS.length - 1]; }) };
}
/* The columns for the calm and the ripples: those of the egg (flowShape in the shader, by the same law) and two around it, so that what it has left is cleared; without a size — all. A column is its place from the middle one, x and z of 16 bits. They stand by squares of 8 × 8, so that a group reads what lies together; the list is filled up to a multiple of 64 with a column of the rim, where nothing is counted */
function flowColumns(size, [ax, az] = [1, 0]){
  const h = FLOW_N / 2, held = new Uint8Array(FLOW_N * FLOW_N), list = [], pack = (x, z) => ((x & 0xFFFF) | (z << 16)) >>> 0;
  let rim = 0;
  if (size){
    const { fore, long, wide } = size, most = Math.ceil(Math.min((fore + long) / 2, 15.5) / FLOW_CELL);   /* the egg lies in the circle around its middle */
    for (let z = -most; z <= most; z++) for (let x = -most; x <= most; x++){
      if (!(eggEdge((x * ax + z * az) * FLOW_CELL + (long - fore) / 2, (z * ax - x * az) * FLOW_CELL, fore, wide, long - wide) > 0 && Math.hypot(x, z) * FLOW_CELL < 15.5)) continue;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++){ const X = x + i + h, at = (z + j + h) * FLOW_N + X; if (X >= 0 && X < FLOW_N && held[at] === 0) held[at] = 1; }
      held[(z + h) * FLOW_N + x + h] = 2;
    }
  } else held.fill(2);
  for (let Z = 0; Z < FLOW_N; Z += 8) for (let X = 0; X < FLOW_N; X += 8) for (let k = 0; k < 64; k++){ const x = X + (k & 7), z = Z + (k >> 3), is = held[z * FLOW_N + x]; if (is) list.push(pack(x - h, z - h)); if (is === 1) rim = pack(x - h, z - h); }
  while (list.length % 64) list.push(rim);
  return new Uint32Array(list);
}
/* eye of the view — in the world; seen(at, R) — may the water within R metres of a place be in the frame (placeMaySee, scene/seen.js; somewhat farther, for the waves draw the water apart and the place is some frames old); time — that of the waves, s: this water has to keep to it, however slow the frames are; water(own) — the programs that draw the water with these waves, with or without the ripples of the body, null until they are built. Returns them, null — there are no such waves in this frame.
   While they are out of the frame they rest: nothing is counted, and then they go on as they were, around the body wherever it is by then. Farther than far, straight from the eye, they are taken out of the memory */
function flowRun(P, { eye }, seen, time, water){
  const far = b => Math.hypot(b.now.home[0] - eye[0], eye[1], b.now.home[1] - eye[2]), near = [...bodies].filter(b => b.hull && b.now).sort((a, b) => far(a) - far(b))[0], w = near && near.wake;
  flowSet.now = w || null;
  if (!flowSet.on || !near || far(near) > w.far){ flowStop(); return null; }
  if (flowNow && flowNow.key !== flowKey(w)) flowStop();
  const p = flowLater(w), seas = flowSea(), drawn = water(w.ripple > 0);
  if (!p || !drawn || !seas.every(p => p.pipeline)){ flowStop(); return null; }
  if (near.prog.pipeline){ gpuList.copyBufferToBuffer(gpuThings.poses.buffer, POSE_BYTES * near.first, flowWhere.buffer, 0, POSE_BYTES); flowFind.ask({ born: near.born, ox: world.ox, oz: world.oz }); }
  if (flowAt && flowAt.born === near.born && !seen(flowAt.at, flowNow && flowNow.size ? Math.max(flowNow.size.fore, flowNow.size.long) : 15.5)){
    if (flowNow){ if (!flowNow.rests) gpuList.clearBuffer(gpuThings.flowSeen.buffer); flowNow.rests = true; if (flowNow.time !== null) flowNow.time = time; }
    return null;
  }
  const [halfX, halfZ] = seas, f = flowNow = flowNow || flowRoom(w), { home: [x, z] } = near.now;
  const went = time - f.time, fresh = flowBody !== near || flowBorn !== near.born || f.time === null || went < 0 || went > 0.5, woke = f.rests && !fresh, flows = currentAt(P, 0);
  /* it grows by 3 m/s, faster than these waves run, and shrinks by 0.3 m/s, slower than the waves of the last seconds leave it, so that they are not cut off */
  const wind = flowWind(P, near), size = flowSize(P, wind, w, flowHeard && flowHeard.born === near.born && !fresh ? flowHeard : null), was = f.size; f.size = fresh || !was ? size : Object.fromEntries(Object.entries(size).map(([k, v]) => [k, Math.min(Math.max(v, was[k] - 0.3 * Math.max(went, 0)), was[k] + 3 * Math.max(went, 0))]));
  const drawnAs = f.drawnAs = eggOf(Object.fromEntries(Object.entries(f.size).map(([k, v]) => [k, Math.ceil(v * 10 - 1e-6) / 10]))), { fore, long, wide } = drawnAs;
  /* it turns after the current, slowly */
  const flow = Math.hypot(...flows), turn = (f.along && !fresh ? Math.atan2(f.along[1], f.along[0]) : flow > 0.02 ? Math.atan2(flows[1], flows[0]) : 0), off = flow > 0.02 ? Math.atan2(flows[1], flows[0]) - turn : 0;
  const most = 0.3 * Math.max(went, 0), now = turn + (fresh ? 0 : Math.min(Math.max(Math.atan2(Math.sin(off), Math.cos(off)), -most), most)), step = Math.round(now * 50) / 50, along = [Math.cos(step), Math.sin(step)]; f.along = [Math.cos(now), Math.sin(now)];   /* the egg goes by steps of 0.1 m and 0.02: its columns are listed anew only then */
  const { half: strip, points } = flowLight(drawnAs, along, [x, z], eye, f.light);
  if (!f.light || f.light.w !== points[0] || f.light.h !== points[1]){ const old = f.light; f.light = gpuTexture('water at a body, light', 'rgba16float', { size: points, mips: true, use: 'sample store target' }); if (old) gpuAfter.push(() => gpuDrop(old)); }
  const reach = fresh ? 99 : Math.min((fore + long) / 2, 15.5) + 2, shows = reach > 15 ? FLOW_MAP / 8 : 2 * reach + 1;   /* what is shown, and 2 m around it, to clear what the egg has left; in groups of 8 points, 1 m each */
  const laid = [fore, long, wide, step].join();
  if (laid !== f.laid){ const list = flowColumns(drawnAs, along); f.laid = laid; f.count = list.length; device.queue.writeBuffer(f.columns.buffer, 0, list); }
  flowPath = fresh ? [0, 0] : flowPath.map((v, k) => v + flows[k] * went);
  f.numbers.set({ home: [x - world.ox, z - world.oz], path: flowPath, dt: fresh ? 1 / 60 : went, first: near.first, fresh: fresh ? 1 : woke ? 2 : 0, fore, long, wide, along, ripple: w.ripple, ...wind, dies: FLOW_DIES * w.dies, light: strip, goes: flows, reach });
  const all = { flow: f.numbers, flowPoses: gpuThings.poses, hullShape: near.hull, place: f.place, orbit: f.orbit, orbitAt: f.window, pieces: f.pieces, wetPieces: f.wet, mapNow: f.map[0], mapA: f.map[1], mapB: f.map[2], columns: fresh ? f.every : f.columns }, on = (prog, size, more) => ({ prog, size, bind: { ...all, ...more } });
  if (fresh) gpuList.clearBuffer(f.map[0].buffer);
  if (went > 0 || fresh){   /* on pause the water stands, but the eye goes on, and the map for the light with it */
    flowBody = near; flowBorn = near.born; f.time = time;
    const [h, o] = f.rise, [c, d] = f.churn, lines = [FLOW_MAP, 1, 1], egg = [(fresh ? FLOW_N * FLOW_N : f.count) / 64, 1, 1];
    gpuRun('sea at a body', [on(p.Place, [1, 1, 1]), { prog: halfX, bind: { h0T: simH0, rows: f.rows, orbitWin: f.window, orbitLine: f.half }, size: [f.rows.bytes / 8, 2, 1] }, { prog: halfZ, bind: { orbitLines: f.half, orbitWin: f.window, orbitOut: f.orbit }, size: [32, 6, 1] }]);
    gpuRun('water at a body', [on(p.Hull, [16, 1, 1]), ...(fresh ? [] : [on(p.MapX, lines), on(p.MapZ, lines), on(p.MapTurn, lines), on(p.MapBack, lines)]), on(p.Churn, egg, { riseT: h, churnT: c, churnOut: d }), on(p.Rise, egg, { riseT: h, churnT: c, riseOut: o }), on(p.Show, [Math.ceil(shows), Math.ceil(shows), 1], { riseT: o, shownOut: f.shown })]);
    f.rise.reverse(); f.churn.reverse();
  } else if (woke) gpuRun('place of a body', [on(p.Place, [1, 1, 1])]);   /* on pause too they stand around it */
  f.rests = false;
  /* what the water reads */
  const { shown } = f, read = { riseT: shown, churnT: f.churn[0], askOut: flowAsk, seenOut: gpuThings.flowSeen, bendsOut: gpuThings.flowBends, fineOut: f.light };
  gpuRun('water at a body, seen', [on(p.Bends, [FLOW_MAP / 64, FLOW_MAP / 64, 1], read), on(p.Seen, [1, 1, 1], read), on(p.Ask, [1, 1, 1], read), on(p.Fine, [points[0] / 8, points[1] / 8, 1], read)]);
  flowTell.ask(near.born);
  gpuMips(f.light);
  Object.assign(gpuThings, { flowT: shown, flowFineT: f.light });
  return drawn;
}
