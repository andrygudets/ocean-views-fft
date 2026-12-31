[English](README.md) | **Русский**

# Океан на WebGPU и WebGL2

Живое море на одной веб-странице: ветровые волны, которые растут и рушатся, пена, летящие брызги, небо от полудня до звёзд, чистая и мутная вода, дно с коралловыми рифами. Всё это видеокарта считает заново в каждом кадре, записанных картинок здесь нет.
Страница — один файл. Она открывается с диска, ей не нужны ни сервер, ни сеть.

Море построено на опубликованных моделях и измерениях. На выбор пять настоящих морей, у каждого свой ветер, своя вода и своё дно.

## Запуск

Откройте `bin/ocean-three-webgpu.html` в браузере с WebGPU; в Chrome на Linux его, возможно, придётся включить в `chrome://flags/#enable-vulkan`. Где WebGPU нет, то же море показывают ещё две страницы:

| Страница | Что нужно | Чем отличается |
|---|---|---|
| `bin/ocean-three-webgpu.html`, главная | WebGPU | видеокарта сама решает в каждом кадре, что рисовать; отладочного вида нет |
| `bin/ocean-three-webgl.html` | WebGL2 | море стоит в сцене библиотеки three.js, это пример для других движков |
| `bin/ocean-webgl.html` | WebGL2 | то же море без движка вокруг него |

Возможности у трёх страниц одни и те же: те же моря с их дном, рифами, буями и фонарями, те же настройки и похожая картинка.

Страницам на WebGL2 нужно ещё расширение `EXT_color_buffer_float`, оно есть у большинства видеокарт. Если странице чего-то не хватает, она об этом говорит. Пока океан готовится, видна полоса загрузки.

## Что здесь есть

- **Волны** от 1,9 см до сотен метров, при ветре от штиля до 100 м/с, с зыбью от далёких штормов, обрушением гребней, порывами и течением.
- **Пена**, которая рождается на рушащихся гребнях, остаётся за ними, рвётся в кружево и тает, с пузырями под водой.
- **Брызги**, которые шторм срывает с гребней, и водяная пыль над морем.
- **Вода** с цветом и прозрачностью настоящих морей, от самого чистого океана до зелёного Чёрного моря.
- **Небо**: солнце, луна и звёзды стоят на своих местах для широты, дня и часа; облака, сумерки и ночь.
- **Дно** из песка, ила или кораллового песка, с банками, склонами и протоками, с бегущими жилками света.
- **Рифы**: скалы, на которых растут 39 видов кораллов, губок и другой жизни. Всё мягкое качается вместе с волнами.
- **Буи** с фонарями, которые освещают воду, пену и дно; один из них затонул.
- **Под водой**: небо в окне над головой, лучи света, плавающая взвесь, мягкая даль. Объектив может быть в воде наполовину.
- **Планктон**, который окрашивает воду, цветёт бирюзовым и светится ночью там, где воду тряхнуло.

## Управление

- **Взгляд.** Мышь поворачивает камеру, колесо приближает до двух раз; на тач-экране один палец поворачивает, два приближают.
- **Движение.** W A S D или стрелки несут камеру над морем, на тач-экране — джойстик слева внизу. Q и E или Page Up и Page Down поднимают и опускают её, в том числе под воду, до 10 м. Home и End ставят её на самое высокое и самое низкое место.
- **Пауза.** Маленькая кнопка в правом верхнем углу останавливает волны, пену, облака и время суток. Камера и настройки продолжают работать, а пока ничего не меняется, страница не рисует новых кадров.
- **Настройки.** Панель открывает кнопка в углу; пояснение к названию — во всплывающей подсказке. На широком экране кнопка «Больше» добавляет остальные группы. Ползунок на нуле выключает свой эффект.

