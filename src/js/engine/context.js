/* Холст, сообщение об ошибке, устройство WebGPU и контекст холста. */
const canvas = document.getElementById('c');
const errBox = document.getElementById('err');
function showError(msg){ errBox.style.display = 'flex'; errBox.textContent = msg; }
function fail(msg){ showError(msg); throw new Error(msg); }

let device = null, gpuCtx = null, canvasFormat = 'rgba8unorm';
/* линейная фильтрация 32-битных float-текстур: без неё смещение хранится в 16 битах */
let floatLinear = false;
let samplerRepeat = null, samplerClamp = null;

async function initGPU(){
  if (!navigator.gpu) fail('WebGPU недоступен в этом браузере.');
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) fail('Не удалось получить GPU-адаптер WebGPU: браузер не нашёл подходящую видеокарту.');
  const requiredFeatures = [];
  if (adapter.features.has('float32-filterable')){
    requiredFeatures.push('float32-filterable');
    floatLinear = true;
  }
  /* сборка FFT пишет 4 цели (RGBA32F + RGBA16F + RGBA32F + RGBA16F = 48 байт на пиксель) */
  const needCol = 48;
  const maxCol = adapter.limits.maxColorAttachmentBytesPerSample;
  if (maxCol < needCol)
    fail('Видеокарта не поддерживает ' + needCol + ' байт цветовых целей на пиксель (есть ' + maxCol + ').');
  const requiredLimits = { maxColorAttachmentBytesPerSample: maxCol };
  device = await adapter.requestDevice({ requiredFeatures, requiredLimits });
  device.lost.then(info => {
    if (info.reason !== 'destroyed')
      errBox.style.display = 'flex', errBox.textContent = 'WebGPU-устройство потеряно: ' + info.message;
  });
  device.addEventListener('uncapturederror', e => console.error('WebGPU:', e.error.message));
  gpuCtx = canvas.getContext('webgpu');
  if (!gpuCtx) fail('WebGPU-контекст холста недоступен.');
  canvasFormat = navigator.gpu.getPreferredCanvasFormat();
  gpuCtx.configure({ device, format: canvasFormat, alphaMode: 'opaque' });
  samplerRepeat = device.createSampler({
    magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear',
    addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 8
  });
  samplerClamp = device.createSampler({
    magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear',
    addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge'
  });
}
