/* Цели рендера: текстуры двух каскадов FFT, накопленная пена и поле брызг. */
const cascades = [
  { L: L1, kmin: 0,    kmax: KCUT,  seed: 11, wLow: 0 },
  { L: L2, kmin: KCUT, kmax: KMAX2, seed: 22, wLow: L2 / N * Math.pow(2, FOAM_LOD) },   /* ширина сглаживания в метрах */
].map(c => {
  c.h0 = tex32();
  c.fbH0 = makeFB([c.h0]);
  c.A = [tex32(), tex32()];
  c.B = [tex32(), tex32()];
  c.fbAB = [makeFB([c.A[0], c.B[0]]), makeFB([c.A[1], c.B[1]])];
  /* смещение — в 32 битах, если их можно фильтровать: у 16 бит шаг 1–4 мм при смещении 1–8 м, а с 1 м
     над водой 1 мм — уже доля пикселя; без OES_texture_float_linear — как прежде, 16 бит */
  c.disp = floatLinear ? makeTex(gl.RGBA32F, gl.FLOAT, gl.LINEAR, true) : tex16();
  c.nrm = tex16();
  c.fbOut = makeFB([c.disp, c.nrm]);
  c.k2sum = 0; c.k2low = 0; c.var = 0; c.sigma = 0;
  return c;
});

/* Накопленная пена (R16F) и поле брызг (R8): по две текстуры 1024x1024 по очереди (читаем прошлую, пишем новую).
   Один канал: видеокарта встроенная, каждая текстура лежит в общей памяти. Обе пары меняет один индекс foamCur. */
const FOAM_N = 1024;
const foamTex = [0, 1].map(() => makeTex(gl.R16F, gl.HALF_FLOAT, gl.LINEAR, true, FOAM_N, gl.RED));
const sprayTex = [0, 1].map(() => makeTex(gl.R8, gl.UNSIGNED_BYTE, gl.LINEAR, true, FOAM_N, gl.RED));
const foamFB = [0, 1].map(k => makeFB([foamTex[k], sprayTex[k]]));
let foamCur = 0;