| Группа | Что в ней |
|---|---|
| Море и ветер | море, скорость и направление ветра, разгон волны, зыбь |
| Камера и вид | камера на лодке, которая качается и кренится вместе с волной; подсказки — жёлтые метки над рифами и банками, по щелчку камера летит туда; сетка; на WebGL2 ещё отладка |
| Поверхность воды | гребни, обрушение, рябь, искры |
| Пена и брызги | количество, фактура и распад пены, брызги, водяная пыль |
| Толща воды | прозрачность, свет, свечение гребней, лучи света, взвесь |
| Планктон | хлорофилл, пятна, цветение, свечение ночью |
| Дно | дно, муть, поднятая волнами; предметы, которые стоят в воде, пока включено дно; фонари буёв (выкл, мигает, горит) и то, как далеко они светят |
| Время и небо, Луна | час, ускорение времени от реального до 24×, в начале 8×, облака; высота и фаза луны |

Того, чего у выбранного моря нет, панель не показывает. Интерфейс на английском или русском, язык переключают флаги внизу панели, страница запоминает выбор.

## Моря

Каждое море открывается в типичный день своего лета или лучшего сезона, будто страницу только что открыли сразу с ним: камера смотрит в сторону солнца, ночью — луны, остаётся только язык.

| Море | День | Прозрачность воды | Дно |
|---|---|---|---|
| Тихий океан (открытый) | январь, пассат 5,5 м/с, длинная зыбь | 39 м | нет, открытый океан |
| Средиземное море | июль, 4,5 м/с | 24 м | песок с водорослями, 20 м; в начале выключено |
| Чёрное море | июль, 5,5 м/с | 16 м | тёмный ил, 15 м; в начале выключено |
| Карибский бассейн | апрель, пассат 5,5 м/с | 33 м | пять банок белого песка, 8 м, между ними до ~40 м; скалы, кораллы, буи |
| Сурин (Андаманское море) | 1 марта, 4,3 м/с | 25 м | пять коралловых рифов на песке, 10 м |

Прозрачность — глубина, на которой теряется из виду белый диск. Ветер — средний по реанализу погоды за 2020–2024 годы [40], период и направление зыби взяты из модели волн [43], прозрачность — из измерений в море и со спутников [28, 38, 60, 64]; у открытого Тихого океана она вычислена для его типа воды.
Формы банок и рифов придуманы. Числа каждого моря и их основания — в [docs/model.ru.md](docs/model.ru.md) §4.1.

## Как это работает

- **Море — сумма волн.** В каждом кадре складываются около 200 тысяч волн всех длин и направлений. Насколько сильна каждая, решают ветер и расстояние, на котором он дует, а бежит она с той скоростью, какую ей даёт физика. Рябь — второе море, помельче, поверх первого.
- **Гребень рушится там, где вода сжата.** Модель знает, где поверхность вот-вот сложится. Там фронт наклоняется вперёд, по нему сбегает белая вода, рождается пена и срываются брызги — всё по одному порогу.
- **У пены есть память.** Она остаётся на воде там, где родилась, плывёт с течением и тает, пока гребень уходит дальше. Поэтому следы и пятна получаются сами.
- **Цвет следует из того, что есть в воде.** Поглощение и рассеяние взяты из измерений настоящих типов воды. Одни и те же числа дают цвет сверху, вид под водой, видимость дна и свет на нём. Прозрачность, планктон и муть меняют эти свойства, а не оттенок.
- **Свет один на всех.** Солнце или луна, небо, облака и фонари освещают воду, пену, дно и предметы по одним законам, и в воздухе, и сквозь поверхность.
- **Что рисовать, решает одно правило глаза.** Предмет рисуется, если человек заметил бы его на этом месте: по контрасту, размеру, ряби, блеску и мути перед ним. Правило одно для всех морей, и оно избавляет от работы, которой никто не увидел бы.
- **Деталь следует за пикселем.** Вблизи видны пузыри и песчинки, вдали — только то, что достаточно крупно. Поэтому картинка не мерцает.
- **Живёт всё море, рисуется видимая часть.** Волны и пена идут вокруг камеры на квадратном километре, который повторяется без шва, поэтому плыть можно сколь угодно далеко.

