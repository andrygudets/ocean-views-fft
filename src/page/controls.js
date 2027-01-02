/* Camera, mouse, touch gestures, sliders and labels. */
/* The camera turns on the spot, as a head does. Its place is kept by the point that it looks at, (trip.x, cam.y, trip.z) at the distance dist, m: the water along the gaze; trip is in main.js, zoom — how many times narrower the angle of view
   is than the widest one. By that distance goes the speed (page/trip.js). Whatever moves or turns the eye counts the point anew by camTo. As the gaze rises from the tilt of the start to the horizon, the point comes to the eye, and above the horizon
   and in the water it is the eye itself */
const CAM_START = { yaw: -Math.PI / 2, pitch: 0.28, dist: 45, y: 0, zoom: 1 }, cam = { ...CAM_START };
const CAM_LOW = -10, CAM_FAR = 300, ZOOM_MAX = 2;   /* the lowest place of the eye; how far along the gaze the water may be, m */
/* The highest place of the eye, m: the water along its gaze is CAM_FAR away, 83 m up with the tilt of the start and with a flatter gaze, 300 m straight down. Higher up with a flat gaze the edge of the water mesh would be seen */
const camTop = () => CAM_FAR * Math.sin(Math.max(cam.pitch, CAM_START.pitch));
const camEye = () => [trip.x + cam.dist * Math.cos(cam.pitch) * Math.sin(cam.yaw), cam.y + cam.dist * Math.sin(cam.pitch), trip.z + cam.dist * Math.cos(cam.pitch) * Math.cos(cam.yaw)];
/* The way it looks */
const camGaze = () => [-Math.cos(cam.pitch) * Math.sin(cam.yaw), -Math.sin(cam.pitch), -Math.cos(cam.pitch) * Math.cos(cam.yaw)];
/* How far what it looks at is, for the eye at the height y, m: the water along the gaze, a gaze flatter than that of the start counts as that one */
const camReach = y => Math.min(CAM_FAR, Math.max(y, 0) / Math.sin(Math.max(cam.pitch, CAM_START.pitch)));
/* The eye goes to the place e and looks where it looked */
function camTo([x, y, z]){
  const d = cam.dist = camReach(y) * Math.min(1, Math.max(0, cam.pitch / CAM_START.pitch));
  cam.y = y - d * Math.sin(cam.pitch);
  trip.x = x - d * Math.cos(cam.pitch) * Math.sin(cam.yaw); trip.z = z - d * Math.cos(cam.pitch) * Math.cos(cam.yaw);
}
/* The mouse turns it; from high up a gaze that rises to the horizon brings the eye down to camTop */
function camTurn(yaw, pitch){
  const [x, y, z] = camEye();
  cam.yaw += yaw; cam.pitch = Math.min(1.5, Math.max(-1.5, cam.pitch + pitch));
  camTo([x, Math.min(y, camTop()), z]);
}
const BOAT_START = { yaw: Math.PI / 2, pitch: 0.0, eyeH: 3 }, boatCam = { ...BOAT_START };   /* on the boat: we look downwind (+x) */
const EYE_H = [2, 12];   /* the lowest and the highest eye on the boat, m over the water */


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
  if (factor > 0 && isFinite(factor)) cam.zoom = Math.min(ZOOM_MAX, Math.max(1, cam.zoom * factor));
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
    /* two fingers: the distance between them is the zoom */
    const d = pinchDistance();
    if (pinchDist > 0 && d > 0) zoomBy(d / pinchDist);
    pinchDist = d;
    return;
  }
  if (!dragging) return;
  const k = 0.005 / cam.zoom, dx = k * (e.clientX - lx), dy = k * (e.clientY - ly);
  if (ui.boat.checked){
    boatCam.yaw  -= dx;
    boatCam.pitch = Math.min(1.2, Math.max(-1.2, boatCam.pitch - dy));
  } else camTurn(-dx, dy);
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

