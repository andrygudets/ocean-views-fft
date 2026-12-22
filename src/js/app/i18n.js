/* Interface language: English (default) and Russian. The choice is made with the flag buttons at the bottom of the
   panel (controls.js) and is remembered in localStorage. The file is loaded first: the load-time error messages
   (fail) are written by LANG too. The markup (index.html) is written in English, so that the page reads even before
   the script; the source of the text is the I18N dictionary: a translated element has data-i18n — the dictionary key
   (text), data-i18n-aria — the key of the aria-label. */
let LANG = 'en';
try { if (localStorage.getItem('oceanLang') === 'ru') LANG = 'ru'; } catch (_) {}
/* A string in the current language: for text built in code */
function L(en, ru){ return LANG === 'ru' ? ru : en; }

const I18N = {
  title:       ['Ocean — WebGL2 FFT demo', 'Океан — WebGL2 FFT демо'],
  settings:    ['Settings', 'Настройки'],
  collapse:    ['Collapse', 'Свернуть'],
  head:        ['Ocean', 'Океан'],
  headSub:     ['(FFT, JONSWAP spectrum)', '(FFT, спектр JONSWAP)'],
  amp:         ['Wind speed, m/s', 'Скорость ветра, м/с'],
  fetch:       ['Fetch, km', 'Разгон волны, км'],
  swell:       ['Swell, m', 'Зыбь, м'],
  sea:         ['Sea', 'Море'],
  seaPacific:  ['Pacific Ocean (open)', 'Тихий океан (открытый)'],
  seaMed:      ['Mediterranean Sea', 'Средиземное море'],
  seaBlack:    ['Black Sea', 'Чёрное море'],
  seaCarib:    ['Caribbean Sea', 'Карибский бассейн'],
  seaSurin:    ['Surin (Andaman Sea)', 'Сурин (Андаманское море)'],
  boat:        ['Camera on a boat', 'Камера на лодке'],
  secWaves:    ['Waves', 'Волны'],
  wind:        ['Wind direction (0 — to the east)', 'Направление ветра (0 — на восток)'],
  chop:        ['Crest sharpness', 'Острота гребней'],
  rip:         ['Ripples', 'Рябь'],
  glint:       ['Sun glitter', 'Искры на воде'],
  brk:         ['Crest breaking', 'Обрушение гребней'],
  secFoam:     ['Foam and spray', 'Пена и брызги'],
  foam:        ['Foam', 'Пена'],
  sprayAmt:    ['Spray', 'Брызги'],
  ftex:        ['Foam texture', 'Фактура пены'],
  foamDecay:   ['Foam decay, 1/s', 'Таяние пены, 1/с'],
  foamBreakup: ['Foam breakup', 'Распад пены'],
  secWater:    ['Water', 'Вода'],
  clar:        ['Clarity (Secchi depth), m', 'Прозрачность (белый диск), м'],
  silt:        ['Silt from waves (with the floor)', 'Муть от волн (с дном)'],
  scat:        ['Light in water', 'Свет в толще'],
  glow:        ['Crest glow', 'Свечение гребней'],
  glowFrom:    ['Glow from height (0 — mid-wave)', 'Свечение от высоты (0 — середина волны)'],
  secSky:      ['Time, sky and fog', 'Время, небо и туман'],
  hour:        ['Time of day (solar)', 'Час суток (солнечное время)'],
  speed:       ['Speed of time', 'Ускорение времени'],
  cloud:       ['Cloud cover', 'Облачность'],
  fog:         ['Fog', 'Туман'],
  mist:        ['Sea spray haze (wind from 12 m/s)', 'Водяная пыль (при ветре от 12 м/с)'],
  secScene:    ['Scene', 'Сцена'],
  bottom:      ['Sea floor (type and depth by sea, light from waves)', 'Дно (тип и глубина — по морю, свет от волн)'],
  auto:        ['Time runs: sun, moon and stars move', 'Время идёт: солнце, луна и звёзды движутся'],
  wire:        ['Wireframe', 'Сетка (wireframe)'],
  hint:        ['Mouse: drag to rotate the camera, wheel to zoom. On the boat: mouse looks around, wheel sets the eye ' +
                'height above the water. Touch: one finger rotates, two zoom in or out. A short fetch gives a young, steep ' +
                'storm sea, a long one gives developed long swells. Foam and spray appear where a crest collapses.',
                'Мышь: вращать камеру, колесо — приблизить. На лодке: мышь — смотреть по сторонам, колесо — высота глаз ' +
                'над водой. Тач: один палец — вращать, два — приблизить или отдалить. Короткий разгон даёт молодое крутое ' +
                'штормовое море, длинный даёт развитые длинные валы. Пена и брызги появляются там, где гребень схлопывается.'],
  lang:        ['Language', 'Язык'],
};

/* Rewrite the page texts in the current language; the texts built in code are refreshed by the caller (setLang) */
function applyLang(){
  const pick = k => { const t = I18N[k]; return t ? L(t[0], t[1]) : null; };
  document.documentElement.lang = LANG;
  document.title = pick('title');
  for (const el of document.querySelectorAll('[data-i18n]')){ const s = pick(el.dataset.i18n); if (s !== null) el.textContent = s; }
  for (const el of document.querySelectorAll('[data-i18n-aria]')){ const s = pick(el.dataset.i18nAria); if (s !== null) el.setAttribute('aria-label', s); }
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', b.dataset.lang === LANG ? 'true' : 'false');
}
applyLang();
