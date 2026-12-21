/* Зонд поверхности воды: смещение и наклоны под лодкой и высота поверхности над камерой.
   Зонд: 3×1 RGBA32F, чтение асинхронное (gpuReadback), без остановки GPU.
   Пиксель 0 — смещение под лодкой, 1 — наклоны под лодкой, 2 — высота поверхности над камерой. */
const probeTex = gpuTex('rgba32f', { filter: 'nearest', size: [3, 1] });
const probeFB = gpuTarget([probeTex], 3, 1);
const probeRead = gpuReadback(probeFB, 3, 1);
const probeOut = new Float32Array(12);
let probeFresh = false;
let camSurfY = 0;   /* высота поверхности воды над камерой, последний прочитанный замер */
/* Время кадра, в который запрос зонда отправлен (probeReqTime), и то же время для последнего
   прочитанного замера (probeTime): замер описывает воду в момент запроса, а читается на 1–3 кадра позже. */
let probeReqTime = 0, probeTime = 0;

/* Зонд поверхности под лодкой (точка покоя 0,0) и над камерой cam (массив x, y, z).
   Новый запрос — только когда прочитан прошлый. time — время кадра, запоминается как время запроса.
   wind — направление ветра, рад, brk — ползунок «Обрушение гребней»: высота над камерой — с козырьком. */
function probeSurface(cam, time, wind, brk){
  if (probeRead.pending()){
    if (probeRead.poll(probeOut)){
      probeFresh = true;
      probeTime = probeReqTime;
      camSurfY = probeOut[8];
    } else if (probeRead.pending()) return;   /* GPU ещё не дошёл — ждём следующего кадра */
  }
  gpuPass({ prog: progProbe, target: probeFB,
    tex: { uDisp1: cascades[0].disp, uNrm1: cascades[0].nrm, uDisp2: cascades[1].disp, uNrm2: cascades[1].nrm, uJac: jacTex },
    uni: { uJT: jFoam, uBreak: brk, uHs: hs, uWd: [Math.cos(wind), Math.sin(wind)], uL1: L1, uL2: L2,
           uP: [0, 0], uCamP: [cam[0], cam[2]] } });
  probeRead.request();
  probeReqTime = time;
}