## Модели

| Что | Модель | Источники | Насколько надёжно |
|---|---|---|---|
| Волны от ветра и разгона | спектры JONSWAP и Пирсона–Московица, сложенные быстрым преобразованием Фурье | [1–3], [5] | измерено до 21 м/с, выше — экстраполяция |
| Рябь | спектр коротких волн, общий наклон по Коксу и Манку | [29], [32], [67–71] | измерено до 16 м/с, сверено со снимками |
| Обрушение | имитация: фронт наклоняется, трубы нет | [13], [16] | форма на глаз |
| Количество пены | закон Монахана от ветра | [4], [12], [14] | измерено в основном до 12 м/с |
| Вид пены | матовый рассеиватель, который с возрастом тускнеет | [15], [17–19] | яркость измерена, узор на глаз |
| Брызги | шлейфы, которые несёт ветер, объёмный туман | — | на глаз |
| Цвет и прозрачность воды | типы вод Ерлова, диск Секки по Ли | [22–24], [34] | измерено |
| Отражение и искры | отражение шероховатой поверхностью, подсчёт бликов | [33], [35] | теория; доля искр на глаз |
| Свечение гребней | схема игры «Atlas» | [30] | на глаз |
| Дно | измеренные цвета песка и водорослей | [31] | ил и живой коралл — оценка |
| Небо | места солнца, луны и звёзд, дымка чистого морского воздуха | [36], [41], [42] | до градуса; ночь светлее, чем в природе |
| Под водой | рассеяние частицами, размытие дали, привыкание глаза к свету | [44], [72–75] | теория, частично на глаз |
| Планктон | поглощение и рассеяние по хлорофиллу, цветение, свечение встряхнутой воды | [45–54], [59] | свечение — по порядку величины |
| Рифы | созданные программой формы, оттенки по снимкам | [76], [77] | формы придуманы |

## Ограничения

- Гребень не загибается в трубу.
- Волны повторяются через километр, более короткие и рябь — чаще, каждые вдоль своего направления.
- При ветре сильнее измеренного и волны, и пена — экстраполяция.
- Над банкой и склоном волны не меняются, берега нет.
- Лампы не дают теней, пена не затеняет дно.
- В море девять разных скал, по-разному повёрнутых и увеличенных.

Полный список — в [docs/model.ru.md](docs/model.ru.md) §5.

## Подробнее

| Документ | На что отвечает |
|---|---|
| [docs/model.ru.md](docs/model.ru.md) | как считается каждая вещь: формулы, константы, по чему они подобраны |
| [docs/rendering.ru.md](docs/rendering.ru.md) | как собирается кадр на WebGL2 и WebGPU, за счёт чего он быстрый и что океан просит у движка |
| [AGENTS.md](AGENTS.md) | правила работы с кодом (на английском) |

Исходники лежат в `src/`, страницы собирает `python3 build.py`, кроме Python ничего не нужно. Море — это один файл в `src/scenes/`: место, воздух, вода, волны, дно и предметы в физических единицах и источники этих чисел. Для нового моря код менять не надо.

## Источники

1. Tessendorf J. Simulating Ocean Water. Конспект курса SIGGRAPH, редакция 2004 года.
   <https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf>
   Метод FFT, горизонтальное смещение, якобиан как признак складки поверхности.
2. Hasselmann K. и др. Measurements of wind-wave growth and swell decay during the Joint North Sea
   Wave Project (JONSWAP). Deutsche Hydrographische Zeitschrift, Reihe A (8°), Nr. 12, 1973.
   <https://repository.tudelft.nl/record/uuid:f204e188-13b9-49d8-a6dc-4fb7c20562fc>
   Спектр ветровых волн с ограниченным разгоном.
