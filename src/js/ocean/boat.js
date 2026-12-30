/* Water surface probe: displacement and slopes under the boat and surface height above the camera.
   Probe: 3×1 RGBA32F, read asynchronously (gpuReadback), without stopping the GPU.
   Pixel 0 — displacement under the boat, 1 — slopes under the boat, 2 — surface height above the camera.
   In what is left of them: the shift of the water by the long waves and by the short ones (probe.frag). */
const probeTex = gpuTex('rgba32f', { filter: 'nearest', size: [3, 1] });
const probeFB = gpuTarget([probeTex], 3, 1);
const probeRead = gpuReadback(probeFB, 3, 1);
const probeOut = new Float32Array(12);
let probeFresh = false;
let camSurfY = 0;   /* water surface height above the camera, last read sample */
/* Frame time at which the probe request was sent (probeReqTime), and the same for the last
   read sample (probeTime): the sample describes the water at request time and is read 1–3 frames later. */
let probeReqTime = 0, probeTime = 0;

/* Surface probe under the boat (rest point at, array x, z) and above the camera cam (array x, y, z).
   A new request only after the previous one is read. time — frame time, stored as request time.
   wind — wind direction, rad, brk — the «Crest breaking» slider: height above the camera includes the lip. */
function probeSurface(at, cam, time, wind, brk){
  if (probeRead.pending()){
    if (probeRead.poll(probeOut)){
      probeFresh = true;
      probeTime = probeReqTime;
      camSurfY = probeOut[8];
    } else if (probeRead.pending()) return;   /* the GPU has not got there yet — wait for the next frame */
  }
  gpuPass({ prog: progProbe, target: probeFB,
    tex: { uDisp1: cascades[0].disp, uDisp2: cascades[1].disp, uWaves: waveTex, uDisp3: cascades[2].disp, uJac: jacTex },
    uni: { uJT: jFoam, uBreak: brk, uHs: hs, uHsW: hsWind, uWd: [Math.cos(wind), Math.sin(wind)], uL1: L1,
           uP: at, uCamP: [cam[0], cam[2]] } });
  probeRead.request();
  probeReqTime = time;
}
