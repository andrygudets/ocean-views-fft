/* Цели рендера: текстуры двух каскадов FFT, накопленная пена и поле брызг. */
let dispFormat = 'rgba16float';
const cascades = [
  { L: L1, kmin: 0,    kmax: KCUT,  seed: 11, wLow: 0 },
  { L: L2, kmin: KCUT, kmax: KMAX2, seed: 22, wLow: L2 / N * Math.pow(2, FOAM_LOD) },   /* ширина сглаживания в метрах */
];
const FOAM_N = 1024, PLUME_N = 512;
let simH0, simA, simB, jacTex, foamTex, sprayTex, plumeTex;
let foamCur = 0, plumeCur = 0, plumeLive = false;

function mipCount(n){ let c = 1; while (n > 1){ n >>= 1; c++; } return c; }

function initTargets(){
  /* смещение — в 32 битах, если их можно фильтровать: у 16 бит шаг 1–4 мм при смещении 1–8 м, а с 1 м
     над водой 1 мм — уже доля пикселя; без float32-filterable — как прежде, 16 бит */
  dispFormat = floatLinear ? 'rgba32float' : 'rgba16float';
  for (const c of cascades){
    c.disp = makeTex(dispFormat, N, { mips: mipCount(N) });
    c.nrm = makeTex('rgba16float', N, { mips: mipCount(N) });
    c.k2sum = 0; c.k2low = 0; c.var = 0; c.sigma = 0;
  }
  /* Атлас симуляции 2N x N: оба каскада рядом (крупный — x < N, мелкий — x >= N), чтобы каждый проход FFT
     считал оба сразу. Начальный спектр h0 и два буфера пинг-понга (по две текстуры: 8 полей в 4 комплексных). */
  simH0 = makeTex('rgba32float', [2 * N, N]);
  simA = [makeTex('rgba32float', [2 * N, N]), makeTex('rgba32float', [2 * N, N])];
  simB = [makeTex('rgba32float', [2 * N, N]), makeTex('rgba32float', [2 * N, N])];
  /* Составляющие сглаженного якобиана (A, B, C, 0) на плитке крупного каскада, N x N, с mip-уровнями:
     их читают пена (foam.wgsl), обрушение (water.wgsl) и козырёк (water.wgsl) — одна выборка вместо четырёх. */
  jacTex = makeTex('rgba16float', N, { mips: mipCount(N) });
  /* Накопленная пена (R16F) и поле брызг (R8): по две текстуры 1024x1024 по очереди (читаем прошлую, пишем новую).
     Один канал: видеокарта встроенная, каждая текстура лежит в общей памяти. Обе пары меняет один индекс foamCur.
     У пены есть mip-уровни (дальняя вода читает сглаженный уровень), у поля брызг их нет: оно читается только
     с уровня 0 (foam.wgsl, plume.wgsl), поэтому mip-уровни были бы лишними памятью и проходом. */
  foamTex = [makeTex('r16float', FOAM_N, { mips: mipCount(FOAM_N) }),
             makeTex('r16float', FOAM_N, { mips: mipCount(FOAM_N) })];
  sprayTex = [makeTex('r8unorm', FOAM_N), makeTex('r8unorm', FOAM_N)];
  /* Шлейфы водяной пыли: две текстуры RG16F 512x512 по очереди (R — плотность, G — возраст, с) на плитке
     крупного каскада, линейная фильтрация, повтор, без mip-уровней: 2 x 1 МиБ. */
  plumeTex = [makeTex('rg16float', PLUME_N), makeTex('rg16float', PLUME_N)];
  foamCur = 0; plumeCur = 0; plumeLive = false;
}

/* Равномерные буферы и группы привязок всех проходов (после initPrograms и initTargets). */
let initBuf, initBG, fftFirstBuf, fftFirstBG, fftPasses, fftLastBuf, fftLastBG;
let jacBuf, jacBG, foamBuf, foamBG, plumeBuf, plumeBG;
let waterBuf, waterData, waterG0, waterG1, floorBuf, floorData, floorG0, floorG1;
let skyBuf, skyData, skyG0, skyG1, fogBuf, fogData, fogG0, fogG1;
let probeBuf, probeData, probeG0, probeG1;
let cascMipBG, miscMipBG;