3. Pierson W. J., Moskowitz L. A proposed spectral form for fully developed wind seas based on the
   similarity theory of S. A. Kitaigorodskii. Journal of Geophysical Research, 69(24), 5181–5190,
   1964. <https://doi.org/10.1029/JZ069i024p05181>
   Спектр полностью развитого моря.
4. Monahan E. C., O'Muircheartaigh I. Optimal power-law description of oceanic whitecap coverage
   dependence on wind speed. Journal of Physical Oceanography, 10(12), 2094–2099, 1980.
   <https://researchrepository.universityofgalway.ie/entities/publication/955c2fc7-e4f6-4a44-ab15-7e7073732378>
   Доля пены от скорости ветра.
5. Gerstner F. J. Theorie der Wellen. Abhandlungen der Königlichen Böhmischen Gesellschaft der
   Wissenschaften, Прага, 1802; перепечатано в Annalen der Physik, 32(8), 412–445, 1809.
   <https://en.wikipedia.org/wiki/Trochoidal_wave>
   Волна с круговым движением частиц.
6. Schlick C. An Inexpensive BRDF Model for Physically-based Rendering. Computer Graphics Forum,
   13(3), 233–246, 1994. <https://doi.org/10.1111/1467-8659.1330233>
   Приближение Френеля.
7. Narkowicz K. ACES Filmic Tone Mapping Curve. 2016.
   <https://knarkowicz.wordpress.com/2016/01/06/aces-filmic-tone-mapping-curve/>
   Кривая сжатия яркости.
8. Perlin K. Improving Noise. ACM Transactions on Graphics, 21(3), 681–682, 2002.
   <https://doi.org/10.1145/566654.566636>
   Градиентный шум с гладкой интерполяцией.
9. Sigg C., Hadwiger M. Fast Third-Order Texture Filtering. GPU Gems 2, глава 20, 2005.
   <https://developer.nvidia.com/gpugems/gpugems2/part-iii-high-quality-rendering/chapter-20-fast-third-order-texture-filtering>
   Бикубическая фильтрация за четыре обращения к текстуре.
10. Acklam P. J. An algorithm for computing the inverse normal cumulative distribution function.
    2000. Разбор алгоритма: <https://stackedboxes.org/2017/05/01/acklams-normal-quantile-function/>
    Квантильная функция стандартного нормального распределения.
11. Jarzynski M., Olano M. Hash Functions for GPU Rendering. Journal of Computer Graphics
    Techniques, 9(3), 21–38, 2020. <https://www.jcgt.org/published/0009/03/02/paper.pdf>
    Целочисленный хэш `pcg2d`.
12. Albert M. F. M. A., Anguelova M. D., Manders A. M. M., Schaap M., de Leeuw G. Parameterization
    of oceanic whitecap fraction based on satellite observations. Atmospheric Chemistry and
    Physics, 16, 13725–13751, 2016. <https://doi.org/10.5194/acp-16-13725-2016>
    На каких данных построена формула Монахана.
13. Duncan J. H. An experimental investigation of breaking waves produced by a towed hydrofoil.
    Proceedings of the Royal Society A, 1981. <https://data-ww3.ifremer.fr/BIB/Duncan_PRSLA1981.pdf>
    Зона обрушения — турбулентная область на переднем склоне у гребня.
14. Callaghan A. H. и др. Observed variation in the decay time of oceanic whitecap foam. Journal
    of Geophysical Research: Oceans, 2012.
    <https://data-ww3.ifremer.fr/BIB/Callaghan_etal_JGR2012.pdf>
    Время таяния пены барашков.
15. Обзор стадий барашка (активная стадия A и остаточная пена стадии B). Remote Sensing, 2021.
    <https://doaj.org/article/a53f540f7deb493d85d2421efbf1dfa5>
    Остаточная пена занимает в 1,5–40 раз большую площадь, чем активный барашек.
