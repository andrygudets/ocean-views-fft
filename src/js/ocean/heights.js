/* Heights of the water or of the floor at many points at once: for ships, buoys, anything that floats or stands on the floor. One pass and one readback for all of
   them, without stopping the GPU; the answer comes 1–3 frames after the question. The programs and the targets are created with the first query. */
const HEIGHTS_N = 64;   /* same as in boat/heights.frag, boat/floors.frag */
/* A query for up to HEIGHTS_N points.
   ask(points, P, time) — points: [[x, z], …] in the world, m; false — the previous answer is still on its way, the question is dropped.
   read() — the newest answer { time, points, y, sx, sz }: when it was asked and for which points; heights, m; slopes dy/dx, dy/dz (0 for the floor); null until the
   first one. pass(P) — program, textures and uniforms of the pass; the points are added here */
function pointQuery(pass){
  const fb = gpuTarget([gpuTex('rgba32f', { filter: 'nearest', size: [HEIGHTS_N, 1] })], HEIGHTS_N, 1), back = gpuReadback(fb, HEIGHTS_N, 1);
  const raw = new Float32Array(HEIGHTS_N * 4), pts = new Float32Array(HEIGHTS_N * 2);
  let asked = null, answer = null;
  const take = () => {
    if (!asked || !back.poll(raw)) return;
    const n = asked.points.length, col = k => Array.from({ length: n }, (_, i) => raw[4 * i + k]);
    answer = { ...asked, y: col(0), sx: col(1), sz: col(2) };
    asked = null;
  };
  return {
    ask(points, P, time){
      if (points.length > HEIGHTS_N) fail('pointQuery: ' + points.length + ' > ' + HEIGHTS_N);
      take();
      if (back.pending()) return false;
      points.forEach((p, i) => { pts[2 * i] = p[0] - world.ox; pts[2 * i + 1] = p[1] - world.oz; });
      const o = pass(P);
      gpuPass({ ...o, target: fb, viewport: [0, 0, Math.max(points.length, 1), 1], uni: { ...o.uni, uPts: GPU.v2a(pts) } });
      back.request();
      asked = { time, points: points.map(p => [p[0], p[1]]) };
      return true;
    },
    read(){ take(); return answer; },
    free(){ gpuFree(fb); },
  };
}
let heightsProg = null, floorsProg = null;
/* The water */
function heightQuery(){
  if (!heightsProg) heightsProg = program('heights', FS_VS, HEIGHTS_FS);
  return pointQuery(P => ({ prog: heightsProg,
    tex: { uDisp1: ocean.disp1, uDisp2: ocean.disp2, uDisp3: ocean.disp3, uJac: ocean.jac, uBreakM: ocean.breakMask },
    uni: { uWd: [Math.cos(P.wind), Math.sin(P.wind)], uL1: L1, uHs: hs, uHsW: hsWind, uJT: jFoam, uBreak: P.brk } }));
}
/* The drawn floor; only while P.bottom is on */
function floorQuery(){
  if (!floorsProg) floorsProg = program('floors', FS_VS, FLOORS_FS);
  return pointQuery(P => {
    const sea = SEAS[P.sea], [a, b] = floorTexUpdate(sea.floor);
    return { prog: floorsProg, tex: { uFloorA: a, uFloorB: b },
      uni: { uOrg: [world.ox, world.oz], uFloorType: sea.floor, uFloorDepth: sea.floorDepth, uFloorDrop: P.depth - sea.floorDepth } };
  });
}
