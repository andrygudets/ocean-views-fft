/* The ocean on WebGPU: what it gets from its host. The core (this file to js/webgpu/api.js) is the body of the asynchronous generator createOceanSteps(device, host): it knows neither the page nor the
   canvas. device — a GPUDevice, that of the host; host.fail(text) — shows an error (the ocean throws right after it), host.L(en, ru) — picks the language of the messages.
   In the files of the core await may stand at the top level */
const L = host.L || (en => en);
function fail(msg){ if (host.fail) host.fail(msg); throw new Error(msg); }

/* What the checks of WebGPU find after a call has gone out: only the first one is shown, the others mostly follow from it */
let gpuWrong = false;
function gpuError(e){
  e.preventDefault();
  console.error('WebGPU: ' + e.error.message);
  if (gpuWrong || !host.fail) return;
  gpuWrong = true;
  host.fail(L('WebGPU error: ', 'Ошибка WebGPU: ') + e.error.message);
}
device.addEventListener('uncapturederror', gpuError);
