/* What the nearest body changes in the water around it, on the card (webgpu/shaders/scene/flow.wgsl). The water reads it through webgpu/shaders/common/wakeat.wgsl: its height goes into the mesh of the sea, its slopes and its ripples into the light */
const FLOW = gpuStruct('Flow', { home: 'vec2f', path: 'vec2f', part: 'vec2f', dt: 'f32', first: 'u32', fresh: 'u32', fore: 'f32', long: 'f32', wide: 'f32', reach: 'f32', fine: 'i32', streak: 'f32', small: 'f32', along: 'vec2f' }), FLOW_GRID = gpuStruct('Grid', { n: 'i32', from_: 'i32', size: 'f32', nextN: 'i32', nextFrom: 'i32' });
const FLOW_N = 256, FLOW_K = 4, FLOW_CELL = 0.125, FLOW_WALL = 9, FLOW_GRIDS = 5, FLOW_STEP = 1 / 20, FLOW_STEPS = 3;   /* columns to a side, layers, side of a column, m, groups a side around the body where its hull is looked for, as in the shader; grids of the pressure; the longest step, s, and the most of them in a frame */
const FLOW_TEXT = NUMBERS + NOISE + CUBIC + BREAKFIELD + WATERHEIGHT + BODIES + HULLS + FLOW_CS;
const FLOW_PASSES = ['Place', 'Wall', 'Move', 'Split', 'Coarse', 'Need', 'Red', 'Black', 'Down', 'Up', 'Deep', 'Push', 'Rise', 'Bends', 'Seen', 'Stream', 'Fine'];
const flowLater = gpuLater(() => [...FLOW_PASSES.map(n => gpuCompute('water at a body, ' + n, FLOW_TEXT, 'main' + n)),
  gpuCompute('waves at a body x', NUMBERS + COMPLEX + SPECTRUM + FFT + WAVESX_CS, 'mainOrbit'), gpuCompute('waves at a body z', NUMBERS + COMPLEX + FFT + WAVESZ_CS, 'mainOrbit')]);
Object.assign(gpuThings, { flowSeen: gpuBuffer('water at a body, where', 32, 'storage to'), flowBends: gpuBuffer('water at a body, bends', 8 * 1024, 'storage'), flowT: blank, flowFineT: blank });
let flowNow = null, flowBody = null, flowBorn = 0, flowPath = [0, 0];
function flowRoom(){
  const at = (label, bytes) => gpuBuffer('water at a body, ' + label, bytes, 'storage'), rows = [], grids = [];
  cascades.forEach((c, k) => { const M = Math.min(Math.ceil(c.kmax * c.L / (2 * Math.PI)), N / 2 - 1); for (let y = 0; y < N; y++) if (y <= M || y >= N - M) rows.push(k, y); });
  let columns = 0;
  for (let k = 0; k < FLOW_GRIDS; k++){ const n = FLOW_N >> k, g = gpuParams(FLOW_GRID, 'grid ' + k); g.set({ n, from_: columns, size: FLOW_CELL * 2 ** k, nextN: n / 2, nextFrom: columns + n * n }); g.side = n; grids.push(g); columns += n * n; }
  const layers = label => gpuTexture('water at a body, ' + label, 'rgba16float', { size: FLOW_N, layers: FLOW_K, use: 'sample store' });
  return { numbers: Array.from({ length: FLOW_STEPS }, () => gpuParams(FLOW, 'flow')), grids, time: null, place: at('place', 176), wall: layers('hull'), vel: [layers('velocity 0'), layers('velocity 1')], rise: [0, 1].map(k => gpuTexture('water at a body, height ' + k, 'rgba16float', { size: FLOW_N, use: 'sample store' })),
    opens: at('faces', 16 * columns), press: at('pressure', 8 * columns), need: at('need', 8 * columns), light: null, tiles: gpuBuffer('water at a body, pieces', 8 * 1024, 'storage to'), every: gpuBuffer('water at a body, all pieces', new Int32Array(flowTiles()), 'storage'), count: 0, laid: '', rows: gpuBuffer('water at a body, rows', new Uint32Array(rows), 'storage'), window: at('sea, where', 48), half: at('sea, half', 18 * 8 * 32 * N), orbit: at('sea', 18 * 8 * 32 * 32) };
}
function flowStop(){
  if (!flowNow) return;
  const old = [...Object.values(flowNow), ...Object.values(flowNow.light || {})].flat().filter(v => v && v.id);
  gpuAfter.push(() => old.forEach(gpuDrop));   /* this frame has read them already: the camera */
  flowNow = flowBody = null; gpuThings.flowT = gpuThings.flowFineT = blank; gpuList.clearBuffer(gpuThings.flowSeen.buffer);
}
/* How large the water is that is counted, m: { fore, long, wide } — before the body, behind it, half the width at the near end (flowShape, shaders/scene/flow.wgsl). past — how fast the water goes by: the current and the waves, whose speed is about 0.7 · √Hs; the track is as long as the current draws it out in 12 s.
   Fitted to how far its waves are seen among those of the sea, at 3–60 m/s: they add 3 % to the slopes there; the last FLOW_FADE = 3 m are the edge. By wind, waves and current alone: it holds for every sea */
