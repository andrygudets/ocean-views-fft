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

function updateSpray(dt, P){
  gl.useProgram(progTF);
  bindTex(progTF, 'uDisp1', cascades[0].disp, 0);
  bindTex(progTF, 'uNrm1',  cascades[0].nrm,  1);
  bindTex(progTF, 'uDisp2', cascades[1].disp, 2);
  bindTex(progTF, 'uNrm2',  cascades[1].nrm,  3);
  gl.uniform1f(progTF.u('uL1'), L1);
  gl.uniform1f(progTF.u('uL2'), L2);
  gl.uniform1f(progTF.u('uDt'), dt);
  gl.uniform1f(progTF.u('uWindSpd'), P.U);
  gl.uniform1f(progTF.u('uWindAng'), P.wind);
  gl.uniform1f(progTF.u('uJSpray'), jSpray);
  gl.uniform1f(progTF.u('uSpray'), Math.min(1, P.foam * 10));
  gl.uniform1f(progTF.u('uSpawnR'), 110);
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