/* Movement: W A S D or the arrows, up and down by Q and E or Page Up and Page Down, by the place of the key, so that it works in any layout: [to the right, along the gaze, up]. Home and End take the eye to its highest and
   its lowest place. They always belong to the camera, also when a slider or a list of the panel has the focus: otherwise the arrows seem broken after any touch of the settings. */
const MOVE_KEYS = { KeyW: [0, 1, 0], ArrowUp: [0, 1, 0], KeyS: [0, -1, 0], ArrowDown: [0, -1, 0], KeyA: [-1, 0, 0], ArrowLeft: [-1, 0, 0], KeyD: [1, 0, 0], ArrowRight: [1, 0, 0],
  KeyQ: [0, 0, 1], PageUp: [0, 0, 1], KeyE: [0, 0, -1], PageDown: [0, 0, -1] }, END_KEYS = { Home: 1, End: 0 };
const isMoveKey = e => e.code in MOVE_KEYS || e.code in END_KEYS;
const heldKeys = new Set();
window.addEventListener('keydown', e => {
  if (!isMoveKey(e) || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();   /* no scrolling, no move of a slider, no choice in a list */
  if (e.code in MOVE_KEYS) heldKeys.add(e.code);
  else if (!e.repeat) trip.goal = { y: (ui.boat.checked ? EYE_H : [CAM_LOW, camTop()])[END_KEYS[e.code]], t: 0 };
});
window.addEventListener('keyup', e => heldKeys.delete(e.code));
window.addEventListener('blur', () => heldKeys.clear());   /* the release of a key does not reach a page without the focus */
/* The stick of a touch screen: to the right and forward, −1…1. It holds its own finger, so another one on the water turns the camera meanwhile */
const stick = { r: 0, f: 0, id: null };
const stickEl = document.getElementById('stick'), STICK_R = 42;   /* travel of the knob, px */
function stickTo(e){
  let dx = 0, dy = 0;
  if (e){
    const b = stickEl.getBoundingClientRect();
    dx = (e.clientX - b.left - b.width / 2) / STICK_R; dy = (e.clientY - b.top - b.height / 2) / STICK_R;
    const l = Math.max(Math.hypot(dx, dy), 1);
    dx /= l; dy /= l;
  }
  stick.r = dx; stick.f = -dy;
  stickEl.classList.toggle('on', !!e);
  stickEl.firstElementChild.style.transform = 'translate(' + dx * STICK_R + 'px,' + dy * STICK_R + 'px)';
}
function stickEnd(e){
  if (e.pointerId !== stick.id) return;
  stick.id = null;
  stickTo(null);
}
stickEl.addEventListener('pointerdown', e => {
  if (stick.id !== null) return;
  stick.id = e.pointerId;
  try { stickEl.setPointerCapture(e.pointerId); } catch (_) {}
  stickTo(e);
});
stickEl.addEventListener('pointermove', e => { if (e.pointerId === stick.id) stickTo(e); });
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) stickEl.addEventListener(n, stickEnd);

/* Velocity asked for, m/s: [x, y, z]. Forward is where the camera looks, on the boat along the water. The farther what it looks at, the faster: 0.6 of that way per second; up and down — by the height, in a second as much again */
const BOAT_SPEED = 8, EYE_SPEED = 3;
function moveWish(){
  let r = 0, f = 0, u = 0;
  for (const k of heldKeys){ r += MOVE_KEYS[k][0]; f += MOVE_KEYS[k][1]; u += MOVE_KEYS[k][2]; }
  r = Math.sign(r); f = Math.sign(f); u = Math.sign(u);
  let p = 1;   /* share of the full speed: the square of the tilt of the stick, for slow movement near the water; a tenth of the tilt is idle */
  if (r === 0 && f === 0){
    r = stick.r; f = stick.f;
    const t = Math.hypot(r, f);
    if (t < 0.1) r = f = 0; else p = Math.pow((t - 0.1) / 0.9, 2);
  }
  const boat = ui.boat.checked, high = camEye()[1], yaw = boat ? boatCam.yaw : cam.yaw + Math.PI, fx = Math.sin(yaw), fz = Math.cos(yaw), g = boat ? [fx, 0, fz] : camGaze();
  const v = p * (boat ? BOAT_SPEED : Math.min(150, Math.max(3, 0.6 * camReach(high)))) / (Math.hypot(r, f) || 1), up = u * (boat ? EYE_SPEED : Math.min(150, Math.max(3, high)));
  return [(g[0] * f - fz * r) * v, g[1] * f * v + up, (g[2] * f + fx * r) * v];
}

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  zoomBy(Math.exp(-e.deltaY * 0.001));
}, { passive: false });

