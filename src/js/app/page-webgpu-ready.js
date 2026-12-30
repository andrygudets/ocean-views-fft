/* The ocean on WebGPU is ready (js/app/page-webgpu.js, loading.js): the frame loop */
const ocean = loading.work.ready();
loading.show(0.9, 'loadFrame');
document.getElementById('pause').hidden = true;   /* there is nothing to stop yet */
function frame(){
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5), W = Math.max(Math.floor(canvas.clientWidth * dpr), 1), H = Math.max(Math.floor(canvas.clientHeight * dpr), 1);
  if (canvas.width !== W || canvas.height !== H){ canvas.width = W; canvas.height = H; }
  ocean.draw(context.getCurrentTexture());
  loading.frame(true);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
