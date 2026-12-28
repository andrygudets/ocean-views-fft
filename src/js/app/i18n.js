/* Interface language: English (default) and Russian. The choice is made with the flag buttons at the bottom of the
   panel (controls.js) and is remembered in localStorage. The file is loaded first: the load-time error messages
   (fail) are written by LANG too. The markup (index.html) is written in English, so that the page reads even before
   the script; the source of the text is the I18N dictionary: a translated element has data-i18n — the dictionary key
   (text), data-i18n-title — the key of the tooltip, data-i18n-aria — the key of the aria-label. */
let LANG = 'en';
try { if (localStorage.getItem('oceanLang') === 'ru') LANG = 'ru'; } catch (_) {}
/* A string in the current language: for text built in code */
function L(en, ru){ return LANG === 'ru' ? ru : en; }

const I18N = {
  title:       ['Ocean — WebGL2 FFT demo', 'Океан — WebGL2 FFT демо'],
  settings:    ['Settings', 'Настройки'],
  hidePanel:   ['Hide the panel', 'Спрятать панель'],
  loadOcean:   ['Preparing the ocean', 'Готовлю океан'],
  loadFrame:   ['Drawing the first frame', 'Рисую первый кадр'],
  collapse:    ['Collapse', 'Свернуть'],
  head:        ['Ocean', 'Океан'],
  headSub:     ['(FFT, JONSWAP spectrum)', '(FFT, спектр JONSWAP)'],
  secSea:         ['Sea and wind', 'Море и ветер'],
  sea:            ['Sea', 'Море'],
  seaTip:         ['Loads the settings of a typical day there, in summer or in the best season', 'Загружает настройки обычного дня летом или в лучший сезон'],
  amp:            ['Wind speed, m/s', 'Скорость ветра, м/с'],
  wind:           ['Wind direction, °', 'Направление ветра, °'],
  windTip:        ['0 — to the east, 90 — to the south', '0 — на восток, 90 — на юг'],
  fetch:          ['Fetch, km', 'Разгон волны, км'],
  fetchTip:       ['Distance over which the wind raises the waves', 'Расстояние, на котором ветер разгоняет волну'],
  swell:          ['Swell, m', 'Зыбь, м'],
  swellTip:       ['Height of the waves that came from afar', 'Высота волн, пришедших издалека'],
  secView:        ['Camera and view', 'Камера и вид'],
  boat:           ['Camera on a boat', 'Камера на лодке'],
  wire:           ['Wireframe', 'Сетка (wireframe)'],
  debug:          ['Debug view', 'Отладка'],
  debugT:         ['Working textures of the engine in the right half of the frame, only those counted in this frame; percent — share of the frame time of the graphics card. A click on a picture enlarges it, a second one returns it', 'Рабочие текстуры движка в правой части кадра, только те, что считались в этом кадре; проценты — доля времени кадра на видеокарте. Клик по плитке увеличивает её, второй возвращает'],
  secWaves:       ['Water surface', 'Поверхность воды'],
  chop:           ['Crest sharpness', 'Острота гребней'],
  brk:            ['Crest breaking', 'Обрушение гребней'],
  rip:            ['Ripples', 'Рябь'],
  glint:          ['Sun glitter', 'Искры на воде'],
  pause:          ['Pause', 'Пауза'],
  resume:         ['Resume', 'Продолжить'],
  secFoam:        ['Foam and spray', 'Пена и брызги'],
  foam:           ['Foam amount', 'Количество пены'],
  ftex:           ['Foam texture', 'Фактура пены'],
  foamBreakup:    ['Foam breakup', 'Распад пены'],
  foamBreakupTip: ['How fast the foam tears into shreds', 'Как быстро пена рвётся на клочья'],
  foamDecay:      ['Foam decay, 1/s', 'Таяние пены, 1/с'],
  sprayAmt:       ['Spray', 'Брызги'],
  mist:           ['Sea spray haze', 'Водяная пыль'],
  mistTip:        ['In wind from 12 m/s', 'При ветре от 12 м/с'],
  secWater:       ['Water body', 'Толща воды'],
  clar:           ['Clarity, m', 'Прозрачность, м'],
  clarTip:        ['Depth at which a white (Secchi) disc disappears', 'Глубина, на которой пропадает из виду белый диск'],
  scat:           ['Light in water', 'Свет в толще'],
  glow:           ['Crest glow', 'Свечение гребней'],
  glowFrom:       ['Glow height', 'Высота свечения'],
  glowFromTip:    ['How far down the wave the crests glow: 0 — off, 1 — the whole wave', 'Как низко по волне светится гребень: 0 — выключено, 1 — вся волна целиком'],
  rays:           ['Shafts of light', 'Лучи света'],
  raysTip:        ['Seen from under water; by themselves they follow the height of the sun or the moon and by clouds. −1 — none, 1 — stronger',
                   'Видны из-под воды; сами следуют за высотой солнца или луны и облаками. −1 — нет, 1 — сильнее'],
  snow:           ['Particles', 'Взвесь'],
  snowTip:        ['Particles besides plankton and silt: they make the water turbid and are seen from under it', 'Частицы кроме планктона и мути от волн: от них вода мутнее, из-под воды их видно'],
  secPlk:         ['Plankton', 'Планктон'],
  plk:            ['Chlorophyll, mg/m³', 'Хлорофилл, мг/м³'],
  plkTip:         ['Amount of plankton: the water turns green and murky', 'Количество планктона: вода зеленеет и мутнеет'],
  plkVar:         ['Patches', 'Пятна'],
  plkVarTip:      ['0 — spread evenly, 1 — clouds and rows along the wind', '0 — ровно, 1 — облака и полосы вдоль ветра'],
  cocco:          ['Turquoise bloom', 'Бирюзовое цветение'],
  coccoTip:       ['Coccolithophores, million cells per litre', 'Кокколитофориды, млн клеток на литр'],
  bio:            ['Glow at night', 'Свечение ночью'],
  bioTip:         ['Plankton that flashes where the water is shaken, cells/ml; set by the sea. A glowing bay — about 160', 'Планктон, который вспыхивает там, где воду встряхивает, клеток/мл; задаётся морем. Светящаяся бухта — около 160'],
  secFloor:       ['Sea floor', 'Дно'],
  bottom:         ['Sea floor', 'Дно'],
  bottomTip:      ['Type and depth by the sea', 'Тип и глубина — по морю'],
  silt:           ['Silt from waves', 'Муть от волн'],
  siltTip:        ['Only with the floor on', 'Только с включённым дном'],
  secSky:         ['Time and sky', 'Время и небо'],
  hour:           ['Time of day', 'Время суток'],
  hourTip:        ['Local solar time', 'Местное солнечное время'],
  auto:           ['Time runs', 'Время идёт'],
  autoTip:        ['Sun, moon and stars move', 'Солнце, луна и звёзды движутся'],
  speed:          ['Speed of time', 'Ускорение времени'],
  cloud:          ['Cloud cover', 'Облачность'],
  secMoon:        ['Moon', 'Луна'],
  moon:           ['Moon', 'Луна'],
  moonAuto:       ['By the calendar', 'По календарю'],
  moonManual:     ['Manual', 'Вручную'],
  moonOff:        ['Hidden', 'Скрыта'],
  moonH:          ['Height, °', 'Высота, °'],
  moonHTip:       ['Above the horizon; moving it switches the moon to manual', 'Над горизонтом; если сдвинуть, луна перейдёт в ручной режим'],
  moonPh:         ['Phase', 'Фаза'],
  moonPhTip:      ['0 — new moon, 1 — full; moving it switches the moon to manual', '0 — новолуние, 1 — полнолуние; если сдвинуть, луна перейдёт в ручной режим'],
  hint:        ['Keys: W A S D or the arrows move the camera or the boat, faster from higher up. Mouse: drag to rotate the camera, wheel to zoom; zooming in further takes the camera under water, ' +
                'down to 10 m, where it can look up. On the boat: mouse looks around, wheel sets the eye ' +
                'height above the water. Touch: the stick at the bottom left moves, one finger on the water rotates, two zoom in or out. A short fetch gives a young, steep ' +
                'storm sea, a long one gives developed long swells. Foam and spray appear where a crest collapses.',
                'Клавиши: W A S D или стрелки — двигать камеру или лодку, с высоты быстрее. Мышь: вращать камеру, колесо — приблизить; дальше камера уходит под воду, ' +
                'до 10 м, и там может смотреть вверх. На лодке: мышь — смотреть по сторонам, колесо — высота глаз ' +
                'над водой. Тач: джойстик слева внизу — двигаться, один палец по воде — вращать, два — приблизить или отдалить. Короткий разгон даёт молодое крутое ' +
                'штормовое море, длинный даёт развитые длинные валы. Пена и брызги появляются там, где гребень схлопывается.'],
  lang:        ['Language', 'Язык'],
};

/* Rewrite the page texts in the current language; the texts built in code are refreshed by the caller (setLang) */
function applyLang(){
  const pick = k => { const t = I18N[k]; return t ? L(t[0], t[1]) : null; };
  document.documentElement.lang = LANG;
  document.title = pick('title');
  for (const el of document.querySelectorAll('[data-i18n]')){ const s = pick(el.dataset.i18n); if (s !== null) el.textContent = s; }
  for (const el of document.querySelectorAll('[data-i18n-title]')){ const s = pick(el.dataset.i18nTitle); if (s !== null) el.title = s; }
  for (const el of document.querySelectorAll('[data-i18n-aria]')){ const s = pick(el.dataset.i18nAria); if (s !== null) el.setAttribute('aria-label', s); }
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', b.dataset.lang === LANG ? 'true' : 'false');
}
applyLang();
