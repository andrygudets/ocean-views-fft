/* Heights of the water and of the drawn floor at any points, for what is counted in JavaScript: the physics of a floating body, the places of rocks, the level of the water at a lamp. The same as webgl/ocean/heights.js of the WebGL page.
   waterProbe(n), floorProbe(n) — a probe for at most n points: at([[x, z], …]) — the points, in the world, m; read() — the last answer, some frames late: { time, points, y, sx, sz }, m from the mean level and slopes of the water, or null; clear();
   free(). The water is asked in every frame, the floor once for every at() */
const HEIGHTS = NUMBERS + NOISE + SCENE + CUBIC + BREAKFIELD + WATERHEIGHT + HEIGHTS_CS;
const heightKinds = { water: { prog: gpuCompute('heights of the water', HEIGHTS, 'water'), probes: new Set(), always: true }, floor: { prog: gpuCompute('heights of the floor', HEIGHTS, 'ground'), probes: new Set(), always: false } };
function probeOf(k, n){
  const p = { points: [], due: false, answer: null, room: null, busy: false, turn: 0 };
  k.probes.add(p);
  return {
    at(points){
      if (points.length > n) fail(L('A probe of the heights for ' + n + ' points got ', 'Запрос высот на ' + n + ' точек получил ') + points.length);
      p.points = points; p.due = true;
      p.n = n;
    },
    read: () => p.answer,
    clear(){ p.points = []; p.due = false; p.answer = null; p.turn++; },   /* an answer that is still on its way is thrown away */
    free(){ k.probes.delete(p); p.turn++; if (p.room) for (const q of [p.room.points, p.room.answers]) gpuDrop(q); p.room = null; },
  };
}
const waterProbe = n => probeOf(heightKinds.water, n), floorProbe = n => probeOf(heightKinds.floor, n);
/* Inside a frame, when the waves and the floor are ready. floor — kind of the floor that is laid, '' — none */
function probesAsk(P, time, floor){
  for (const k of [heightKinds.water, heightKinds.floor]) for (const p of k.probes){
    if (p.busy || !p.points.length || !(k.always || p.due) || (k === heightKinds.floor && !(P.bottom && floor === P.floor.kind))) continue;
    if (!p.room){
      const points = gpuBuffer(k.prog.label + ', points', 8 * p.n, 'storage to'), answers = gpuBuffer(k.prog.label, 16 * p.n, 'storage from');
      p.room = { points, answers, tell: gpuTell(answers, (room, note) => {
        p.busy = false;
        if (note.turn !== p.turn) return;
        const f = new Float32Array(room), col = c => note.points.map((_, j) => f[4 * j + c]);
        p.answer = { time: note.time, points: note.points, y: col(0), sx: col(1), sz: col(2) };
      }) };
    }
    const at = new Float32Array(2 * p.points.length);
    p.points.forEach(([x, z], j) => { at[2 * j] = x - world.ox; at[2 * j + 1] = z - world.oz; });
    device.queue.writeBuffer(p.room.points.buffer, 0, at);
    gpuRun(k.prog.label, [{ prog: k.prog, bind: { points: p.room.points, answers: p.room.answers }, size: [Math.ceil(p.points.length / 64), 1, 1] }]);
    p.due = false; p.busy = true;
    p.room.tell.ask({ points: p.points, time, turn: p.turn });
  }
}
