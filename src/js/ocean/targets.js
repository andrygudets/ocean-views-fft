/* Цели рендера: текстуры двух каскадов FFT и накопленная пена. */
const cascades = [
  { L: L1, kmin: 0,    kmax: KCUT,  seed: 11, wLow: 0 },
  { L: L2, kmin: KCUT, kmax: KMAX2, seed: 22, wLow: L2 / N * Math.pow(2, FOAM_LOD) },   /* ширина сглаживания в метрах */
].map(c => {
  c.h0 = tex32();
  c.fbH0 = makeFB([c.h0]);
  c.A = [tex32(), tex32()];
  c.B = [tex32(), tex32()];
  c.fbAB = [makeFB([c.A[0], c.B[0]]), makeFB([c.A[1], c.B[1]])];
  c.disp = tex16();
  c.nrm = tex16();
  c.foam = [tex16(), tex16()];
  c.fcur = 0;                                   /* foam[fcur] — последняя пена */
  c.fbOut = [makeFB([c.disp, c.nrm, c.foam[1]]), makeFB([c.disp, c.nrm, c.foam[0]])];
  c.k2sum = 0; c.k2low = 0; c.var = 0; c.sigma = 0; c.jInj = -10;
  return c;
});

/* накопленная пена: две текстуры 1024x1024 по очереди (читаем прошлую, пишем новую) */
const FOAM_N = 1024;
const foamTex = [0, 1].map(() => makeTex(gl.RGBA16F, gl.HALF_FLOAT, gl.LINEAR, true, FOAM_N));
const foamFB = foamTex.map(t => makeFB([t]));
let foamCur = 0;
