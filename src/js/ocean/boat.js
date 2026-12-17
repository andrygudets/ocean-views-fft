/* Лодка: зонд поверхности воды (чтение через буфер копирования) и поворот взгляда по крену. */
/* Зонд: 3×1 RGBA32F, чтение через буфер копирования и mapAsync, без остановки GPU.
   Пиксель 0 — смещение под лодкой, 1 — наклоны под лодкой, 2 — высота поверхности над камерой. */
let probeTex = null, probeReadBuf = null;
const probeOut = new Float32Array(12);
let probePending = false, probeFresh = false, probeIssued = false;
let camSurfY = 0;   /* высота поверхности воды над камерой, последний прочитанный замер */
/* Время кадра, в который запрос зонда отправлен (probeReqTime), и то же время для последнего
   прочитанного замера (probeTime): замер описывает воду в момент запроса, а читается на 1–3 кадра позже. */
let probeReqTime = 0, probeTime = 0;
const boat = { ready: false, x: 0, y: 0, z: 0, sx: 0, sz: 0, tx: 0, ty: 0, tz: 0, tsx: 0, tsz: 0,
               vx: 0, vy: 0, vz: 0, vsx: 0, vsz: 0,   /* скорости целей по последним двум замерам, 1/с */
               ux: 0, uy: 0, uz: 0, usx: 0, usz: 0,   /* скорости пружин сглаживания, 1/с */
               tRead: 0 };                            /* время запроса последнего свежего замера, с */

function initBoat(){
  probeTex = makeTex('rgba32float', [3, 1], { usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  probeReadBuf = device.createBuffer({ size: 256, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  probePending = false; probeFresh = false; probeIssued = false;
  probeOut.fill(0); camSurfY = 0; probeReqTime = 0; probeTime = 0;
  boat.ready = false;
}

/* Зонд поверхности под лодкой (точка покоя 0,0) и над камерой cam (массив x, y, z).
   Новый запрос — только когда прочитан прошлый. time — время кадра, запоминается как время запроса. */
function probeSurface(enc, cam, time){
  if (probePending) return;
  probeData.fill(0);
  probeData[48] = L1; probeData[49] = L2; probeData[50] = N; probeData[51] = FOAM_N;
  probeData[72] = 0; probeData[73] = 0; probeData[74] = cam[0]; probeData[75] = cam[2];
  device.queue.writeBuffer(probeBuf, 0, probeData);
  const pass = beginPass(enc, [probeTex.level[0]]);
  pass.setPipeline(progProbe);
  pass.setBindGroup(0, probeG0);
  pass.setBindGroup(1, probeG1);
  pass.draw(4);
  pass.end();
  enc.copyTextureToBuffer(
    { texture: probeTex.tex, mipLevel: 0, origin: { x: 0, y: 0, z: 0 } },
    { buffer: probeReadBuf, offset: 0, bytesPerRow: 256, rowsPerImage: 1 },
    { width: 3, height: 1, depthOrArrayLayers: 1 }
  );
  probeReqTime = time;
  probeIssued = true;
  probePending = true;
}

/* Завершение чтения зонда после submit кадра. */
function finishProbeReadback(){
  probeIssued = false;
  probeReadBuf.mapAsync(GPUMapMode.READ).then(() => {
    const a = new Float32Array(probeReadBuf.getMappedRange(0, 48));
    probeOut.set(a);
    probeReadBuf.unmap();
    probeFresh = true;
    probeTime = probeReqTime;
    camSurfY = probeOut[8];
    probePending = false;
  }).catch(e => { console.error('Зонд: mapAsync:', e); probePending = false; });
}

/* Поворот вектора v так, как (0,1,0) поворачивается в нормаль n (формула Родрига) */
function tiltToNormal(v, n){
  const s = Math.hypot(n[2], n[0]);                     /* |(0,1,0) × n| = sin угла */
  if (s < 1e-6) return v;
  const k = [n[2] / s, 0, -n[0] / s], c = n[1];
  const kv = cross(k, v), kd = dot(k, v);
  return [v[0]*c + kv[0]*s + k[0]*kd*(1-c), v[1]*c + kv[1]*s + k[1]*kd*(1-c), v[2]*c + kv[2]*s + k[2]*kd*(1-c)];
}