16. Banner M. L. и др. Замедление гребня перед обрушением. Physical Review Letters, 2014.
    <https://data-ww3.ifremer.fr/BIB/Banner_etal_PRL2014.pdf>
    Обрушивающийся гребень замедляется примерно до 0,8 скорости волны.
17. Koepke P. Effective reflectance of oceanic whitecaps. Applied Optics, 23, 1816–1824, 1984.
    <https://scilit.com/publications/d02e8fb48e351aa7a4b6391ef50b0338>
    Эффективное отражение пены около 22 %, падает со старением пены.
18. Frouin R., Schwindling M., Deschamps P.-Y. Spectral reflectance of sea foam in the visible and
    near-infrared. 1996. <https://modis.gsfc.nasa.gov/sci_team/pubs/abstract_new.php?id=03642>
    Отражение пены высокое и почти ровное по видимым цветам.
19. Dupuy J., Bruneton E. Real-time Animation and Rendering of Ocean Whitecaps.
    <https://doi.org/10.1145/2407746.2407761>
    Покрытие барашками вдали — из предфильтрованной статистики, через mip-уровни.
20. Samelson. Поверхностный дрейф около 3 % скорости ветра (постер US CLIVAR, 2020).
    <https://usclivar.org/sites/default/files/meetings/2020/posters-surface/SCW2020poster_RMS.pdf>
21. Observation and estimation of Lagrangian, Stokes and Eulerian currents induced by wind and
    waves at the sea surface. <https://arxiv.org/pdf/0810.3537>
    Поверхностные течения 1–3 % скорости ветра.
22. Solonenko M. G., Mobley C. D. Inherent optical properties of Jerlov water types. Applied Optics,
    54(17), 5392–5401, 2015. <https://opg.optica.org/ao/abstract.cfm?uri=ao-54-17-5392>
    Поглощение и рассеяние типов I–III по длинам волн (таблицы 4–6).
23. Mobley C. Ocean Optics Book: Petzold's measurements.
    <https://oceanopticsbook.info/view/scattering/petzolds-measurements>
    Фазовая функция частиц: средний косинус 0,924, доля обратного рассеяния 0,0183.
24. Jiang D. и др. Алгоритм прозрачности по белому диску: формула Kd (Lee и др. 2005, 2013), QAA
    (Lee и др. 2002) и видимость диска (Lee и др. 2015). <https://tsukuba.repo.nii.ac.jp/record/51822/files/ISPRS_152.pdf>
25. Morel A. и др. Optical properties of the "clearest" natural waters. Limnology and Oceanography,
    52, 217–229, 2007. <https://www.obs-vlfr.fr/proof/ftpv/biosope/prj_life/others_papers/accepted/Morel_et_al_LO_07.pdf>
26. Оптические свойства вод Турции: типы Jerlov Средиземного и Чёрного морей (диссертация METU,
    таблицы 9–10). <https://open.metu.edu.tr/bitstream/handle/11511/17490/index.pdf>
27. Zhao J. и др. Kd(490) вод Флориды и Карибского моря (NOAA, 2013).
    <https://www.aoml.noaa.gov/phod/docs/Zhao_RSE2013_Kd_assessment.pdf>
28. Phongsuwan N. et al. Status and changing patterns on coral reefs in Thailand during the last two decades. Deep-Sea Research II 96, 19–24, 2013.
    <https://www.sciencedirect.com/science/article/abs/pii/S0967064513000726> Прозрачность по белому диску ~20 м у островов Сурин и Симилан.
29. Mobley C. Ocean Optics Book: Cox–Munk sea surface slope statistics.
    <https://oceanopticsbook.info/view/surfaces/cox-munk-sea-surface-slope-statistics>
    Дисперсия наклонов поверхности: `0,003 + 5,12·10⁻³·U`.