function initBindings(){
  initBuf = cascades.map(() => uniformBuffer(48));
  initBG = initBuf.map(b => makeBG(layoutInit, [[0, resBuf(b)]]));

  fftFirstBuf = uniformBuffer(16);
  fftFirstBG = makeBG(layoutFftFirst, [[0, resBuf(fftFirstBuf)], [1, resTex(simH0.full)]]);
  /* средние проходы: X ступени 16, 64, 256; Z ступени 4, 16, 64 */
  const seq = [
    { horiz: 1, s: 16,  src: 0, dst: 1 },
    { horiz: 1, s: 64,  src: 1, dst: 0 },
    { horiz: 1, s: 256, src: 0, dst: 1 },
    { horiz: 0, s: 4,   src: 1, dst: 0 },
    { horiz: 0, s: 16,  src: 0, dst: 1 },
    { horiz: 0, s: 64,  src: 1, dst: 0 }
  ];
  fftPasses = seq.map(p => {
    const buf = uniformBuffer(16);
    device.queue.writeBuffer(buf, 0, new Float32Array([p.horiz, p.s, 0, 0]));
    const bg = makeBG(layoutFft, [[0, resBuf(buf)],
      [1, resTex(simA[p.src].full)], [2, resTex(simB[p.src].full)]]);
    return { ...p, buf, bg };
  });
  fftLastBuf = uniformBuffer(16);
  fftLastBG = makeBG(layoutFftLast, [[0, resBuf(fftLastBuf)],
    [1, resTex(simA[0].full)], [2, resTex(simB[0].full)]]);

  jacBuf = uniformBuffer(16);
  jacBG = makeBG(layoutJac, [[0, resBuf(jacBuf)], [1, resSamp(samplerRepeat)],
    [2, resTex(cascades[0].disp.full)], [3, resTex(cascades[0].nrm.full)],
    [4, resTex(cascades[1].disp.full)], [5, resTex(cascades[1].nrm.full)]]);

  foamBuf = uniformBuffer(64);
  foamBG = [0, 1].map(cur => makeBG(layoutFoam, [[0, resBuf(foamBuf)], [1, resSamp(samplerRepeat)],
    [2, resTex(jacTex.full)], [3, resTex(foamTex[cur].full)], [4, resTex(sprayTex[cur].full)]]));

  plumeBuf = uniformBuffer(32);
  plumeBG = [0, 1].map(pcur => [0, 1].map(scur => makeBG(layoutPlume, [[0, resBuf(plumeBuf)],
    [1, resSamp(samplerRepeat)], [2, resTex(plumeTex[pcur].full)], [3, resTex(sprayTex[scur].full)]])));

  waterBuf = uniformBuffer(304); waterData = new Float32Array(76);
  waterG0 = makeBG(layoutG, [[0, resBuf(waterBuf)]]);
  waterG1 = [0, 1].map(cur => makeBG(layoutWater1, [[0, resSamp(samplerRepeat)],
    [1, resTex(cascades[0].disp.full)], [2, resTex(cascades[0].nrm.full)],
    [3, resTex(foamTex[cur].full)], [4, resTex(cascades[1].disp.full)],
    [5, resTex(cascades[1].nrm.full)], [6, resTex(jacTex.full)]]));

  floorBuf = uniformBuffer(304); floorData = new Float32Array(76);
  floorG0 = makeBG(layoutG, [[0, resBuf(floorBuf)]]);
  floorG1 = makeBG(layoutFloor1, [[0, resSamp(samplerRepeat)],
    [1, resTex(cascades[0].nrm.full)], [2, resTex(cascades[1].nrm.full)]]);

  skyBuf = uniformBuffer(304); skyData = new Float32Array(76);
  skyG0 = makeBG(layoutG, [[0, resBuf(skyBuf)]]);
  skyG1 = makeBG(layoutSky1, [[0, resSamp(samplerRepeat)],
    [1, resTex(cascades[0].nrm.full)], [2, resTex(cascades[1].nrm.full)]]);

  fogBuf = uniformBuffer(304); fogData = new Float32Array(76);
  fogG0 = makeBG(layoutG, [[0, resBuf(fogBuf)]]);
  fogG1 = [0, 1].map(pcur => makeBG(layoutFog1, [[0, resSamp(samplerRepeat)],
    [1, resTex(cascades[0].disp.full)], [2, resTex(cascades[1].disp.full)],
    [3, resTex(plumeTex[pcur].full)], [4, resTex(cascades[0].nrm.full)],
    [5, resTex(cascades[1].nrm.full)]]));

  probeBuf = uniformBuffer(304); probeData = new Float32Array(76);
  probeG0 = makeBG(layoutG, [[0, resBuf(probeBuf)]]);
  probeG1 = makeBG(layoutProbe1, [[0, resSamp(samplerRepeat)],
    [1, resTex(cascades[0].disp.full)], [2, resTex(cascades[0].nrm.full)],
    [3, resTex(cascades[1].disp.full)], [4, resTex(cascades[1].nrm.full)]]);

  /* Понижение mip-уровней: каскады четырьмя целями за проход, якобиан и пена двумя.
     У пены 11 уровней (1024..1), у якобиана и каскадов 9 (256..1); уровни одного размера идут вместе. */
  const mipN = mipCount(N);
  cascMipBG = [];
  for (let k = 1; k < mipN; k++){
    cascMipBG.push({
      bg: makeBG(layoutDownCasc, [[0, resTex(cascades[0].disp.level[k - 1])],
        [1, resTex(cascades[0].nrm.level[k - 1])], [2, resTex(cascades[1].disp.level[k - 1])],
        [3, resTex(cascades[1].nrm.level[k - 1])]]),
      targets: [cascades[0].disp.level[k], cascades[0].nrm.level[k],
                cascades[1].disp.level[k], cascades[1].nrm.level[k]]
    });
  }
  miscMipBG = [0, 1].map(cur => {
    const arr = [];
    for (let k = 1; k < mipN; k++)
      arr.push(makeBG(layoutDownMisc, [[0, resTex(jacTex.level[k - 1])],
        [1, resTex(foamTex[cur].level[k + 1])]]));
    return arr;
  });
}