const ui = {};
['amp','fetch','swell','chop','wind','foam','sprayAmt','ftex','foamDecay','foamBreakup','glint','brk','sea','clar','silt','scat','glow','glowFrom','hour','speed','cloud','mist','moon','moonH','moonPh','rays','snow','plk','plkVar','cocco','bio','boat','hints','bottom','auto','wire','debug','wake','wakeShow','wakeSize','wakeDies','wakeRipple','wakeFar'].forEach(id => ui[id] = document.getElementById(id));
const labels = { amp:'vAmp', fetch:'vFetch', swell:'vSwell', chop:'vChop', wind:'vWind', foam:'vFoam', sprayAmt:'vSprayAmt', ftex:'vFtex', foamDecay:'vFoamDecay', foamBreakup:'vFoamBreakup', glint:'vGlint', brk:'vBrk', clar:'vClar', silt:'vSilt', scat:'vScat', glow:'vGlow', glowFrom:'vGlowFrom', hour:'vHour', speed:'vSpeed', cloud:'vCloud', mist:'vMist', moonH:'vMoonH', moonPh:'vMoonPh', rays:'vRays', snow:'vSnow', plk:'vPlk', plkVar:'vPlkVar', cocco:'vCocco', bio:'vBio', wakeSize:'vWakeSize', wakeDies:'vWakeDies', wakeRipple:'vWakeRipple', wakeFar:'vWakeFar' };
/* The waves of the bodies (flowSet, webgpu/scene/flow.js): a control and the field that it sets. wake switches all of them, wakeShow the lines where they are counted; the others show and set the numbers of the body whose water is counted now, each has its own (wake in the params of its module). The ocean on WebGL has none of them */
const WAKES = { wake: 'on', wakeShow: 'show', wakeSize: 'size', wakeDies: 'dies', wakeRipple: 'ripple', wakeFar: 'far' };
let wakesNow = null;   /* the numbers that the lines show; null — no body makes waves, and there are no lines */
/* Which field of the description of a scene (common/ocean/scenes.js) a control of the panel shows; the time is in clock */
const FIELDS = {
  amp: ['air', 'wind'], wind: ['air', 'dir'], cloud: ['air', 'cloud'], mist: ['air', 'mist'],
  fetch: ['waves', 'fetch'], swell: ['waves', 'swell'], chop: ['waves', 'chop'], brk: ['waves', 'brk'], glint: ['waves', 'glint'], glow: ['waves', 'glow'], glowFrom: ['waves', 'glowFrom'],
  foam: ['foam', 'amount'], ftex: ['foam', 'texture'], foamBreakup: ['foam', 'breakup'], foamDecay: ['foam', 'decay'], sprayAmt: ['foam', 'spray'],
  clar: ['water', 'secchi'], scat: ['water', 'scat'], rays: ['water', 'rays'], snow: ['water', 'snow'],
  plk: ['life', 'chl'], plkVar: ['life', 'patches'], cocco: ['life', 'chalk'], bio: ['life', 'glow'],
  bottom: ['floor', 'on'], silt: ['floor', 'silt'],
  moon: ['sky', 'moon'], moonH: ['sky', 'moonH'], moonPh: ['sky', 'moonPh'],
};
/* The control k has nothing to set in the sea chosen: the scene lacks its field (common/ocean/scenes.js), or that of the control it belongs to: without the moon its height and phase, without the glow of the crests its
   height. Its line is hidden and its value is not read */
