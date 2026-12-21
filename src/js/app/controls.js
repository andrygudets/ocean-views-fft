/* Камера, мышь, тач-жесты, ползунки и подписи. */
const cam = { yaw: -Math.PI / 2, pitch: 0.28, dist: 45 };
const boatCam = { yaw: Math.PI / 2, pitch: 0.0, eyeH: 3 };   /* на лодке: смотрим по ветру (+x) */

const pointers = new Map();
let dragging = false, lx = 0, ly = 0, pinchDist = 0;

function twoPointers(){
  const it = pointers.values();
  const a = it.next().value, b = it.next().value;
  return b ? [a, b] : null;
}
function pinchDistance(){
  const p = twoPointers();
  return p ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0;
}
function zoomBy(factor){
  if (!(factor > 0) || !isFinite(factor)) return;
  if (ui.boat.checked) boatCam.eyeH = Math.min(12, Math.max(2, boatCam.eyeH / factor));
  else cam.dist = Math.min(300, Math.max(1.5, cam.dist / factor));
}

canvas.addEventListener('pointerdown', e => {
  /* левая и средняя кнопки мыши вращают камеру */
  if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  if (pointers.size === 1){
    dragging = true; lx = e.clientX; ly = e.clientY; pinchDist = 0;
  } else {
    dragging = false; pinchDist = pinchDistance();
  }
});
canvas.addEventListener('mousedown', e => {
  if (e.button === 1) e.preventDefault();   /* средняя кнопка: без автопрокрутки и вставки */
});
canvas.addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  p.x = e.clientX; p.y = e.clientY;
  if (pointers.size >= 2){
    /* два пальца: расстояние между ними масштабирует камеру */
    const d = pinchDistance();
    if (pinchDist > 0 && d > 0) zoomBy(d / pinchDist);
    pinchDist = d;
    return;
  }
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
function endPointer(e){
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (pointers.size === 0){
    dragging = false; pinchDist = 0;
  } else if (pointers.size === 1){
    const p = pointers.values().next().value;
    lx = p.x; ly = p.y; dragging = true; pinchDist = 0;
  } else {
    dragging = false; pinchDist = pinchDistance();
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('lostpointercapture', endPointer);

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  zoomBy(Math.exp(-e.deltaY * 0.001));
}, { passive: false });

const ui = {};
['amp','fetch','chop','wind','foam','sprayAmt','ftex','foamDecay','foamBreakup','rip','glint','brk','sea','clar','scat','el','az','cloud','fog','mist','boat','bottom','auto','wire'].forEach(id => ui[id] = document.getElementById(id));
const labels = { amp:'vAmp', fetch:'vFetch', chop:'vChop', wind:'vWind', foam:'vFoam', sprayAmt:'vSprayAmt', ftex:'vFtex', foamDecay:'vFoamDecay', foamBreakup:'vFoamBreakup', rip:'vRip', glint:'vGlint', brk:'vBrk', clar:'vClar', scat:'vScat', el:'vEl', az:'vAz', cloud:'vCloud', fog:'vFog', mist:'vMist' };
function refreshLabels(){
  for (const k in labels) document.getElementById(labels[k]).textContent = ui[k].value;
}
let specDirty = true;
['amp','fetch','wind','bottom'].forEach(id => ui[id].addEventListener('input', () => { specDirty = true; }));
/* Смена моря сбрасывает настройки к значениям по умолчанию (из разметки), кроме ветра (скорость и направление)
   и переключателей вида (камера на лодке, солнце само, сетка). Своё у моря — прозрачность: видимость диска его
   типа воды (seas.js). Дно выключено: его включают галкой. Дно меняет глубину, а с ней дисперсию волн. */
const SEA_KEEP = ['amp', 'wind', 'sea', 'boat', 'auto', 'wire'];
function applySea(){
  const s = SEAS[ui.sea.value];
  for (const k in ui){
    if (SEA_KEEP.includes(k)) continue;
    const e = ui[k];
    if (e.type === 'checkbox') e.checked = e.defaultChecked;
    else if (e.type === 'range') e.value = e.defaultValue;
  }
  ui.clar.value = Math.round(secchiOf(s.type) * 2) / 2;
  specDirty = true;
  refreshLabels();
}
ui.sea.addEventListener('change', applySea);
Object.values(ui).forEach(el => el.addEventListener('input', refreshLabels));
refreshLabels();
applySea();

