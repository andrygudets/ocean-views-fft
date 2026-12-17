/* Брызги: буферы частиц и их обновление на видеокарте (transform feedback). */
/* Частицы: два буфера (ping-pong для transform feedback), 8 float на частицу */
const pdata = new Float32Array(NP * 8);
for (let i = 0; i < NP; i++){ pdata[i * 8 + 3] = 1000; pdata[i * 8 + 7] = Math.random() * 1000; }
const pbuf = [gl.createBuffer(), gl.createBuffer()];
const pvao = pbuf.map(b => {
  const v = gl.createVertexArray();
  gl.bindVertexArray(v);
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, pdata, gl.DYNAMIC_COPY);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
  return v;
});
gl.bindVertexArray(null);
gl.bindBuffer(gl.ARRAY_BUFFER, null);
const tfObj = gl.createTransformFeedback();
let pcur = 0, frameNo = 0;
/* Рождений на квадратный метр в секунду там, где поле брызг полное. Значение повторяет плотность
   прежней схемы: NP = 40000 попыток за кадр при 60 кадрах в секунду на круге радиусом 110 м. */
const SPRAY_RATE = 63;

/* spawn = { ox, oz, dir, span, r }: сектор рождения частиц на воде — вершина, направление оси, угол, радиус.
   Поле брызг глобальное, частицы рождаются только в той части воды, которую видит камера. */
function updateSpray(dt, P, spawn){
  /* Частота рождений задана на квадратный метр воды, а не на попытку: попыток за кадр всегда около NP,
     поэтому вероятность одной попытки обратна площади сектора. Иначе узкий сектор собирал бы все попытки
     на нескольких метрах, и количество брызг над гребнем зависело бы от камеры. */
  const area = 0.5 * spawn.span * spawn.r * spawn.r;                /* площадь сектора, м² */
  const pAttempt = Math.min(1, SPRAY_RATE * area * dt / NP);       /* вероятность рождения за попытку */
  gl.useProgram(progTF);
  bindTex(progTF, 'uDisp1', cascades[0].disp, 0);
  bindTex(progTF, 'uDisp2', cascades[1].disp, 1);
  bindTex(progTF, 'uSprayTex', sprayTex[foamCur], 2);
  gl.uniform1f(progTF.u('uL1'), L1);
  gl.uniform1f(progTF.u('uL2'), L2);
  gl.uniform1f(progTF.u('uDt'), dt);
  gl.uniform1f(progTF.u('uWindSpd'), P.U);
  gl.uniform1f(progTF.u('uWindAng'), P.wind);
  gl.uniform1f(progTF.u('uSpray'), Math.min(1, P.foam * 10) * pAttempt);
  gl.uniform2f(progTF.u('uSpawnO'), spawn.ox, spawn.oz);
  gl.uniform1f(progTF.u('uSpawnDir'), spawn.dir);
  gl.uniform1f(progTF.u('uSpawnSpan'), spawn.span);
  gl.uniform1f(progTF.u('uSpawnR'), spawn.r);
  gl.uniform1ui(progTF.u('uFrame'), frameNo);
  gl.uniform1f(progTF.u('uBreak'), P.brk);
  gl.uniform1f(progTF.u('uCp'), G / peakOmega(P.U, P.F));   /* фазовая скорость пиковой волны */

  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  gl.bindVertexArray(pvao[pcur]);
  gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tfObj);
  gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, pbuf[1 - pcur]);
  gl.enable(gl.RASTERIZER_DISCARD);
  gl.beginTransformFeedback(gl.POINTS);
  gl.drawArrays(gl.POINTS, 0, NP);
  gl.endTransformFeedback();
  gl.disable(gl.RASTERIZER_DISCARD);
  gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
  gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
  gl.bindVertexArray(null);
  pcur = 1 - pcur;
}
