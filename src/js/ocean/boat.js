/* Лодка: зонд поверхности воды (чтение через PBO и fence) и поворот взгляда по крену. */
/* Зонд: 3×1 RGBA32F, чтение через PBO + fence, без остановки GPU.
   Пиксель 0 — смещение под лодкой, 1 — наклоны под лодкой, 2 — высота поверхности над камерой. */
const probeTex = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, probeTex);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 3, 1, 0, gl.RGBA, gl.FLOAT, null);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
const probeFB = makeFB([probeTex]);
const probePBO = gl.createBuffer();
gl.bindBuffer(gl.PIXEL_PACK_BUFFER, probePBO);
gl.bufferData(gl.PIXEL_PACK_BUFFER, 48, gl.STREAM_READ);
gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
const probeOut = new Float32Array(12);
let probeFence = null, probeFresh = false;
let camSurfY = 0;   /* высота поверхности воды над камерой, последний прочитанный замер */
/* Время кадра, в который запрос зонда отправлен (probeReqTime), и то же время для последнего
   прочитанного замера (probeTime): замер описывает воду в момент запроса, а читается на 1–3 кадра позже. */
let probeReqTime = 0, probeTime = 0;
const boat = { ready: false, x: 0, y: 0, z: 0, sx: 0, sz: 0, tx: 0, ty: 0, tz: 0, tsx: 0, tsz: 0,
               vx: 0, vy: 0, vz: 0, vsx: 0, vsz: 0,   /* скорости целей по последним двум замерам, 1/с */
               ux: 0, uy: 0, uz: 0, usx: 0, usz: 0,   /* скорости пружин сглаживания, 1/с */
               tRead: 0 };                            /* время запроса последнего свежего замера, с */

/* Зонд поверхности под лодкой (точка покоя 0,0) и над камерой cam (массив x, y, z).
   Новый запрос — только когда прочитан прошлый. time — время кадра, запоминается как время запроса.
   wind — направление ветра, рад, brk — ползунок «Обрушение гребней»: высота над камерой — с козырьком. */
function probeSurface(cam, time, wind, brk){
  if (probeFence){
    const st = gl.clientWaitSync(probeFence, 0, 0);
    if (st === gl.TIMEOUT_EXPIRED) return;               /* GPU ещё не дошёл — ждём следующего кадра */
    gl.deleteSync(probeFence);
    probeFence = null;
    if (st !== gl.WAIT_FAILED){
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, probePBO);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, probeOut);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      probeFresh = true;
      probeTime = probeReqTime;
      camSurfY = probeOut[8];
    }
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, probeFB);
  gl.viewport(0, 0, 3, 1);
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(progProbe);
  bindTex(progProbe, 'uDisp1', cascades[0].disp, 0);
  bindTex(progProbe, 'uNrm1',  cascades[0].nrm,  1);
  bindTex(progProbe, 'uDisp2', cascades[1].disp, 2);
  bindTex(progProbe, 'uNrm2',  cascades[1].nrm,  3);
  bindTex(progProbe, 'uJac',   jacTex, 4);
  gl.uniform1f(progProbe.u('uJT'), jFoam);
  gl.uniform1f(progProbe.u('uBreak'), brk);
  gl.uniform1f(progProbe.u('uHs'), hs);
  gl.uniform2f(progProbe.u('uWd'), Math.cos(wind), Math.sin(wind));
  gl.uniform1f(progProbe.u('uL1'), L1);
  gl.uniform1f(progProbe.u('uL2'), L2);
  gl.uniform2f(progProbe.u('uP'), 0, 0);
  gl.uniform2f(progProbe.u('uCamP'), cam[0], cam[2]);
  fullscreen();
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, probePBO);
  gl.readPixels(0, 0, 3, 1, gl.RGBA, gl.FLOAT, 0);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  probeFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  probeReqTime = time;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

/* Поворот вектора v так, как (0,1,0) поворачивается в нормаль n (формула Родрига) */
function tiltToNormal(v, n){
  const s = Math.hypot(n[2], n[0]);                     /* |(0,1,0) × n| = sin угла */
  if (s < 1e-6) return v;
  const k = [n[2] / s, 0, -n[0] / s], c = n[1];
  const kv = cross(k, v), kd = dot(k, v);
  return [v[0]*c + kv[0]*s + k[0]*kd*(1-c), v[1]*c + kv[1]*s + k[1]*kd*(1-c), v[2]*c + kv[2]*s + k[2]*kd*(1-c)];
}