const PART_OF = { moonH: 'moon', moonPh: 'moon', glowFrom: 'glow' };
function absent(k){ return ocean.lacks(seaNow, ...FIELDS[k]) || (k in PART_OF && absent(PART_OF[k])); }
/* The lines of what the sea has; the silt only while the floor is on */
function showLines(){
  for (const k in FIELDS) ui[k].closest('.row').style.display = absent(k) || (k === 'silt' && !ui.bottom.checked) ? 'none' : '';
  for (const k in WAKES) ui[k].closest('.row').style.display = wakesNow && (k === 'wake' || ui.wake.checked) ? '' : 'none';
  ui.hints.closest('.row').style.display = ocean.places({ ...seaNow, floor: { ...seaNow.floor, on: true } }).length ? '' : 'none';   /* also while the floor is switched off */
  showGroups();
}
/* A group without a visible line is hidden with its title. The lines of the objects come and go by themselves (page/objectspanel.js) */
function showGroups(){
  for (const g of document.querySelectorAll('#panel .group')) g.style.display = [...g.querySelectorAll('.row')].some(r => r.style.display !== 'none') ? '' : 'none';
}
/* Chlorophyll at the position plk of its slider, mg/m³: the cube of the position, 10 at the end. The colour of the water changes most at the lowest values, and
   a linear slider turned the water green at its first steps; chlPos — the position for a value */
function chlOf(plk){ return 10 * Math.pow(plk, 3); }
function chlPos(chl){ return Math.cbrt(chl / 10); }
/* Night glow at the position x of its slider, cells/ml: 0 — none, then from 0.01 to 300 by equal ratios; glowPos — the position for a number of cells */
function glowCells(x){ return x > 0 ? 0.01 * Math.pow(30000, x) : 0; }
function glowPos(n){ return n > 0 ? Math.log(n / 0.01) / Math.log(30000) : 0; }
const SCALES = { plk: [chlOf, chlPos], bio: [glowCells, glowPos] };   /* sliders with a scale of their own: value of a position, position of a value */
/* The list of the seas is that of the ocean (src/scenes); the names go into the dictionary, so that the language switch changes them as the rest of the panel */
for (const { name, title } of ocean.scenes){
  const o = document.createElement('option');
  o.value = name; o.dataset.i18n = 'scene.' + name; o.textContent = L(...title);
  I18N[o.dataset.i18n] = title;
  ui.sea.append(o);
}
/* The panel is filled from the description of a scene, the markup has only the ranges; the sea at the start, the view toggles and the speed of time belong to the page */
const PAGE_SETTINGS = { sea: 'surin', boat: false, hints: false, wire: false, debug: false, auto: true, speed: 8 };
function fill(S, keep = []){
  for (const k in ui) if (k in S && !keep.includes(k)) ui[k][ui[k].type === 'checkbox' ? 'checked' : 'value'] = S[k];
}
/* Values of the controls for the description D */
function panelOf(D){
  const S = {};
  for (const k in FIELDS){ const [part, field] = FIELDS[k], v = D[part][field]; S[k] = SCALES[k] ? SCALES[k][1](v) : v; }
  return S;
}
/* Local solar time of the scene: hour — 0…24, day — whole days since the start (phase of the moon, stars). The slider shows it rounded. */
const clock = { hour: 0, day: 0 };
function hourText(h){
  const m = Math.floor(h * 60 + 0.01) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}
