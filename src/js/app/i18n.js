/* Язык интерфейса: английский (по умолчанию) и русский. Выбор — кнопками с флагами внизу панели (controls.js),
   запоминается в localStorage. Файл подключается первым: по LANG пишутся и сообщения об ошибках при загрузке (fail).
   Разметка (index.html) написана по-английски, чтобы страница читалась и до скрипта; источник текста — словарь I18N:
   у переводимого элемента data-i18n — ключ словаря (текст), data-i18n-aria — ключ подписи aria-label. */
let LANG = 'en';
try { if (localStorage.getItem('oceanLang') === 'ru') LANG = 'ru'; } catch (_) {}
/* Строка на текущем языке: для текста, собранного в коде */
function L(en, ru){ return LANG === 'ru' ? ru : en; }

const I18N = {
  title:       ['Ocean — WebGL2 FFT demo', 'Океан — WebGL2 FFT демо'],
  settings:    ['Settings', 'Настройки'],
  collapse:    ['Collapse', 'Свернуть'],
  head:        ['Ocean', 'Океан'],
  headSub:     ['(FFT, JONSWAP spectrum)', '(FFT, спектр JONSWAP)'],
  amp:         ['Wind speed, m/s', 'Скорость ветра, м/с'],
  fetch:       ['Fetch, km', 'Разгон волны, км'],
  sea:         ['Sea', 'Море'],
  seaPacific:  ['Pacific Ocean (open)', 'Тихий океан (открытый)'],
  seaMed:      ['Mediterranean Sea', 'Средиземное море'],
  seaBlack:    ['Black Sea', 'Чёрное море'],
  seaCarib:    ['Caribbean Sea', 'Карибский бассейн'],
  seaSurin:    ['Surin (Andaman Sea)', 'Сурин (Андаманское море)'],
  boat:        ['Camera on a boat', 'Камера на лодке'],
  secWaves:    ['Waves', 'Волны'],
  wind:        ['Wind direction', 'Направление ветра'],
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
  scat:        ['Light in water', 'Свет в толще'],
  secSky:      ['Sky and fog', 'Небо и туман'],
  el:          ['Sun elevation', 'Высота солнца'],
  az:          ['Sun azimuth', 'Азимут солнца'],
  cloud:       ['Cloud cover', 'Облачность'],
  fog:         ['Fog', 'Туман'],
  mist:        ['Sea spray haze (wind from 12 m/s)', 'Водяная пыль (при ветре от 12 м/с)'],
  secScene:    ['Scene', 'Сцена'],
  bottom:      ['Sea floor (type and depth by sea, light from waves)', 'Дно (тип и глубина — по морю, свет от волн)'],
  auto:        ['Sun moves by itself', 'Солнце движется само'],
  wire:        ['Wireframe', 'Сетка (wireframe)'],
  hint:        ['Mouse: drag to rotate the camera, wheel to zoom. On the boat: mouse looks around, wheel sets the eye ' +
                'height above the water. Touch: one finger rotates, two zoom in or out. A short fetch gives a young, steep ' +
                'storm sea, a long one gives developed long swells. Foam and spray appear where a crest collapses.',
                'Мышь: вращать камеру, колесо — приблизить. На лодке: мышь — смотреть по сторонам, колесо — высота глаз ' +
                'над водой. Тач: один палец — вращать, два — приблизить или отдалить. Короткий разгон даёт молодое крутое ' +
                'штормовое море, длинный даёт развитые длинные валы. Пена и брызги появляются там, где гребень схлопывается.'],
  lang:        ['Language', 'Язык'],
};

/* Переписать тексты страницы на текущем языке; тексты, собранные в коде, обновляет вызывающий (setLang) */
function applyLang(){
  const pick = k => { const t = I18N[k]; return t ? L(t[0], t[1]) : null; };
  document.documentElement.lang = LANG;
  document.title = pick('title');
  for (const el of document.querySelectorAll('[data-i18n]')){ const s = pick(el.dataset.i18n); if (s !== null) el.textContent = s; }
  for (const el of document.querySelectorAll('[data-i18n-aria]')){ const s = pick(el.dataset.i18nAria); if (s !== null) el.setAttribute('aria-label', s); }
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', b.dataset.lang === LANG ? 'true' : 'false');
}
applyLang();
