/* Цели симуляции (слой ocean): текстуры двух каскадов FFT, якобиан, накопленная пена, поле брызг, шлейфы. */
/* Форматы целей выбираются по самопроверке видеокарты (probe.js), а не по строкам расширений:
   смещение — RGBA32F, только если такой формат действительно рендерится, фильтруется и даёт mip-уровни;
   иначе RGBA16F. Шлейфы — RG16F, при отказе RGBA16F/RGBA32F, в крайнем случае кодированный RGBA8
   с ручной билинейной выборкой, если формат не фильтруется. */
const dispKey = pickFmt(['rgba32f', 'rgba16f'], true, true);
const mipRGBAKey = pickFmt(['rgba16f', 'rgba32f'], true, true);
const foamKey = pickFmt(['r16f', 'rgba16f', 'rgba32f'], true, true);
const sprayKey = pickFmt(['r8', 'rgba8'], false, true);
const plumeKey = pickFmt(['rg16f', 'rgba16f', 'rgba32f', 'rgba8'], false, true);
const plumeEnc = plumeKey === 'rgba8';
const plumeManual = !gpu.formats[plumeKey].linear;
const plumeManualU = plumeManual ? 1 : 0, plumeEncU = plumeEnc ? 1 : 0;
const jacNrmU = gpu.formats[mipRGBAKey].mip ? 1 : 0;
const jacDispU = gpu.formats[dispKey].mip ? 1 : 0;
const simKey = gpu.formats.rgba32f.render ? 'rgba32f' : 'rgba16f';
gpu.usage = 'выбрано: дисп=' + dispKey + ', норм=' + mipRGBAKey + ', пена=' + foamKey +
            ', брызги=' + sprayKey + ', шлейф=' + plumeKey +
            (plumeManual ? '/ручн' : '/лин') + (plumeEnc ? '/8бит' : '');

const cascades = [
  { L: L1, kmin: 0,    kmax: KCUT,  seed: 11, wLow: 0 },
  { L: L2, kmin: KCUT, kmax: KMAX2, seed: 22, wLow: L2 / N * Math.pow(2, FOAM_LOD) },   /* ширина сглаживания в метрах */
].map((c, k) => {
  /* мелкий каскад: смещения ±(сантиметры–метр) — 16 бит дают ≤ 0,5 мм; крупный остаётся в формате dispKey */
  c.disp = gpuTex(k === 1 ? mipRGBAKey : dispKey, { mips: true });
  c.nrm = gpuTex(mipRGBAKey, { mips: true });
  c.k2sum = 0; c.k2low = 0; c.var = 0; c.sigma = 0;
  return c;
});

/* Атлас симуляции 2N x N: оба каскада рядом (крупный — x < N, мелкий — x >= N), чтобы каждый проход FFT
   считал оба сразу. Начальный спектр и два буфера пинг-понга (по две текстуры: 8 полей в 4 комплексных). */
const simTex32 = () => gpuTex(simKey, { filter: 'nearest', size: [2 * N, N] });   /* FFT: точность */
const simH0 = simTex32();
const simFBH0 = gpuTarget([simH0], 2 * N, N);
/* B (наклоны и якобиан) — 16 бит: наклон ≤ 4·10⁻⁴, якобиан ≤ 6·10⁻⁴ (numpy); A (смещения) — 32 бита: в 16 битах поверхность
   у камеры дрожала бы на 3–13 мм. */
const simTex16 = () => gpuTex(gpu.formats.rgba16f.render ? 'rgba16f' : simKey, { filter: 'nearest', size: [2 * N, N] });
const simA = [simTex32(), simTex32()], simB = [simTex16(), simTex16()];
const simFBAB = [gpuTarget([simA[0], simB[0]], 2 * N, N), gpuTarget([simA[1], simB[1]], 2 * N, N)];
/* Последний проход пишет сразу 4 цели разных форматов (disp RGBA32F или RGBA16F, nrm RGBA16F), все N x N.
   Цель проверяется на полноту (checkFramebufferStatus); если драйвер её не принимает — сообщение в #err. */
const simFBOut = gpuTarget([cascades[0].disp, cascades[0].nrm, cascades[1].disp, cascades[1].nrm], N, N);

/* Составляющие сглаженного якобиана (A, B, C, 0) на плитке крупного каскада, N x N, с mip-уровнями:
   их читают пена (foam.frag), обрушение (water.frag) и козырёк (water.vert) — одна выборка вместо четырёх. */
const jacTex = gpuTex(mipRGBAKey, { mips: true });
const jacFB = gpuTarget([jacTex], N, N);

/* Накопленная пена (R16F) и поле брызг (R8): по две текстуры 1024x1024 по очереди (читаем прошлую, пишем новую).
   Один канал: видеокарта встроенная, каждая текстура лежит в общей памяти. Обе пары меняет один индекс foamCur.
   У пены есть mip-уровни (дальняя вода читает сглаженный уровень), у поля брызг их нет: оно читается только
   с уровня 0 (foam.frag, plume.frag), поэтому mip-уровни были бы лишними памятью и проходом. */
const FOAM_N = 1024;
if (FOAM_N & (FOAM_N - 1)) fail(L('Foam texture side FOAM_N = ' + FOAM_N + ' is not a power of 2: foam advection (foam.frag) requires it.',
                                  'Сторона текстуры пены FOAM_N = ' + FOAM_N + ' не степень двойки: снос пены (foam.frag) её требует.'));
const foamTex = [0, 1].map(() => gpuTex(foamKey, { mips: true, size: FOAM_N }));
const sprayTex = [0, 1].map(() => gpuTex(sprayKey, { size: FOAM_N }));
const foamFB = [0, 1].map(k => gpuTarget([foamTex[k], sprayTex[k]], FOAM_N, FOAM_N));
let foamCur = 0, foamLive = false;   /* foamLive: в целях пены что-то есть (очистить, когда пену и брызги выключат) */

/* Шлейфы водяной пыли: две текстуры 512x512 по очереди (R — плотность, G — возраст, с) на плитке
   крупного каскада, повтор, без mip-уровней: у RG16F 2 x 1 МиБ. */
const PLUME_N = 512;
const plumeTex = [0, 1].map(() => gpuTex(plumeKey, { filter: plumeManual ? 'nearest' : 'linear', size: PLUME_N }));
const plumeFB = plumeTex.map(t => gpuTarget([t], PLUME_N, PLUME_N));
let plumeCur = 0, plumeLive = false;   /* plumeLive: поле не пустое (его надо очистить, когда брызги выключат) */