let seaNow = ocean.scene(PAGE_SETTINGS.sea);   /* description of the sea chosen; readSettings keeps it equal to the panel */
clock.hour = seaNow.time.hour;
fill({ ...panelOf(seaNow), ...PAGE_SETTINGS, hour: clock.hour });
/* Sun and moon now, for the sea chosen; the moon as the panel sets it */
function skyNow(){ return ocean.sky(readSettings()); }
/* By the calendar the sliders of the moon only show where it is, as the slider of the time does; touched, they take over (below) */
function moonShow(){
  if (ui.moon.value !== 'auto') return;
  const c = skyNow(), h = Math.round(Math.asin(c.moon[1]) * 180 / Math.PI), l = +c.lit.toFixed(2);
  if (+ui.moonPh.value !== l || moonShow.h !== h){
    ui.moonH.value = moonShow.h = h;
    ui.moonPh.value = l;
    document.getElementById(labels.moonH).textContent = h;
    document.getElementById(labels.moonPh).textContent = l;
  }
}
/* one frame of dt seconds: the «Speed of time» slider, 1 — real time */
function clockStep(dt){
  clock.hour += dt * parseFloat(ui.speed.value) / 3600;
  if (clock.hour >= 24){ clock.hour -= 24; clock.day++; }
  const s = String(Math.floor(clock.hour * 20) / 20);
  if (ui.hour.value !== s) ui.hour.value = s;
  moonShow();
  const t = hourText(clock.hour), el = document.getElementById(labels.hour);
  if (el.textContent !== t) el.textContent = t;
}
/* Text of a value: no more than two decimals. Foam is shown to its usual amount (0.015 of the slider): 1 — usual, 2 — twice as much */
function valueText(k){
  if (k === 'hour') return hourText(clock.hour);
  const x = parseFloat(ui[k].value), v = SCALES[k] ? SCALES[k][0](x) : x / (k === 'foam' ? 0.015 : 1);
  return String(+v.toFixed(2)) + (k === 'speed' ? '×' : '');
}
/* The sliders of the waves go no farther than this sea does (seaMost, common/ocean/settings.js), with the corals shown or without; a slider that stands beyond its new end goes back to it by itself. In every frame, by readSettings: the corals are switched elsewhere */
function limitLines(D){
  const most = ocean.most(D, !sceneObjects.grown());
  for (const [k, name] of [['amp', 'wind'], ['fetch', 'fetch'], ['swell', 'swell']]) if (+ui[k].max !== most[name]){ ui[k].max = most[name]; document.getElementById(labels[k]).textContent = valueText(k); }
}
function refreshLabels(){
  for (const k in labels) document.getElementById(labels[k]).textContent = valueText(k);
  showLines();
  moonShow.h = NaN;
  moonShow();
}
/* The description of the sea with the values of the panel and the clock written into it — the only thing the ocean knows about the panel. What the scene lacks stays as the description has it */
function readSettings(){
  limitLines(seaNow);
  if (ocean.wakes && wakesNow !== ocean.wakes.now) showWakes();
  for (const k in FIELDS){
    if (absent(k)) continue;
    const e = ui[k], [part, field] = FIELDS[k], v = e.type === 'checkbox' ? e.checked : e.type === 'range' ? parseFloat(e.value) : e.value;
    seaNow[part][field] = SCALES[k] ? SCALES[k][0](v) : v;
  }
  seaNow.time.hour = clock.hour; seaNow.time.day = clock.day;
  return seaNow;
}
/* Choosing a sea loads its description (scenes.js): a typical day there, what it does not name returns to the defaults of the root. Nothing of the sea before is kept, neither the time and the moon nor the view: every sea opens
   as if the page had just been opened with it, only the language stays. The camera turns to the light, 25° aside from the sun (or the moon at night). */