function flowSize(P, widest){
  const flow = Math.hypot(...currentAt(P, 0)), past = flow + 0.7 * Math.sqrt(hs);
  return { fore: widest + 1.2, long: Math.min(widest + 6 + 12 * flow, 22), wide: 2 / 3 * Math.min(widest + 2 + 6 * past, 12) };
}
/* The pieces of 1 m that the trapezoid may touch, [x, z, …] from the piece of its middle; without a size — all of the grid. Where in its piece the middle lies is known to the card alone, so a piece stands for 2 × 2 m here; and half a metre more, to clear what the trapezoid has left in the last two steps */
function flowTiles(size, [ax, az] = [1, 0]){
  const list = [];
  for (let z = -FLOW_N / 16; z < FLOW_N / 16; z++) for (let x = -FLOW_N / 16; x < FLOW_N / 16; x++){
    if (size){
      const { fore, long, wide } = size, half = (fore + long) / 2, s = x * ax + z * az, n = Math.abs(x * az - z * ax), more = Math.abs(ax) + Math.abs(az) + 0.5;
      if (Math.abs(s) > half + more || n > wide * (1.5 + Math.min(s + more, half) / (2 * half)) + more || Math.hypot(x, z) > 15.5 + 2) continue;
    }
    list.push(x, z);
  }
  return list;
}
/* Groups of 8 × 8 cells a side for a grid of n cells of the size cell, m, as firstOf in the shader counts them */
const flowGroups = (reach, n, cell) => Math.min(2 * Math.ceil(reach / (8 * cell)) + 1, n / 8);
/* The light of this water: fine — so many points to a side of a column, 4 (3 cm), 2 or 1; streak, small — what is shown of the streaks and of the smaller ripples: both are gone before the points get too coarse for them. near — how large a pixel is on the water there, m, the mean of across and along;
   a point may be as large as FLOW_PIXELS of them. was — fine until now: it is left only when it is 15 % off, or a camera on a limit would change it all the time */
