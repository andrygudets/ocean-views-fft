/* Camera, mouse, touch gestures, sliders and labels. */
const cam = { yaw: -Math.PI / 2, pitch: 0.28, dist: 45 };
const boatCam = { yaw: Math.PI / 2, pitch: 0.0, eyeH: 3 };   /* on the boat: we look downwind (+x) */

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
  /* the left and middle mouse buttons rotate the camera */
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
  if (e.button === 1) e.preventDefault();   /* middle button: no autoscroll and no paste */
});
canvas.addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  p.x = e.clientX; p.y = e.clientY;
  if (pointers.size >= 2){
    /* two fingers: the distance between them scales the camera */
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
['amp','fetch','swell','chop','wind','foam','sprayAmt','ftex','foamDecay','foamBreakup','rip','glint','brk','sea','clar','silt','scat','glow','glowFrom','hour','speed','cloud','fog','mist','boat','bottom','auto','wire'].forEach(id => ui[id] = document.getElementById(id));
const labels = { amp:'vAmp', fetch:'vFetch', swell:'vSwell', chop:'vChop', wind:'vWind', foam:'vFoam', sprayAmt:'vSprayAmt', ftex:'vFtex', foamDecay:'vFoamDecay', foamBreakup:'vFoamBreakup', rip:'vRip', glint:'vGlint', brk:'vBrk', clar:'vClar', silt:'vSilt', scat:'vScat', glow:'vGlow', glowFrom:'vGlowFrom', hour:'vHour', speed:'vSpeed', cloud:'vCloud', fog:'vFog', mist:'vMist' };
/* Local solar time of the scene: hour — 0…24, day — whole days since the start (phase of the moon, stars). The slider shows it rounded. */
const clock = { hour: parseFloat(ui.hour.value), day: 0 };
function hourText(h){
  const m = Math.floor(h * 60 + 0.01) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}
/* one frame of dt seconds: the «Speed of time» slider, 1 — real time */
function clockStep(dt){
  clock.hour += dt * parseFloat(ui.speed.value) / 3600;
  if (clock.hour >= 24){ clock.hour -= 24; clock.day++; }
  const s = String(Math.floor(clock.hour * 20) / 20);
  if (ui.hour.value !== s) ui.hour.value = s;
  const t = hourText(clock.hour), el = document.getElementById(labels.hour);
  if (el.textContent !== t) el.textContent = t;
}
function refreshLabels(){
  for (const k in labels) document.getElementById(labels[k]).textContent =
    k === 'hour' ? hourText(clock.hour) : (k === 'speed' ? ui[k].value + '×' : ui[k].value);
}
/* Frame parameters — the only thing the rest of the code knows about the panel. The spectrum recomputes
   itself when the wind, the fetch, the direction, the swell or the depth change (ocean/simulate.js). */
function readParams(){
  const f = id => parseFloat(ui[id].value);
  const bottom = ui.bottom.checked;
  return {
    U: f('amp'),                              /* wind, m/s */
    F: f('fetch') * 1000,                     /* fetch, m */
    swell: f('swell'),                        /* swell height, m; its period and direction belong to the sea (seas.js) */
    swellT: swellPeriod(SEAS[ui.sea.value], f('swell')), swellDir: SEAS[ui.sea.value].swell[1] * Math.PI / 180,
    chop: f('chop'),
    wind: ui.wind.value * Math.PI / 180,      /* wind direction, rad */
    foam: f('foam'),
    /* foam decay, 1/s; the slider starts at 0.2, not 0: at 0 foam would never decay and would pile up forever */
    foamDecay: f('foamDecay'),
    foamBreakup: f('foamBreakup'),   /* foam breakup: 0 — solid until it decays, 0.5 — as before, 1 — clumps at once */
    sprayAmt: f('sprayAmt'),         /* amount of spray; 0 — no plumes and no haze */
    brk: f('brk'),
    depth: bottom ? floorDepthAt(f('amp'), f('fetch') * 1000, f('swell'), SEAS[ui.sea.value].floorDepth) : 2000,
    ftex: f('ftex'), rip: f('rip'), glint: f('glint'), scat: f('scat'), glow: f('glow'), glowFrom: f('glowFrom'),
    sea: ui.sea.value, clar: f('clar'), silt: f('silt'),
    hour: clock.hour, day: clock.day,         /* local solar time: sun, moon and stars (scene/celestial.js) */
    cloud: f('cloud'), fog: f('fog'), mist: f('mist'),
    bottom, wire: ui.wire.checked,
  };
}
/* Choosing a sea loads its profile: a typical summer day there (seas.js: set, clarity), the other settings return to the defaults of the
   markup. Kept are the time, its speed and the view toggles (boat camera, moving sun, wire). The camera turns to the light, 25° aside from the
   sun (or the moon at night), so that every sea opens with the same light. */
const SEA_KEEP = ['sea', 'hour', 'speed', 'boat', 'auto', 'wire'];
function applySea(){
  const s = SEAS[ui.sea.value];
  for (const k in ui){
    if (SEA_KEEP.includes(k)) continue;
    const e = ui[k], v = s.set[k];
    if (e.type === 'checkbox') e.checked = v !== undefined ? v : e.defaultChecked;
    else if (e.type === 'range') e.value = v !== undefined ? v : e.defaultValue;
  }
  ui.clar.value = s.secchi || Math.round(secchiOf(s.type) * 2) / 2;
  const c = celestial(s.lat, s.doy, clock.day, clock.hour);
  const b = c.sun[1] > -0.1 ? c.sun : (c.moon[1] > 0 ? c.moon : null);
  if (b){
    const a = Math.atan2(b[2], b[0]) - 25 * Math.PI / 180;
    cam.yaw = Math.atan2(-Math.cos(a), -Math.sin(a));
    boatCam.yaw = Math.atan2(Math.cos(a), Math.sin(a));
  }
  refreshLabels();
}
ui.sea.addEventListener('change', applySea);
ui.hour.addEventListener('input', () => { clock.hour = Math.min(parseFloat(ui.hour.value), 23.999); });
Object.values(ui).forEach(el => el.addEventListener('input', refreshLabels));
refreshLabels();
applySea();

/* A short list of the formats and options the graphics card picked, at the bottom of the expanded panel;
   in the current language. */
function showGpuInfo(){
  const el = document.getElementById('gpuinfo');
  if (!el) return;
  const names = { rgba32f: 'RGBA32F', rgba16f: 'RGBA16F', rg16f: 'RG16F', r16f: 'R16F', rgba8: 'RGBA8', r8: 'R8' };
  const cap = gpu.formats;
  const yes = v => v ? L('yes', 'да') : L('no', 'нет');
  const noMip = k => cap[k].mip ? '' : L(' (no mip)', ' (без mip)');
  const aniso = ['rgba32f', 'rgba16f', 'r16f'].some(k => cap[k].aniso);
  const plume = names[plumeKey] + (plumeEnc ? L(' (8 bit)', ' (8 бит)') : (plumeManual ? L(' (manual)', ' (вручную)') : ''));
  const bits = k => (cap[k].render ? 1 : 0) + '' + (cap[k].linear ? 1 : 0) + '' +
    (cap[k].mip ? 1 : 0) + '' + (cap[k].aniso ? 1 : 0);
  const test = [['rgba32f', '32F'], ['rgba16f', '16F'], ['rg16f', 'RG16F'],
    ['r16f', 'R16F'], ['rgba8', 'RGBA8'], ['r8', 'R8']].map(([k, n]) => n + ' ' + bits(k)).join(' · ');
  el.textContent = [
    L('Displacement: ', 'Смещение: ') + names[dispKey] + noMip(dispKey) +
      L(' · Normals: ', ' · Нормали: ') + names[mipRGBAKey] + noMip(mipRGBAKey) +
      L(' · Foam: ', ' · Пена: ') + names[foamKey] + noMip(foamKey) +
      L(' · Spray: ', ' · Брызги: ') + names[sprayKey] +
      L(' · Plumes: ', ' · Шлейфы: ') + plume,
    'Mip: ' + yes(cap[dispKey].mip && cap[mipRGBAKey].mip && cap[foamKey].mip) +
      L(' · Anisotropy: ', ' · Анизотропия: ') + (aniso ? '8×' : L('no', 'нет')),
    L('Test (render/filter/mip/aniso): ', 'Тест (рендер/фильтр/mip/аниз): ') + test +
      L(' · 32F linear: ', ' · 32F лин: ') + yes(gpu.floatLinear) +
      L(' · math: ', ' · мат: ') + (gpu.mathOK ? 'ok' : L('fail', 'сбой')) + ' (' + gpu.precFloat + '/' + gpu.precInt + ')'
  ].join('\n');
}
showGpuInfo();

const panelEl = document.getElementById('panel');
const panelFab = document.getElementById('panelFab');
const panelToggle = document.getElementById('panelToggle');
const advanced = document.getElementById('advanced');
const panelFoot = document.getElementById('panelFoot');
let desktopExpanded = false, phoneOpen = false;
/* Phone: the whole panel collapses into one button in the corner. A short screen catches landscape,
   a narrow one portrait; a large touch target is a tablet. */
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
    panelToggle.textContent = L('Collapse', 'Свернуть');
    panelToggle.setAttribute('aria-controls', 'panel');
    panelToggle.setAttribute('aria-expanded', phoneOpen ? 'true' : 'false');
    panelFab.setAttribute('aria-expanded', phoneOpen ? 'true' : 'false');
  } else {
    panelEl.hidden = false;
    panelFab.hidden = true;
    panelEl.classList.toggle('open', desktopExpanded);
    advanced.hidden = !desktopExpanded;
    panelFoot.hidden = !desktopExpanded;
    panelToggle.textContent = desktopExpanded ? L('Collapse', 'Свернуть') : L('Settings', 'Настройки');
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

/* Interface language (i18n.js): the flag buttons at the bottom of the panel; the choice is remembered */
function setLang(l){
  LANG = l;
  try { localStorage.setItem('oceanLang', l); } catch (_) {}
  applyLang();
  syncPanel();
  showGpuInfo();
}
for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => setLang(b.dataset.lang));
