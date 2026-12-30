/* One step of the sea: the waves by FFT, the Jacobian, foam and spray. simulateNumbers — what of it is counted here; simulateRun — the passes. The numbers of foam are those of js/ocean/simulate.js and are explained there */
let hs = 0, hsWind = 0, sigma = 0, jFoam = -10, foamAmt = 0;   /* heights of the sea and of the wind waves, m; spread of the Jacobian; threshold of foam birth; gain of the displayed foam */
const SPRAY_FADE = 2.5, GUST_PER = 17280, FOAM_GONE = 9;
let driftPosX = 0, driftPosZ = 0, ownPosX = 0, ownPosZ = 0, gustPos = 0;   /* path of the surface current, of the own current of the sea and of the gusts, m */
let foamStill = 0, foamCur = 0, plumeCur = 0, foamLive = false, plumeLive = false, specKey = '';
const FOAM_R = [0, 0.01, 0.145, 0.305, 0.521, 0.747, 1, 1.504, 1.966, 2.41], FOAM_K = [0, 0.25, 0.5, 0.625, 0.75, 0.875, 1, 1.25, 1.5, 1.75];
function foamGain(r){
  if (r <= 0) return 0;
  for (let i = 1; i < FOAM_R.length; i++) if (r <= FOAM_R[i]) return FOAM_K[i - 1] + (FOAM_K[i] - FOAM_K[i - 1]) * (r - FOAM_R[i - 1]) / (FOAM_R[i] - FOAM_R[i - 1]);
  return FOAM_K[FOAM_K.length - 1];
}
/* The sea begins anew: no foam, no spray, all paths at zero */
function simRestart(){
  foamStill = 0; foamLive = plumeLive = true;   /* what is left of them is cleared by the next step */
  simFresh = true;
  driftPosX = driftPosZ = ownPosX = ownPosZ = gustPos = 0;
}
let simFresh = false;
/* Returns { numbers, what to run }; still — the world stands, only the numbers are asked for */
function simulateNumbers(time, dt, P){
  const drift = currentAt(P, 0), wd = [Math.cos(P.wind), Math.sin(P.wind)];
  driftPosX += drift[0] * dt; driftPosZ += drift[1] * dt; ownPosX += P.current[0] * dt; ownPosZ += P.current[1] * dt; gustPos = (gustPos + 0.4 * P.U * dt) % GUST_PER;
  const key = [P.U, P.F, P.wind, P.depth, P.swell, P.swellT, P.swellDir].join('|'), sw = swellOf(P.swell, P.swellT, P.swellDir, P.depth), spectrum = key !== specKey;
  if (spectrum){ spectrumStats(P.U, P.F, P.wind, P.depth, sw); specKey = key; }
  for (const c of cascades) c.sigma = P.chop * c.k2sum;
  sigma = P.chop * Math.hypot(...cascades.map(c => c.k2low));
  hs = 4 * Math.sqrt(cascades.reduce((s, c) => s + c.var, 0));
  hsWind = Math.sqrt(Math.max(hs * hs - P.swell * P.swell, 0));
  /* Share of the sea where foam is born, by the wind (Monahan), and the threshold of the Jacobian for it */
  const WM = 3.84e-6 * Math.pow(P.U, 3.41), coverD = Math.min(0.5, Math.pow(Math.min(0.15 * Math.min(2 * WM, 0.45), 0.45) / 1.35, 0.735)), under = c => coverD > 1e-4 ? 1 - invNorm(1 - c * coverD) * sigma : -10;
  jFoam = under(1);
  foamAmt = foamGain(P.foam / 0.015);
  const Q = 16777216, share = x => Math.floor((x / L1 - Math.floor(x / L1)) * Q) % Q, bubK = P.foamDecay / (1.5 + 2.5 * (1 - Math.exp(-hsWind / 18)));
  /* Without a breaking crest the fields only fade, and after a while there is nothing left to count */
  foamStill = jFoam > -5 ? 0 : Math.min(foamStill + dt * Math.min(bubK, P.foamDecay, SPRAY_FADE), 2 * FOAM_GONE);
  const foams = (P.foam > 0 || P.sprayAmt > 0) && foamStill < FOAM_GONE;
  return { spectrum, foams, plumes: P.sprayAmt > 0 && foams, numbers: {
    dt, timeQ: Math.floor(time * 4096) % Q, windAng: P.wind, windD: wd, speed: P.U, fetch: P.F, depth: P.depth, swell: [sw.a, sw.w, sw.dx, sw.dz], chop: P.chop, l1: L1, texN: N, hs, hsW: hsWind, brk: P.brk,
    tiles: cascades.flatMap(c => [...c.tile, c.kmin, c.kmax]), driftQ: TILES.flatMap(([a, b]) => [share(a * driftPosX + b * driftPosZ), share(a * driftPosZ - b * driftPosX), 0, 0]), lostVar: lostVarTab,
    jT: jFoam, jW: Math.max(0.8 * sigma, 1e-3), jB: under(0.35), decay: P.foamDecay, bubK, reserve: Math.pow(2, 2 - 2 * P.foamBreakup), crest: 0.8 * G / peakOmega(P.U, P.F), drift, foamN: FOAM_N, jacMip: 1,
    sprayOn: P.sprayAmt > 0 ? 1 : 0, sprayFade: SPRAY_FADE, sprayIn: P.sprayAmt * 0.6, plumeWind: wd.map(v => v * 0.95 * P.U / L1),
  } };
}
function simulateRun({ spectrum, foams, plumes }){
  const T = gpuThings;
  if (simFresh){ for (const t of [...foamTex, ...sprayTex, ...plumeTex]) gpuClear(t); simFresh = false; foamLive = plumeLive = false; }
  if (spectrum) gpuRun('spectrum', [{ prog: progInit, bind: { h0Out: simH0 }, size: [3 * N / 8, N / 8, 1] }]);
  gpuRun('waves', [
    { prog: progWavesX, bind: { h0T: simH0, rows: simRows, lineA: simLines[0], lineB: simLines[1] }, size: [simRows.bytes / 8, 1, 1] },
    { prog: progWavesZ, bind: { lineA: simLines[0], lineB: simLines[1], dispOut: dispTex, wavesOut: waveTex, heightsOut: heightTex }, size: [N, 3, 1] }]);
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