30. Mihelich M., Tcheblokov T. Wakes, Explosions and Lighting: Interactive Water Simulation in Atlas. GDC, 2019.
    <https://gdcvault.com/play/1025819/Advanced-Graphics-Techniques-Tutorial-Wakes>
    Схема свечения гребней: высота точки, взгляд на солнце, наклон нормали.
31. Maritorena S., Morel A., Gentili B. Diffuse reflectance of oceanic shallow waters: influence of
    water depth and bottom albedo. Limnology and Oceanography, 39(7), 1689–1703, 1994. Спектры дна —
    по данным OSOAA: <https://frouingroup.ucsd.edu/RT_demo/OSOAA/OSOAA_V2.0/fic/info_OSOAA_SEA_BOTTOM_REFLECTANCES.txt>
32. Cox C., Munk W. Measurement of the roughness of the sea surface from photographs of the sun's
    glitter. Journal of the Optical Society of America, 44(11), 838–850, 1954.
    <https://data-ww3.ifremer.fr/BIB/Cox_Munk_JOSA1954.pdf> Данные до 14 м/с, средний квадрат наклона там
    (tan 16°)².
33. Bruneton E., Neyret F., Holzschuch N. Real-time Realistic Ocean Lighting using Seamless Transitions
    from Geometry to BRDF. Computer Graphics Forum, 29(2), 487–496, 2010.
    <https://evasion.inrialpes.fr/Publications/2010/BNH10> Средний Френель (ур. 26), среднее небо (ур. 22).
34. Pope R. M., Fry E. S. Absorption spectrum (380–700 nm) of pure water. II. Integrating cavity
    measurements. Applied Optics, 36, 8710–8723, 1997. <https://omlc.org/spectra/water/abs/pope97.html>
35. Deliot T., Belcour L. Real-Time Rendering of Glinty Appearances using Distributed Binomial Laws on
    Anisotropic Grids. Computer Graphics Forum, 42(8), 2023. <https://arxiv.org/abs/2306.05051>
    Счёт бликующих граней (ур. 3–4); там же ссылка на Zirr, Kaplanyan 2016.
36. MODTRAN: модели аэрозоля, в том числе Rural-VIS-23km. <https://help.agi.com/stk/Content/comm/MODTRANmodel.htm>
37. Lottes T. FXAA. NVIDIA, 2009. Сглаживание краёв по яркости готового кадра.
38. Detecting centennial changes in the clarity and colour of the Red and Eastern Mediterranean Seas by retracing the
    “Pola” expeditions.
    Frontiers in Marine Science, 2024. <https://www.frontiersin.org/articles/10.3389/fmars.2024.1358899/full>
    Среднее 24 м — по обоим морям вместе.
39. Ли М. Е., Латушкин А. А., Мартынов О. В. Долговременная изменчивость прозрачности поверхностных вод Чёрного моря.
    Фундаментальная и прикладная гидрофизика, 11(3), 2018.
    <https://hydrophysics.spbrc.ru/jour/article/download/764/227>
40. ERA5 hourly data, Open-Meteo Historical Weather API. https://open-meteo.com/en/docs/historical-weather-api
41. Young A. T. Flattening of the setting Sun. https://aty.sdsu.edu/explain/atmos_refr/flattening.html; refraction by Sæmundsson:
    https://en.wikipedia.org/wiki/Atmospheric_refraction
42. Kasten F., Young A. T. Revised optical air mass tables and approximation formula. Applied Optics 28, 1989; sea haze: Smirnov A. et al. Maritime
    Aerosol Network as a component of Aerosol Robotic Network. J. Geophys. Res. 114, 2009.
43. Open-Meteo Marine Weather API: swell height, period and direction. https://open-meteo.com/en/docs/marine-weather-api
44. Walter B. et al. Microfacet Models for Refraction through Rough Surfaces. EGSR, 2007.
45. Bricaud A. et al. Variations of light absorption by suspended particles with chlorophyll a concentration in oceanic (case 1) waters. J. Geophys. Res.
    103(C13), 1998; the table: Ocean Optics Web Book, https://www.oceanopticsbook.info/view/optical-constituents-of-the-ocean/level-2/new-iop-model-case-1-water