const FLOW_PIXELS = 1.5;
function flowLight(pixel, was){
  const a = FLOW_PIXELS * pixel, fits = k => [4, 2, 1].find(n => n === 1 || FLOW_CELL / n * 2 > a * k), fade = end => Math.min(Math.max(2 - 2 * a / end, 0), 1);
  const fine = was && (fits(1.15) === was || fits(1 / 1.15) === was) ? was : fits(1);
  return { fine, streak: fine === 4 ? fade(FLOW_CELL / 2) : 0, small: fine > 1 ? fade(FLOW_CELL) : 0 };
}
/* sees — may the water be in the frame: the waves go on without it too, only their ripples wait; eye in the world; pixAng — angle of a pixel; time — that of the waves, s: this water has to keep to it, however slow the frames are */
function flowRun(P, sees, eye, time, pixAng){
  const far = b => Math.hypot(b.now.home[0] - eye[0], b.now.home[1] - eye[2]), near = [...bodies].filter(b => b.hull && b.now).sort((a, b) => far(a) - far(b))[0];
  if (!near || far(near) > 80){ flowStop(); return false; }
  const progs = flowLater();
  if (!progs.every(p => p.pipeline)) return false;
  const p = Object.fromEntries(FLOW_PASSES.map((n, k) => [n, progs[k]])), [halfX, halfZ] = progs.slice(FLOW_PASSES.length), f = flowNow = flowNow || flowRoom(), { home: [x, z] } = near.now;
  const went = time - f.time, fresh = flowBody !== near || flowBorn !== near.born || f.time === null || went < 0 || went > 0.5, steps = fresh ? 1 : Math.min(Math.max(Math.ceil(went / FLOW_STEP), 1), FLOW_STEPS), flows = currentAt(P, 0);
  /* it grows at once and shrinks by 1 m/s, so that nothing is cut off; the passes go 2 m farther, to clear what the trapezoid has left */
  const size = flowSize(P, near.widest), was = f.size; f.size = fresh || !was ? size : Object.fromEntries(Object.entries(size).map(([k, v]) => [k, Math.max(v, was[k] - Math.max(went, 0))]));
  const { fore, long, wide } = f.size, half = (fore + long) / 2, reach = fresh ? 99 : Math.ceil(Math.min(Math.hypot(half, 2 * wide), 15.5)) + 2;
  const way = Math.max(Math.hypot(far(near), eye[1]) - 5, 3), { fine, streak, small } = flowLight(pixAng * way * Math.sqrt(way / Math.min(Math.max(Math.abs(eye[1]), 1), way)), f.light && f.light.n);
  if (!f.light || f.light.n !== fine){
    const old = f.light; if (old) gpuAfter.push(() => { gpuDrop(old.fine); if (old.stream) gpuDrop(old.stream); });
    f.light = { n: fine, fine: gpuTexture('water at a body, light', 'rgba16float', { size: fine * FLOW_N, mips: true, use: 'sample store target' }), stream: fine === 4 ? gpuBuffer('water at a body, streaks', 64 * FLOW_N * FLOW_N, 'storage') : null }; f.seen = false;
  }
  /* it turns after the current, slowly */
  const flow = Math.hypot(...flows), turn = (f.along && !fresh ? Math.atan2(f.along[1], f.along[0]) : flow > 0.02 ? Math.atan2(flows[1], flows[0]) : 0), off = flow > 0.02 ? Math.atan2(flows[1], flows[0]) - turn : 0;
  const most = 0.3 * Math.max(went, 0), now = turn + (fresh ? 0 : Math.min(Math.max(Math.atan2(Math.sin(off), Math.cos(off)), -most), most)); f.along = [Math.cos(now), Math.sin(now)];
  const laid = [fore, long, wide, now].map(v => v.toFixed(2)).join();
  if (laid !== f.laid){ const list = flowTiles(f.size, f.along); f.laid = laid; f.count = list.length / 2; device.queue.writeBuffer(f.tiles.buffer, 0, new Int32Array(list)); }
  flowPath = fresh ? [0, 0] : flowPath.map((v, k) => v + flows[k] * went);
  f.numbers.forEach((n, k) => n.set({ home: [x - world.ox, z - world.oz], path: flowPath.map((v, j) => fresh ? 0 : v - flows[j] * went * Math.max(1 - (k + 1) / steps, 0)), part: [k, steps], dt: fresh ? 1 / 60 : went / steps, first: near.first, fresh: fresh ? 1 : 0, fore, long, wide, reach, fine, streak, small, along: f.along }));
  if (!(went > 0) && !fresh) return true;
  flowBody = near; flowBorn = near.born; f.time = time;
  const place = k => ({ prog: p.Place, bind: { flow: f.numbers[k], flowPoses: gpuThings.poses, place: f.place, orbitAt: f.window }, size: [1, 1, 1] });
  gpuRun('sea at a body', [place(0), { prog: halfX, bind: { h0T: simH0, rows: f.rows, orbitWin: f.window, orbitLine: f.half }, size: [f.rows.bytes / 8, 6, 1] }, { prog: halfZ, bind: { orbitLines: f.half, orbitWin: f.window, orbitOut: f.orbit }, size: [32, 18, 1] }]);
  const groups = g => flowGroups(reach, FLOW_N >> g, FLOW_CELL * 2 ** g), tiles = fresh ? f.every : f.tiles, n0 = fresh ? 1024 : f.count, all = [n0, 1, 1], each = [n0, 1, FLOW_K], last = FLOW_GRIDS - 2, wall = fresh ? FLOW_N / 8 : FLOW_WALL;
  for (let k = 0; k < steps; k++){
    const bind = { flow: f.numbers[k], flowPoses: gpuThings.poses, hullShape: near.hull, place: f.place, tiles, orbit: f.orbit, orbitAt: f.window, wallT: f.wall, opens: f.opens, press: f.press, need: f.need, grid: f.grids[0] };
    const to = (prog, size, more) => ({ prog, size, bind: { ...bind, ...more } }), { vel: [a, b], rise: [h, o] } = f;
    const on = (prog, g, over = g) => to(prog, over ? [groups(over), groups(over), 1] : all, { grid: f.grids[g] }), smooth = g => [on(p.Red, g), on(p.Black, g)], cycle = [];
    for (let g = 0; g < last; g++) cycle.push(...smooth(g), on(p.Down, g, g + 1));
    cycle.push(to(p.Deep, [1, 1, 1], { grid: f.grids[last], gridNext: f.grids[last + 1] }));
    for (let g = last - 1; g >= 0; g--) cycle.push(on(p.Up, g), ...smooth(g));
    gpuRun('water at a body', [...(k ? [place(k)] : []), to(p.Wall, [wall, wall, 1], { riseT: h, wallOut: f.wall }), to(p.Move, each, { velT: a, riseT: h, velOut: b }), to(p.Split, all), ...f.grids.slice(0, last + 1).map((_, k) => on(p.Coarse, k, k + 1)),
      to(p.Need, all, { velT: b, riseT: h }), ...cycle, to(p.Push, all, { velT: b, riseT: h, velOut: a }), to(p.Rise, all, { velT: a, riseT: h, riseOut: o })]);
    f.rise.reverse();
  }
  const bind = { flow: f.numbers[steps - 1], place: f.place, riseT: f.rise[0], seenOut: gpuThings.flowSeen, bendsOut: gpuThings.flowBends, streamOut: f.light.stream || f.need, streamIn: f.light.stream || f.need, fineOut: f.light.fine }, part = f.seen && !fresh, spots = [part ? f.count : 1024, fine * fine, 1]; bind.tiles = part ? f.tiles : f.every;
  gpuRun('water at a body, seen', [{ prog: p.Bends, bind, size: [4, 4, 1] }, { prog: p.Seen, bind, size: [1, 1, 1] }, ...(sees ? [...(streak > 0 ? [{ prog: p.Stream, bind, size: spots }] : []), { prog: p.Fine, bind, size: spots }] : [])]);
  if (sees) gpuMips(f.light.fine);
  f.seen = sees;
  Object.assign(gpuThings, { flowT: f.rise[0], flowFineT: f.light.fine });
  return true;
}