function applySea(){
  seaNow = ocean.scene(ui.sea.value);
  clock.hour = seaNow.time.hour; clock.day = seaNow.time.day;
  limitLines(seaNow);   /* before the values: under the limits of the sea before they would be cut */
  fill({ ...panelOf(seaNow), ...PAGE_SETTINGS, hour: clock.hour }, ['sea']);
  Object.assign(cam, CAM_START); Object.assign(boatCam, BOAT_START);
  const c = skyNow();
  const b = c.sun[1] > -0.1 ? c.sun : (c.moon[1] > 0 ? c.moon : null);
  if (b){
    const a = Math.atan2(b[2], b[0]) - 25 * Math.PI / 180;
    cam.yaw = Math.atan2(-Math.cos(a), -Math.sin(a));
    boatCam.yaw = Math.atan2(Math.cos(a), Math.sin(a));
  }
  refreshLabels();
}
ui.sea.addEventListener('change', () => {   /* under the cover: what stands in the scene is made first, by steps (loading.js) */
  const { objects } = ocean.scene(ui.sea.value);
  loading.change(sceneObjects.make(objects), () => { sceneObjects.choose(objects); applySea(); startAnew(); });
});
ui.hour.addEventListener('input', () => { clock.hour = Math.min(parseFloat(ui.hour.value), 23.999); });
for (const k of ['moonH', 'moonPh']) ui[k].addEventListener('input', () => { ui.moon.value = 'manual'; });   /* before refreshLabels: by the calendar it would take the value back */
function showWakes(){
  wakesNow = ocean.wakes.now;
  if (wakesNow) for (const k in WAKES) if (ui[k].type !== 'checkbox') ui[k].value = wakesNow[WAKES[k]];
  refreshLabels();
}
if (ocean.wakes){
  for (const k in WAKES) if (ui[k].type === 'checkbox') ui[k].checked = ocean.wakes[WAKES[k]];
  for (const k in WAKES) ui[k].addEventListener('input', () => {
    if (ui[k].type === 'checkbox') ocean.wakes[WAKES[k]] = ui[k].checked; else if (wakesNow) wakesNow[WAKES[k]] = +ui[k].value;
    still.view = 'changed';   /* on pause the frame is drawn anew (page/main-webgpu.js) */
  });
}
Object.values(ui).forEach(el => el.addEventListener('input', refreshLabels));
refreshLabels();
applySea();
/* What stands in the first sea is made by steps too, at the end of the bar of the start */
loading.change(sceneObjects.make(seaNow.objects), () => sceneObjects.choose(seaNow.objects), 0.9);

/* A short list of the formats and options the graphics card picked, at the bottom of the expanded panel;
   in the current language. */
function showGpuInfo(){
  const el = document.getElementById('gpuinfo');
  if (!el) return;
  const names = { rgba32f: 'RGBA32F', rgba16f: 'RGBA16F', rg16f: 'RG16F', r16f: 'R16F', rgba8: 'RGBA8', r8: 'R8' };
  const gpu = ocean.gpu, cap = gpu.formats, used = gpu.used;
  const yes = v => v ? L('yes', 'да') : L('no', 'нет');
  const noMip = k => cap[k].mip ? '' : L(' (no mip)', ' (без mip)');
  const aniso = ['rgba32f', 'rgba16f', 'r16f'].some(k => cap[k].aniso);
  const plume = names[used.plume] + (used.plumeEnc ? L(' (8 bit)', ' (8 бит)') : (used.plumeManual ? L(' (manual)', ' (вручную)') : ''));
  const bits = k => (cap[k].render ? 1 : 0) + '' + (cap[k].linear ? 1 : 0) + '' +
    (cap[k].mip ? 1 : 0) + '' + (cap[k].aniso ? 1 : 0);
  const test = [['rgba32f', '32F'], ['rgba16f', '16F'], ['rg16f', 'RG16F'],
    ['r16f', 'R16F'], ['rgba8', 'RGBA8'], ['r8', 'R8']].map(([k, n]) => n + ' ' + bits(k)).join(' · ');
  el.textContent = [
    L('Displacement: ', 'Смещение: ') + names[used.disp] + noMip(used.disp) +
      L(' · Normals: ', ' · Нормали: ') + names[used.norm] + noMip(used.norm) +
      L(' · Foam: ', ' · Пена: ') + names[used.foam] + noMip(used.foam) +
      L(' · Spray: ', ' · Брызги: ') + names[used.spray] +
      L(' · Plumes: ', ' · Шлейфы: ') + plume,
    'Mip: ' + yes(cap[used.disp].mip && cap[used.norm].mip && cap[used.foam].mip) +
      L(' · Anisotropy: ', ' · Анизотропия: ') + (aniso ? '8×' : L('no', 'нет')),
    L('Test (render/filter/mip/aniso): ', 'Тест (рендер/фильтр/mip/аниз): ') + test +
      L(' · 32F linear: ', ' · 32F лин: ') + yes(gpu.floatLinear) +
      L(' · math: ', ' · мат: ') + (gpu.mathOK ? 'ok' : L('fail', 'сбой')) + ' (' + gpu.precFloat + '/' + gpu.precInt + ')'
  ].join('\n');
}
showGpuInfo();