46. Morel A., Antoine D., Gentili B. Bidirectional reflectance of oceanic waters. Applied Optics 41, 2002.
47. Vazyulya S. et al. Regional Algorithm for Estimating High Coccolithophore Concentration in the Northeastern Part of the Black Sea. Remote Sensing 15(9), 2023.
    https://mdpi.com/2072-4292/15/9/2219; 2012: https://meetingorganizer.copernicus.org/EGU2013/EGU2013-8115.pdf
48. Wavelength: https://pmc.ncbi.nlm.nih.gov/articles/PMC5029497; duration of a flash of Noctiluca:
    https://www.frontiersin.org/journals/marine-science/articles/10.3389/fmars.2023.1299602/full
49. Latz M. I. et al. Bioluminescence response of four species of dinoflagellates to fully developed pipe flow. J. Plankton Res. 26(12), 2004.
    https://academic.oup.com/plankt/article/26/12/1529/1561942; breaking waves: Stokes M. D. et al. Bioluminescence imaging of wave-induced turbulence. J. Geophys. Res.
    109, 2004, https://agupubs.onlinelibrary.wiley.com/doi/10.1029/2003JC001871
50. Light of a cell: Bioluminescent response of the dinoflagellate Lingulodinium polyedrum to developing flow. Limnol. Oceanogr. 50(2), 2005,
    https://aslopubs.onlinelibrary.wiley.com/doi/epdf/10.4319/lo.2005.50.2.0607; light of the full moon: Kyba C., Mohar A., Posch T. How bright is moonlight?
    Astronomy & Geophysics 58(1), 2017, https://academic.oup.com/astrogeo/article/58/1/1.31/2938119
51. Reshetov A. Morphological Antialiasing. High Performance Graphics, 2009.
52. Letendre F. et al. A review of mechanically stimulated bioluminescence of marine plankton and its applications. Front. Mar. Sci. 10, 2024.
    https://www.frontiersin.org/articles/10.3389/fmars.2023.1299602/full; light and length of a flash: https://biolum.eemb.ucsb.edu/physiol.html
53. Deane G., Stokes D., Callaghan A. Turbulence in breaking waves. Physics Today 69(10), 2016. https://physicstoday.aip.org/quick-study/turbulence-in-breaking-waves
54. Seas: Black Sea and Mediterranean — Tokarev Y. et al. The bioluminescence field as an indicator of the spatial structure and physiological state of the planktonic community at the Mediterranean Sea basin.
    NATO ASI Series 51, 1999, pp. 407–416, https://rd.springer.com/chapter/10.1007/978-94-017-0912-5_16; Noctiluca in the Black Sea — Piontkovski S. et al.,
    https://meetingorganizer.copernicus.org/EGU21/EGU21-1479.html; Sargasso Sea — Van Keuren J. et al. Marine Biology 104, 1990, https://doi.org/10.1007/bf01313168; bays of Puerto Rico —
    https://scielo.sa.cr/j/rbt/a/WSrFyQKcBSzTztRtZvzg9Dp/?lang=en
