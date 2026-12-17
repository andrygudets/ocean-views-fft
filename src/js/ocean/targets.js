/* Цели рендера: текстуры двух каскадов FFT, накопленная пена и поле брызг. */
const cascades = [
  { L: L1, kmin: 0,    kmax: KCUT,  seed: 11, wLow: 0 },
  { L: L2, kmin: KCUT, kmax: KMAX2, seed: 22, wLow: L2 / N * Math.pow(2, FOAM_LOD) },   /* ширина сглаживания в метрах */
].map(c => {
  /* смещение — в 32 битах, если их можно фильтровать: у 16 бит шаг 1–4 мм при смещении 1–8 м, а с 1 м
     над водой 1 мм — уже доля пикселя; без OES_texture_float_linear — как прежде, 16 бит */
  c.disp = floatLinear ? makeTex(gl.RGBA32F, gl.FLOAT, gl.LINEAR, true) : tex16();
  c.nrm = tex16();
  c.k2sum = 0; c.k2low = 0; c.var = 0; c.sigma = 0;
  return c;
});

/* Атлас симуляции 2N x N: оба каскада рядом (крупный — x < N, мелкий — x >= N), чтобы каждый проход FFT
   считал оба сразу. Начальный спектр и два буфера пинг-понга (по две текстуры: 8 полей в 4 комплексных). */
const simTex32 = () => makeTex(gl.RGBA32F, gl.FLOAT, gl.NEAREST, false, [2 * N, N]);   /* FFT: точность */
const simH0 = simTex32();
const simFBH0 = makeFB([simH0]);
const simA = [simTex32(), simTex32()], simB = [simTex32(), simTex32()];
const simFBAB = [makeFB([simA[0], simB[0]]), makeFB([simA[1], simB[1]])];
/* Последний проход пишет сразу 4 цели разных форматов (disp RGBA32F или RGBA16F, nrm RGBA16F), все N x N.
   makeFB проверяет полноту через checkFramebufferStatus и сообщает в #err, если драйвер её не принимает. */
const simFBOut = makeFB([cascades[0].disp, cascades[0].nrm, cascades[1].disp, cascades[1].nrm]);

/* Составляющие сглаженного якобиана (A, B, C, 0) на плитке крупного каскада, N x N, с mip-уровнями:
   их читают пена (foam.frag), обрушение (water.frag) и козырёк (water.vert) — одна выборка вместо четырёх. */
const jacTex = tex16();
const jacFB = makeFB([jacTex]);

/* Накопленная пена (R16F) и поле брызг (R8): по две текстуры 1024x1024 по очереди (читаем прошлую, пишем новую).
   Один канал: видеокарта встроенная, каждая текстура лежит в общей памяти. Обе пары меняет один индекс foamCur.
   У пены есть mip-уровни (дальняя вода читает сглаженный уровень), у поля брызг их нет: оно читается только
   с уровня 0 (foam.frag, plume.frag), поэтому mip-уровни были бы лишними памятью и проходом. */
const FOAM_N = 1024;
const foamTex = [0, 1].map(() => makeTex(gl.R16F, gl.HALF_FLOAT, gl.LINEAR, true, FOAM_N, gl.RED));
const sprayTex = [0, 1].map(() => makeTex(gl.R8, gl.UNSIGNED_BYTE, gl.LINEAR, false, FOAM_N, gl.RED));
const foamFB = [0, 1].map(k => makeFB([foamTex[k], sprayTex[k]]));
let foamCur = 0;

/* Шлейфы водяной пыли: две текстуры RG16F 512x512 по очереди (R — плотность, G — возраст, с) на плитке
   крупного каскада, линейная фильтрация, повтор, без mip-уровней: 2 x 1 МиБ. */
const PLUME_N = 512;
const plumeTex = [0, 1].map(() => makeTex(gl.RG16F, gl.HALF_FLOAT, gl.LINEAR, false, PLUME_N, gl.RG));
const plumeFB = plumeTex.map(t => makeFB([t]));
let plumeCur = 0, plumeLive = false;   /* plumeLive: поле не пустое (его надо очистить, когда брызги выключат) */
