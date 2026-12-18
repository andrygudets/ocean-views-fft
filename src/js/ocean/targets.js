/* Цели рендера: текстуры двух каскадов FFT, накопленная пена и поле брызг. */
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
].map(c => {
  c.disp = makeTexFmt(dispKey, gl.LINEAR, true);
  c.nrm = makeTexFmt(mipRGBAKey, gl.LINEAR, true);
  c.k2sum = 0; c.k2low = 0; c.var = 0; c.sigma = 0;
  return c;
});

/* Атлас симуляции 2N x N: оба каскада рядом (крупный — x < N, мелкий — x >= N), чтобы каждый проход FFT
   считал оба сразу. Начальный спектр и два буфера пинг-понга (по две текстуры: 8 полей в 4 комплексных). */
const simTex32 = () => makeTexFmt(simKey, gl.NEAREST, false, [2 * N, N]);   /* FFT: точность */
const simH0 = simTex32();
const simFBH0 = makeFB([simH0]);
const simA = [simTex32(), simTex32()], simB = [simTex32(), simTex32()];
const simFBAB = [makeFB([simA[0], simB[0]]), makeFB([simA[1], simB[1]])];
/* Последний проход пишет сразу 4 цели разных форматов (disp RGBA32F или RGBA16F, nrm RGBA16F), все N x N.
   makeFB проверяет полноту через checkFramebufferStatus и сообщает в #err, если драйвер её не принимает. */
const simFBOut = makeFB([cascades[0].disp, cascades[0].nrm, cascades[1].disp, cascades[1].nrm]);

/* Составляющие сглаженного якобиана (A, B, C, 0) на плитке крупного каскада, N x N, с mip-уровнями:
   их читают пена (foam.frag), обрушение (water.frag) и козырёк (water.vert) — одна выборка вместо четырёх. */
const jacTex = makeTexFmt(mipRGBAKey, gl.LINEAR, true);
const jacFB = makeFB([jacTex]);

/* Линия воды на объективе: высота точек ближней плоскости над водой на сетке WL_N x WL_N (scene/waterline.frag),
   формат пены (R16F, 8 КиБ), без фильтрации: читается texelFetch с весами во float (common/waterline.glsl). */
const WL_N = 64;
const wlTex = makeTexFmt(foamKey, gl.NEAREST, false, WL_N);
const wlFB = makeFB([wlTex]);

/* Накопленная пена (R16F) и поле брызг (R8): по две текстуры 1024x1024 по очереди (читаем прошлую, пишем новую).
   Один канал: видеокарта встроенная, каждая текстура лежит в общей памяти. Обе пары меняет один индекс foamCur.
   У пены есть mip-уровни (дальняя вода читает сглаженный уровень), у поля брызг их нет: оно читается только
   с уровня 0 (foam.frag, plume.frag), поэтому mip-уровни были бы лишними памятью и проходом. */
const FOAM_N = 1024;
const foamTex = [0, 1].map(() => makeTexFmt(foamKey, gl.LINEAR, true, FOAM_N));
const sprayTex = [0, 1].map(() => makeTexFmt(sprayKey, gl.LINEAR, false, FOAM_N));
const foamFB = [0, 1].map(k => makeFB([foamTex[k], sprayTex[k]]));
let foamCur = 0;

/* Шлейфы водяной пыли: две текстуры 512x512 по очереди (R — плотность, G — возраст, с) на плитке
   крупного каскада, повтор, без mip-уровней: у RG16F 2 x 1 МиБ. */
const PLUME_N = 512;
const plumeTex = [0, 1].map(() => makeTexFmt(plumeKey, plumeManual ? gl.NEAREST : gl.LINEAR, false, PLUME_N));
const plumeFB = plumeTex.map(t => makeFB([t]));
let plumeCur = 0, plumeLive = false;   /* plumeLive: поле не пустое (его надо очистить, когда брызги выключат) */