55. Centurioni, Niiler, 2003. Поверхностные дрифтеры: течение 0,3 м/с на запад в Венесуэльской котловине Карибского моря.
56. Lewis и др. Renewable Energy 114, 2017. Профиль приливных течений по глубине, корень седьмой степени.
57. Black Sea Environmental Programme. Средняя солёность Чёрного моря, 18,2 г/кг.
58. Съёмка FAO у берегов Таиланда. Солёность на юге Андаманского моря, 32,6–32,8 г/кг.
59. Stanichny, Kubryakova, Kubryakov, 2021. Яркость цветения кокколитофорид в Чёрном море: Rrs 0,018 1/ср на 555 нм при 10 млн клеток на литр.
60. Churilova T. et al. Frontiers in Marine Science 4:90, 2017. Глубокая западная часть Чёрного моря, август 2011 года: видимость белого диска 16 ± 2,1 м, хлорофилл 0,15–0,30 мг/м³.
61. Karageorgis et al., 2008; Yücel, Oceanologia, 2018. Хлорофилл восточной части Средиземного моря летом, 0,08–0,19 мг/м³.
62. Aguirre, Geofísica Internacional, 2014. Хлорофилл открытого Карибского моря по спутнику, июль 2001 года: 0,109 ± 0,023 мг/м³.
63. Morel A. et al. Remote Sensing of Environment 111, 2007. Видимость белого диска по хлорофиллу.
64. NASA MODIS-Aqua через NOAA ERDDAP, по месяцам: ослабление света на 490 нм, https://coastwatch.pfeg.noaa.gov/erddap/griddap/erdMH1kd490mday.html, и хлорофилл,
    https://coastwatch.pfeg.noaa.gov/erddap/griddap/erdMH1chlamday.html. Острова Симилан, 18 февраля – 5 марта 2008–2021 годов: 0,034–0,036 1/м и 0,13–0,16 мг/м³ в самые ясные недели, 0,042 1/м и 0,20 мг/м³ по медиане; южнее Большого Каймана в апреле: 0,024 1/м и 0,07 мг/м³.
65. Jantzen C. et al. Benthic Reef Primary Production in Response to Large Amplitude Internal Waves at the Similan Islands. PLoS ONE 8, e81834, 2013.
    https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0081834. Свет на 7 и 20 м, таблица 1.
66. OSCAR, поверхностные течения по спутникам, через NOAA ERDDAP, https://coastwatch.pfeg.noaa.gov/erddap/griddap/jplOscar.html. Апрель 2014–2018 годов южнее Большого Каймана.
67. Bringer A., Chapron B., Mouche A., Guérin C.-A. Revisiting the Short-Wave Spectrum of the Sea Surface in the Light of the Weighted Curvature Approximation. IEEE Transactions on Geoscience and Remote Sensing, 52(1), 679–689, 2014.
68. Yurovskaya M. V., Dulov V. A., Chapron B., Kudryavtsev V. N. Directional short wind wave spectra derived from the sea surface photography. Journal of Geophysical Research: Oceans, 118, 4380–4394, 2013. <https://doi.org/10.1002/jgrc.20296>
69. Plant W. J. A relationship between wind stress and wave slope. Journal of Geophysical Research, 87(C3), 1961–1967, 1982. <https://doi.org/10.1029/JC087iC03p01961>
70. Guimarães P. V. et al. A data set of sea surface stereo images to resolve space-time wave fields. Scientific Data, 7, 145, 2020. <https://doi.org/10.1038/s41597-020-0492-9>. Снимки и ветер с платформы у Кацивели, Чёрное море, 2011 и 2013 годы.
71. Fedorov A. V., Melville W. K., Rozenberg A. An experimental and numerical study of parasitic capillary waves. Physics of Fluids, 10, 1315–1323, 1998.
72. Mobley C. D., Sundman L. K., Boss E. Phase function effects on oceanic light fields. Applied Optics 41, 2002. Фазовая функция Фурнье — Форана для частиц Петцольда.
73. Wells, 1973; Hou et al., 2008. Контраст, который морская вода оставляет от рисунка, — по преобразованию Ганкеля от фазовой функции.
74. Ma, Hanselaer, Teunissen, Smet. The effect of adapting field size on chromatic adaptation. Optics Express 28, 2020.
75. Rinner O., Gegenfurtner K. Time course of chromatic adaptation. Vision Research 40, 2000.
76. Gibson S. Surface nets, 1998.
77. Hochberg et al. Coral Reefs 23, 2004. Спектры кораллов, их синяя окраска.