const panelEl = document.getElementById('panel');
const panelFab = document.getElementById('panelFab');
const panelToggle = document.getElementById('panelToggle'), panelHide = document.getElementById('panelHide');
const advanced = document.getElementById('advanced');
const panelFoot = document.getElementById('panelFoot');
let desktopExpanded = false, panelShown = false;   /* the page starts with the panel hidden behind its button */
/* The whole panel hides behind one button in the corner. On a phone it is either hidden or full; elsewhere it opens short, with the sea and the view, and the rest by its button.
   Phone: a short screen catches landscape, a narrow one portrait; a large touch target is a tablet. */
const phoneMQ = window.matchMedia('(max-width: 600px), (max-height: 500px), (pointer: coarse) and (max-width: 1024px)');
function syncPanel(){
  const phone = phoneMQ.matches, full = panelShown && (phone || desktopExpanded);
  document.body.classList.toggle('phone', phone);
  panelEl.hidden = !panelShown;
  panelFab.hidden = panelShown;
  panelFab.setAttribute('aria-expanded', panelShown ? 'true' : 'false');
  panelHide.hidden = phone;   /* there the other button does it */
  panelEl.classList.toggle('open', full && !phone);
  advanced.hidden = panelFoot.hidden = !full;
  panelToggle.textContent = phone ? L('Collapse', 'Свернуть') : full ? L('Less', 'Меньше') : L('More', 'Больше');
  panelToggle.setAttribute('aria-controls', phone ? 'panel' : 'advanced');
  panelToggle.setAttribute('aria-expanded', full ? 'true' : 'false');
}
panelToggle.addEventListener('click', () => {
  if (phoneMQ.matches) panelShown = false;
  else desktopExpanded = !desktopExpanded;
  syncPanel();
});
panelHide.addEventListener('click', () => { panelShown = false; syncPanel(); });
panelFab.addEventListener('click', () => {
  panelShown = true;
  syncPanel();
  panelEl.querySelector('.panel-scroll').scrollTop = 0;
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

/* Pause: waves, foam, spray, clouds and the time of day stand still, the camera and the settings stay live (main.js) */
let paused = false;
const pauseBtn = document.getElementById('pause');
/* The space bar pauses and goes on, whatever has the focus: a button in focus is not pressed by it */
for (const n of ['keydown', 'keyup']) window.addEventListener(n, e => {
  if (e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  if (n === 'keydown' && !e.repeat) pauseBtn.click();
});
pauseBtn.addEventListener('click', () => {
  paused = !paused;
  pauseBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
  pauseBtn.dataset.i18nTitle = pauseBtn.dataset.i18nAria = paused ? 'resume' : 'pause';
  const [en, ru] = I18N[pauseBtn.dataset.i18nTitle];
  pauseBtn.title = L(en, ru);
  pauseBtn.setAttribute('aria-label', pauseBtn.title);
});
