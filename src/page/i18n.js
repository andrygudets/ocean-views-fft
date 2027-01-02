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
  loadScene:   ['Loading the sea', 'Загружаю море'],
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
  hints:          ['Hints', 'Подсказки'],
  hintsTip:       ['A yellow mark over every reef, with its name and the distance: where to fly', 'Жёлтая метка над каждым рифом, с названием и расстоянием: куда лететь'],
  wire:           ['Wireframe', 'Сетка (wireframe)'],
  debug:          ['Debug view', 'Отладка'],
  debugT:         ['Working textures of the engine in the right half of the frame, only those counted in this frame; percent — share of the frame time of the graphics card. A click on a picture enlarges it, a second one returns it', 'Рабочие текстуры движка в правой части кадра, только те, что считались в этом кадре; проценты — доля времени кадра на видеокарте. Клик по плитке увеличивает её, второй возвращает'],
  secWaves:       ['Water surface', 'Поверхность воды'],
  chop:           ['Crest sharpness', 'Острота гребней'],
  brk:            ['Crest breaking', 'Обрушение гребней'],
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
  secWake:        ['Waves of objects', 'Волны от объектов'],
  wake:           ['On', 'Включены'],
  wakeTip:        ['Waves and ripples that a buoy makes in the water around it', 'Волны и рябь, которые буй поднимает вокруг себя'],
  wakeShow:       ['Show zones', 'Показать зоны'],
  wakeShowTip:    ['A yellow line on the water: how far the waves of a buoy run', 'Жёлтая линия на воде: докуда бегут волны от буя'],
  wakeSize:       ['Area', 'Область'],
  wakeSizeTip:    ['How far from the buoy its waves run, to the usual', 'Как далеко от буя бегут его волны, относительно обычного'],
  wakeDies:       ['Fading', 'Угасание'],
  wakeDiesTip:    ['How fast the waves of the buoy die, the short ones first: 1 — as usual, 0 — they only fade to the edge', 'Как быстро гаснут волны от буя, короткие раньше: 1 — как обычно, 0 — только к краю'],
  wakeRipple:     ['Ripples', 'Рябь'],
  wakeRippleTip:  ['Strength of the ripples that the buoy makes; 1 — as counted', 'Сила ряби, которую поднимает буй; 1 — по расчёту'],
  wakeFar:        ['Distance, m', 'Дальность, м'],
  wakeFarTip:     ['Farther from the camera a buoy makes no waves, m', 'Дальше от камеры буй волн не поднимает, м'],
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
  hint:        ['Keys: W S or the up and down arrows move the camera where it looks and back, A D or the left and right arrows aside, faster from higher up; Q E or ' +
                'Page Up and Page Down — up and down, Home and End — to the very top and to 10 m under the water; the space bar — pause. Mouse: drag to rotate the ' +
                'camera, wheel to zoom, up to twice. On the boat: the same keys move it over the water and set the eye height above it, the mouse looks around. Touch: ' +
                'the stick at the bottom left moves, one finger on the water rotates, two zoom. A short fetch gives a young, steep storm sea, a long one gives ' +
                'developed long swells. Foam and spray appear where a crest collapses.',
                'Клавиши: W S или стрелки вверх и вниз — двигать камеру туда, куда она смотрит, и обратно, A D или стрелки влево и вправо — вбок, с высоты быстрее; Q E ' +
                'или Page Up и Page Down — вверх и вниз, Home и End — на самый верх и на 10 м под воду; пробел — пауза. Мышь: вращать камеру, колесо — зум до двух ' +
                'раз. На лодке: те же клавиши ведут её по воде и меняют высоту глаз над ней, мышь — смотреть по сторонам. Тач: джойстик слева внизу — двигаться, один ' +
                'палец по воде — вращать, два — зум. Короткий разгон даёт молодое крутое штормовое море, длинный даёт развитые длинные валы. Пена и брызги появляются ' +
                'там, где гребень схлопывается.'],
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
