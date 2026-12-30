/* Heights of the water or of the floor at many points at once: for ships, buoys, anything that floats or stands on the floor. Whoever needs them makes a probe
   (waterProbe, floorProbe); once a frame the points of all the probes go to the graphics card together, one readback for all of them, without stopping it; the answer
   comes 1–3 frames after the question. */
const HEIGHTS_N = 64;   /* points of one pass; same as in boat/heights.frag, boat/floors.frag */
/* The two kinds of questions. make — builds the program, with the first who asks; pass(P) — textures and uniforms of the pass, without the points; ready(P) — may the probes ask in
   this frame; always — they ask in every frame, otherwise once after every at(). Of probesAsk: probes; rows — the room, passes of one question; fb, back, raw,
   pts — target, readback, its numbers, the points; asked — whom the question on its way is from; time — when it was asked */
const heightKinds = {
  /* The water */
  water: { probes: new Set(), rows: 0, asked: [], always: true,
    make: () => program('heights', FS_VS, HEIGHTS_FS),
    ready: () => true,
    pass: P => ({ tex: { uDisp1: ocean.disp1, uDisp2: ocean.disp2, uDisp3: ocean.disp3, uJac: ocean.jac },
      uni: { uWd: [Math.cos(P.wind), Math.sin(P.wind)], uL1: L1, uHs: hs, uHsW: hsWind, uJT: jFoam, uBreak: P.brk } }) },
  /* The drawn floor; only while P.bottom is on. In the frame where the floor appears or changes its kind the probes wait: its tile is drawn later in that frame, and by the tile
     still missing floorUnder (webgl/scene/floortex.js) knows that it has to read the height under the camera at once */
  floor: { probes: new Set(), rows: 0, asked: [], always: false,
    make: () => program('floors', FS_VS, FLOORS_FS),
    ready: P => P.bottom && ftKind === P.floor.kind,
    pass(P){
      const { depth } = P.floor, [a, b] = floorTexUpdate(P.floor);
      return { tex: { uFloorA: a, uFloorB: b }, uni: { uOrg: [world.ox, world.oz], ...floorUni(P.floor), uFloorDepth: depth, uFloorDrop: P.depth - depth } };
    } },
};
const heightsProg = k => k.prog || (k.prog = k.make());
/* Room for all the points the probes of a kind may ask about, the sum of their sizes, in whole rows. It grows when a new probe does not fit and stays so. Only while no question is on its way: its answer stands in the
   old target */
function heightsRoom(k){
  let n = 0;
  for (const p of k.probes) n += p.n;
  const rows = Math.ceil(n / HEIGHTS_N);
  if (rows <= k.rows) return;
  if (k.fb){ gpuFree(k.fb); k.back.free(); }
  k.rows = rows;
  k.fb = gpuTarget([gpuTex('rgba32f', { filter: 'nearest', size: [HEIGHTS_N, rows] })], HEIGHTS_N, rows);
  k.back = gpuReadback(k.fb, HEIGHTS_N, rows);
  k.raw = new Float32Array(HEIGHTS_N * rows * 4); k.pts = new Float32Array(HEIGHTS_N * rows * 2);
}
/* The answer to a question about points, whose numbers stand in raw from texel i on */
function heightsAnswer(raw, i, points, time){
  const col = c => points.map((_, j) => raw[4 * (i + j) + c]);
  return { time, points, y: col(0), sx: col(1), sz: col(2) };
}

/* A probe for up to n points; there may be any number of probes.
   at(points) — [[x, z], …] in the world, m: where to ask from now on; an empty list — nowhere. The list is kept, not copied, and comes back with the answer: a new question
   takes a new list. The water is asked about in every frame, the floor, which stands still, once after every at().
   read() — the newest answer { time, points, y, sx, sz }: when it was asked and for which list; heights, m; slopes dy/dx, dy/dz (0 for the floor); null until the first one.
   clear() — the probe forgets everything: it asks nowhere until the next at(), read() gives null, and an answer still on its way to it is dropped, also if at() has been called since.
   free() — the probe is not needed any more */
function probeOf(k, n){
  const p = { n, points: [], due: false, answer: null };
  k.probes.add(p);
  return {
    at(points){
      if (points.length > n) fail(L('A probe of the heights for ' + n + ' points got ', 'Запрос высот на ' + n + ' точек получил ') + points.length);
      p.points = points; p.due = true;
    },
    read: () => p.answer,
    clear(){ p.points = []; p.due = false; p.answer = null; k.asked = k.asked.filter(q => q.p !== p); },
    free(){ k.probes.delete(p); },
  };
}
function waterProbe(n){ return probeOf(heightKinds.water, n); }
function floorProbe(n){ return probeOf(heightKinds.floor, n); }

/* Once a frame, after the simulation step: hands the answers out and asks anew. Only here, so that all who read in a frame see the same state. The program and the target
   are made as soon as there is a probe, not with its first points: that would be a hitch in the middle of the way */
function probesAsk(P, time){
  for (const k of [heightKinds.water, heightKinds.floor]){
    if (k.fb){
      if (k.back.poll(k.raw)) for (const { p, points, i } of k.asked) p.answer = heightsAnswer(k.raw, i, points, k.time);
      if (k.back.pending()) continue;
    } else if (k.probes.size) heightsProg(k);
    heightsRoom(k);
    if (!k.fb || !k.ready(P)) continue;
    let n = 0;
    k.asked = [];
    for (const p of k.probes){
      if (!p.points.length || !(k.always || p.due)) continue;
      k.asked.push({ p, points: p.points, i: n });
      p.due = false;
      for (const [x, z] of p.points){ k.pts[2 * n] = x - world.ox; k.pts[2 * n + 1] = z - world.oz; n++; }
    }
    if (!n) continue;
    const { tex, uni } = k.pass(P);
    for (let i = 0; i < n; i += HEIGHTS_N)
      gpuPass({ prog: k.prog, tex, target: k.fb, viewport: [0, i / HEIGHTS_N, Math.min(n - i, HEIGHTS_N), 1], uni: { ...uni, uPts: GPU.v2a(k.pts.subarray(2 * i, 2 * (i + HEIGHTS_N))) } });
    k.back.request();
    k.time = time;
  }
}
