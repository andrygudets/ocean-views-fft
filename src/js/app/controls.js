/* Камера, мышь, ползунки и подписи. */
const cam = { yaw: -Math.PI / 2, pitch: 0.28, dist: 45 };
let dragging = false, lx = 0, ly = 0;
canvas.addEventListener('pointerdown', e => { dragging = true; lx = e.clientX; ly = e.clientY; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointerup',   () => { dragging = false; });
const boatCam = { yaw: Math.PI / 2, pitch: 0.0, eyeH: 3 };   /* на лодке: смотрим по ветру (+x) */
canvas.addEventListener('pointermove', e => {
  if (!dragging) return;
  const dx = e.clientX - lx, dy = e.clientY - ly;
  if (ui.boat.checked){
    boatCam.yaw  -= dx * 0.005;
    boatCam.pitch = Math.min(1.2, Math.max(-1.2, boatCam.pitch - dy * 0.005));
  } else {
    cam.yaw   -= dx * 0.005;
    cam.pitch += dy * 0.005;
  }
  lx = e.clientX; ly = e.clientY;
});
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  if (ui.boat.checked) boatCam.eyeH = Math.min(12, Math.max(2, boatCam.eyeH * Math.exp(e.deltaY * 0.001)));
  else cam.dist = Math.min(300, Math.max(1.5, cam.dist * Math.exp(e.deltaY * 0.001)));
}, { passive: false });

const ui = {};
['amp','fetch','chop','wind','foam','spray','sprayAmt','ftex','foamDecay','foamBreakup','rip','brk','el','az','cloud','fog','mist','boat','bottom','auto','wire'].forEach(id => ui[id] = document.getElementById(id));
const labels = { amp:'vAmp', fetch:'vFetch', chop:'vChop', wind:'vWind', foam:'vFoam', sprayAmt:'vSprayAmt', ftex:'vFtex', foamDecay:'vFoamDecay', foamBreakup:'vFoamBreakup', rip:'vRip', brk:'vBrk', el:'vEl', az:'vAz', cloud:'vCloud', fog:'vFog', mist:'vMist' };
function refreshLabels(){
  for (const k in labels) document.getElementById(labels[k]).textContent = ui[k].value;
}
let specDirty = true;
['amp','fetch','wind','bottom'].forEach(id => ui[id].addEventListener('input', () => { specDirty = true; }));
Object.values(ui).forEach(el => el.addEventListener('input', refreshLabels));
refreshLabels();
const infoEl = document.getElementById('info');
