/* One step of the sea: the waves by FFT, the Jacobian, foam and spray. simulateNumbers — what of it is counted here; simulateRun — the passes. The numbers of the sea come from common/ocean/simulate.js */
let foamCur = 0, plumeCur = 0, foamLive = false, plumeLive = false;
/* The sea begins anew: no foam, no spray, all paths at zero */
function simRestart(){
  seaAnew(); foamLive = plumeLive = true;   /* what is left of them is cleared by the next step */
  simFresh = true;
}
let simFresh = false;
/* Returns { numbers, what to run }; still — the world stands, only the numbers are asked for */
function simulateNumbers(time, dt, P){
  const { spectrum, swell: sw, wd, drift, jW, jB, crest, bubK, reserve, foams, plumeWind } = seaStep(dt, P);
  return { spectrum, foams, plumes: P.sprayAmt > 0 && foams, numbers: {
    dt, timeQ: ticksOf(time), windAng: P.wind, windD: wd, speed: P.U, fetch: P.F, depth: P.depth, swell: [sw.a, sw.w, sw.dx, sw.dz], chop: P.chop, l1: L1, texN: N, hs, hsW: hsWind, brk: P.brk,
    tiles: cascades.flatMap(c => [...c.tile, c.kmin, c.kmax]), driftQ: TILES.flatMap(t => [...driftTicks(t), 0, 0]), lostVar: lostVarTab,
    jT: jFoam, jW, jB, decay: P.foamDecay, bubK, reserve, crest, drift, foamN: FOAM_N, jacMip: 1,
    sprayOn: P.sprayAmt > 0 ? 1 : 0, sprayFade: SPRAY_FADE, sprayIn: P.sprayAmt * 0.6, plumeWind,
  } };
}
function simulateRun({ spectrum, foams, plumes }){
  const T = gpuThings;
  if (simFresh){ for (const t of [...foamTex, ...sprayTex, ...plumeTex]) gpuClear(t); simFresh = false; foamLive = plumeLive = false; }
  if (spectrum) gpuRun('spectrum', [{ prog: progInit, bind: { h0Out: simH0 }, size: [3 * N / 8, N / 8, 1] }]);
  gpuRun('waves', [
    { prog: progWavesX, bind: { h0T: simH0, rows: simRows, lineA: simLines[0], lineB: simLines[1], lineS: simSpans }, size: [simRows.bytes / 8, 1, 1] },
    { prog: progWavesZ, bind: { lineA: simLines[0], lineB: simLines[1], lineS: simSpans, dispOut: dispTex, wavesOut: waveTex, heightsOut: heightTex }, size: [N, 3, 1] }]);
  gpuMips(dispTex, waveTex, heightTex);
  gpuRun('jacobian', [{ prog: progJac, bind: { jacOut: jacTex }, size: [N / 8, N / 8, 1] }]);
  gpuMips(jacTex);
  if (foams){
    const to = 1 - foamCur;
    gpuRun('foam', [{ prog: progFoam, bind: { foamOut: foamTex[to], sprayOut: sprayTex[to] }, size: [FOAM_N / 8, FOAM_N / 8, 1] }]);
    foamCur = to; T.foamT = foamTex[to]; T.sprayT = sprayTex[to];
    gpuMips(foamTex[to]);
  } else if (foamLive) for (const t of [...foamTex, ...sprayTex]) gpuClear(t);
  foamLive = foams;
  if (plumes){
    const to = 1 - plumeCur;
    gpuRun('plumes', [{ prog: progPlume, bind: { plumeOut: plumeTex[to] }, size: [PLUME_N / 8, PLUME_N / 8, 1] }]);
    plumeCur = to; T.plumeT = plumeTex[to];
  } else if (plumeLive) for (const t of plumeTex) gpuClear(t);
  plumeLive = plumes;
}