/* Короткий набор форматов и опций, выбранных видеокартой, внизу развёрнутой панели. */
{
  const el = document.getElementById('gpuinfo');
  if (el){
    const names = { rgba32f: 'RGBA32F', rgba16f: 'RGBA16F', rg16f: 'RG16F', r16f: 'R16F', rgba8: 'RGBA8', r8: 'R8' };
    const cap = gpu.formats;
    const noMip = k => cap[k].mip ? '' : ' (без mip)';
    const aniso = ['rgba32f', 'rgba16f', 'r16f'].some(k => cap[k].aniso);
    const plume = names[plumeKey] + (plumeEnc ? ' (8 бит)' : (plumeManual ? ' (вручную)' : ''));
    const bits = k => (cap[k].render ? 1 : 0) + '' + (cap[k].linear ? 1 : 0) + '' +
      (cap[k].mip ? 1 : 0) + '' + (cap[k].aniso ? 1 : 0);
    const test = [['rgba32f', '32F'], ['rgba16f', '16F'], ['rg16f', 'RG16F'],
      ['r16f', 'R16F'], ['rgba8', 'RGBA8'], ['r8', 'R8']].map(([k, n]) => n + ' ' + bits(k)).join(' · ');
    el.textContent = [
      'Смещение: ' + names[dispKey] + noMip(dispKey) +
        ' · Нормали: ' + names[mipRGBAKey] + noMip(mipRGBAKey) +
        ' · Пена: ' + names[foamKey] + noMip(foamKey) +
        ' · Брызги: ' + names[sprayKey] +
        ' · Шлейфы: ' + plume,
      'Mip: ' + (cap[dispKey].mip && cap[mipRGBAKey].mip && cap[foamKey].mip ? 'да' : 'нет') +
        ' · Анизотропия: ' + (aniso ? '8×' : 'нет'),
      'Тест (рендер/фильтр/mip/аниз): ' + test +
        ' · 32F лин: ' + (gpu.floatLinear ? 'да' : 'нет') +
        ' · мат: ' + (gpu.mathOK ? 'ok' : 'сбой') + ' (' + gpu.precFloat + '/' + gpu.precInt + ')'
    ].join('\n');
  }
}

const panelEl = document.getElementById('panel');
const panelFab = document.getElementById('panelFab');
const panelToggle = document.getElementById('panelToggle');
const advanced = document.getElementById('advanced');
const panelFoot = document.getElementById('panelFoot');
let desktopExpanded = false, phoneOpen = false;
/* Телефон: панель целиком свёрнута в одну кнопку в углу. Короткий экран ловит ландшафт,
   узкий — портрет; крупный тач — планшет. */
const phoneMQ = window.matchMedia('(max-width: 600px), (max-height: 500px), (pointer: coarse) and (max-width: 1024px)');
function syncPanel(){
  const phone = phoneMQ.matches;
  document.body.classList.toggle('phone', phone);
  if (phone){
    panelEl.hidden = !phoneOpen;
    panelFab.hidden = phoneOpen;
    advanced.hidden = !phoneOpen;
    panelFoot.hidden = !phoneOpen;
    panelEl.classList.remove('open');
    panelToggle.textContent = 'Свернуть';
    panelToggle.setAttribute('aria-controls', 'panel');
    panelToggle.setAttribute('aria-expanded', phoneOpen ? 'true' : 'false');
    panelFab.setAttribute('aria-expanded', phoneOpen ? 'true' : 'false');
  } else {
    panelEl.hidden = false;
    panelFab.hidden = true;
    panelEl.classList.toggle('open', desktopExpanded);
    advanced.hidden = !desktopExpanded;
    panelFoot.hidden = !desktopExpanded;
    panelToggle.textContent = desktopExpanded ? 'Свернуть' : 'Настройки';
    panelToggle.setAttribute('aria-controls', 'advanced');
    panelToggle.setAttribute('aria-expanded', desktopExpanded ? 'true' : 'false');
    panelFab.setAttribute('aria-expanded', 'false');
  }
}
panelToggle.addEventListener('click', () => {
  if (phoneMQ.matches) phoneOpen = !phoneOpen;
  else desktopExpanded = !desktopExpanded;
  syncPanel();
});
panelFab.addEventListener('click', () => {
  phoneOpen = true;
  panelEl.querySelector('.panel-scroll').scrollTop = 0;
  syncPanel();
});
if (phoneMQ.addEventListener) phoneMQ.addEventListener('change', syncPanel);
else phoneMQ.addListener(syncPanel);
syncPanel();
