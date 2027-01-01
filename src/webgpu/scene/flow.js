/* What the nearest body changes in the water around it, on the card (webgpu/shaders/scene/flow.wgsl). The water reads it through webgpu/shaders/common/wakeat.wgsl: its height goes into the mesh of the sea, its slopes and its ripples into the light */
const FLOW = gpuStruct('Flow', { home: 'vec2f', path: 'vec2f', part: 'vec2f', dt: 'f32', first: 'u32', fresh: 'u32', fore: 'f32', long: 'f32', wide: 'f32', reach: 'f32' }), FLOW_GRID = gpuStruct('Grid', { n: 'i32', from_: 'i32', size: 'f32', nextN: 'i32', nextFrom: 'i32' });
const FLOW_N = 256, FLOW_K = 8, FLOW_CELL = 0.125, FLOW_DEEPS = 4, FLOW_GRIDS = 5, FLOW_STEP = 1 / 20, FLOW_STEPS = 3;   /* columns to a side, layers, side of a column, m, depths of DEEPS, as in the shaders; grids of the pressure; the longest step, s, and the most of them in a frame */
const FLOW_TEXT = NUMBERS + NOISE + CUBIC + BREAKFIELD + WATERHEIGHT + BODIES + HULLS + FLOW_CS;
const FLOW_PASSES = ['Place', 'Wall', 'Move', 'Split', 'Coarse', 'Need', 'Red', 'Black', 'Down', 'Up', 'Push', 'Rise', 'Bends', 'Seen', 'Stream', 'Fine'];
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
    opens: at('faces', 32 * columns), press: at('pressure', 32 * columns), need: at('need', 32 * columns), stream: at('streaks', 64 * FLOW_N * FLOW_N), fine: gpuTexture('water at a body, light', 'rgba16float', { size: 4 * FLOW_N, mips: true, use: 'sample store target' }), rows: gpuBuffer('water at a body, rows', new Uint32Array(rows), 'storage'), half: at('sea, half', 72 * FLOW_DEEPS * N * N), orbit: at('sea', 72 * FLOW_DEEPS * N * N) };
}
function flowStop(){
  if (!flowNow) return;
  const old = Object.values(flowNow).flat().filter(v => v && v.id);
  gpuAfter.push(() => old.forEach(gpuDrop));   /* this frame has read them already: the camera */
  flowNow = flowBody = null; gpuThings.flowT = gpuThings.flowFineT = blank; gpuList.clearBuffer(gpuThings.flowSeen.buffer);
}
/* How large the water is that is counted, m: { fore, long, wide } — before the body, behind it, half the width at the near end (flowShape, shaders/scene/flow.wgsl). past — how fast the water goes by: the current and the waves, whose speed is about 0.7 · √Hs; the track is as long as the current draws it out in 12 s.
   Fitted to how far its waves are seen among those of the sea, at 3–60 m/s: they add 3 % to the slopes there; the last FLOW_FADE = 3 m are the edge. By wind, waves and current alone: it holds for every sea */
function flowSize(P, widest){
  const flow = Math.hypot(...currentAt(P, 0)), past = flow + 0.7 * Math.sqrt(hs);
  return { fore: widest + 1.2, long: Math.min(widest + 6 + 12 * flow, 22), wide: 2 / 3 * Math.min(widest + 2 + 6 * past, 12) };
}
/* Groups of 8 × 8 cells a side for a grid of n cells of the size cell, m, as firstOf in the shader counts them */
const flowGroups = (reach, n, cell) => Math.min(2 * Math.ceil(reach / (8 * cell)) + 1, n / 8);
/* sees — may the water be in the frame: the waves go on without it too, only their ripples wait; eye in the world; time — that of the waves, s: this water has to keep to it, however slow the frames are */
function flowRun(P, sees, eye, time){
  const far = b => Math.hypot(b.now.home[0] - eye[0], b.now.home[1] - eye[2]), near = [...bodies].filter(b => b.hull && b.now).sort((a, b) => far(a) - far(b))[0];
  if (!near || far(near) > 80){ flowStop(); return false; }
  const progs = flowLater();
  if (!progs.every(p => p.pipeline)) return false;
  const p = Object.fromEntries(FLOW_PASSES.map((n, k) => [n, progs[k]])), [halfX, halfZ] = progs.slice(FLOW_PASSES.length), f = flowNow = flowNow || flowRoom(), { home: [x, z] } = near.now;
  const went = time - f.time, fresh = flowBody !== near || flowBorn !== near.born || f.time === null || went < 0 || went > 0.5, steps = fresh ? 1 : Math.min(Math.max(Math.ceil(went / FLOW_STEP), 1), FLOW_STEPS), flows = currentAt(P, 0);
  /* it grows at once and shrinks by 1 m/s, so that nothing is cut off; the passes go 2 m farther, to clear what the trapezoid has left */
  const size = flowSize(P, near.widest), was = f.size; f.size = fresh || !was ? size : Object.fromEntries(Object.entries(size).map(([k, v]) => [k, Math.max(v, was[k] - Math.max(went, 0))]));
  const { fore, long, wide } = f.size, half = (fore + long) / 2, reach = fresh ? 99 : Math.ceil(Math.min(Math.hypot(half, 2 * wide), 15.5)) + 2;
  flowPath = fresh ? [0, 0] : flowPath.map((v, k) => v + flows[k] * went);
  f.numbers.forEach((n, k) => n.set({ home: [x - world.ox, z - world.oz], path: flowPath.map((v, j) => fresh ? 0 : v - flows[j] * went * Math.max(1 - (k + 1) / steps, 0)), part: [k, steps], dt: fresh ? 1 / 60 : went / steps, first: near.first, fresh: fresh ? 1 : 0, fore, long, wide, reach }));
  if (!(went > 0) && !fresh) return true;
  flowBody = near; flowBorn = near.born; f.time = time;
  gpuRun('sea at a body', [{ prog: halfX, bind: { h0T: simH0, rows: f.rows, orbitLine: f.half }, size: [f.rows.bytes / 8, 3 * FLOW_DEEPS, 1] }, { prog: halfZ, bind: { orbitLines: f.half, orbitOut: f.orbit }, size: [N, 9 * FLOW_DEEPS, 1] }]);
  const groups = g => flowGroups(reach, FLOW_N >> g, FLOW_CELL * 2 ** g), n0 = groups(0), all = [n0, n0, 1], each = [n0, n0, FLOW_K], last = FLOW_GRIDS - 1;
  for (let k = 0; k < steps; k++){
    const bind = { flow: f.numbers[k], flowPoses: gpuThings.poses, hullShape: near.hull, place: f.place, orbit: f.orbit, wallT: f.wall, opens: f.opens, press: f.press, need: f.need, grid: f.grids[0] };
    const to = (prog, size, more) => ({ prog, size, bind: { ...bind, ...more } }), { vel: [a, b], rise: [h, o] } = f;
    const on = (prog, g, over = g) => to(prog, [groups(over), groups(over), 1], { grid: f.grids[g] }), smooth = (g, n = 1) => Array.from({ length: n }, () => [on(p.Red, g), on(p.Black, g)]).flat(), cycle = [];
    for (let g = 0; g < last; g++) cycle.push(...smooth(g), on(p.Down, g, g + 1));
    cycle.push(...smooth(last, 6));
    for (let g = last - 1; g >= 0; g--) cycle.push(on(p.Up, g), ...smooth(g));
    gpuRun('water at a body', [to(p.Place, [1, 1, 1]), to(p.Wall, all, { riseT: h, wallOut: f.wall }), to(p.Move, each, { velT: a, riseT: h, velOut: b }), to(p.Split, all), ...f.grids.slice(0, last).map((_, k) => on(p.Coarse, k, k + 1)),
      to(p.Need, all, { velT: b, riseT: h }), ...cycle, to(p.Push, each, { velT: b, riseT: h, velOut: a }), to(p.Rise, all, { velT: a, riseT: h, riseOut: o })]);
    f.rise.reverse();
  }
  const bind = { flow: f.numbers[steps - 1], place: f.place, riseT: f.rise[0], seenOut: gpuThings.flowSeen, bendsOut: gpuThings.flowBends, streamOut: f.stream, streamIn: f.stream, fineOut: f.fine }, n1 = f.seen && !fresh ? flowGroups(reach, 4 * FLOW_N, FLOW_CELL / 4) : FLOW_N / 2, fine = [n1, n1, 1];
  gpuRun('water at a body, seen', [{ prog: p.Bends, bind, size: [4, 4, 1] }, { prog: p.Seen, bind, size: [1, 1, 1] }, ...(sees ? [{ prog: p.Stream, bind, size: fine }, { prog: p.Fine, bind, size: fine }] : [])]);
  if (sees) gpuMips(f.fine);
  f.seen = sees;
  Object.assign(gpuThings, { flowT: f.rise[0], flowFineT: f.fine });
  return true;
}
