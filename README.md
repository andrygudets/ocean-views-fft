**English** | [Русский](README.ru.md)

# Ocean in WebGPU and WebGL2

A living sea on one web page: wind waves that rise and break, foam, flying spray, the sky from noon to the stars, clear and murky water, and a sea floor with coral reefs. Everything is computed on the graphics card in every frame, nothing is a recorded picture.
The page is a single file. It opens from the disk and needs neither a server nor the network.

The sea is built on published models and measurements. Five real seas can be chosen, each with its own wind, water and floor.

## Start

Open `bin/ocean-three-webgpu.html` in a browser with WebGPU; in Chrome on Linux it may have to be switched on at `chrome://flags/#enable-vulkan`. Where there is no WebGPU, two more pages show the same sea:

| Page | Needs | What is different |
|---|---|---|
| `bin/ocean-three-webgpu.html`, the main one | WebGPU | the graphics card itself decides in every frame what to draw; there is no debug view |
| `bin/ocean-three-webgl.html` | WebGL2 | the sea stands in a scene of the library three.js, an example for other engines |
| `bin/ocean-webgl.html` | WebGL2 | the same sea without an engine around it |

The three pages offer the same: the same seas with their floor, reefs, buoys and lanterns, the same settings, and a picture that looks alike.

The pages on WebGL2 also need the extension `EXT_color_buffer_float`, which most graphics cards have. A page that lacks something says so. While the ocean is being made, a bar shows the progress.

## What there is

- **Waves** from 1.9 cm to hundreds of metres, for winds from a calm to 100 m/s, with swell from distant storms, breaking crests, gusts and a current.
- **Foam** that is born on breaking crests, stays behind them, tears into lace and melts, with bubbles under the water.
- **Spray** that a storm tears off the crests, and a salty haze over the sea.
- **Water** with the colour and the clarity of real seas, from the clearest ocean to the green Black Sea.
- **Sky** with the sun, the moon and the stars in their places for the latitude, the day and the hour, clouds, twilight and night.
- **Floor** of sand, mud or coral sand, with banks, slopes and channels, and moving veins of light.
- **Reefs** of rocks with 39 kinds of corals, sponges and other life. What is soft sways with the waves.
- **Buoys** with lanterns that light the water, the foam and the floor, one of them sunken.
- **Under water**: the sky through the window overhead, shafts of light, floating particles, soft distance. The lens may be half in the water.
- **Plankton** that tints the water, blooms turquoise and glows at night where the water is shaken.

## Controls

- **View.** The mouse turns the camera, the wheel zooms up to twice; on a touch screen one finger turns, two zoom.
- **Movement.** W A S D or the arrows carry the camera over the sea, on a touch screen the stick at the bottom left does. Q and E or Page Up and Page Down raise and lower it, under water too, down to 10 m. Home and End take it to its highest and its lowest place.
- **Pause.** The small button in the top right corner stops the waves, the foam, the clouds and the time of day. The camera and the settings keep working, and while nothing changes the page draws no new frames.
- **Settings.** The button in the corner opens the panel; a tooltip on a name explains it. On a wide screen "More" adds the other groups. A slider at zero switches its effect off.

| Group | What is in it |
|---|---|
| Sea and wind | the sea, wind speed and direction, fetch, swell |
| Camera and view | camera on a boat, which pitches and rolls with the wave; hints, yellow marks over the reefs and banks, a click flies the camera there; wireframe; on WebGL2 a debug view |
| Water surface | crests, breaking, ripples, glitter |
| Foam and spray | amount, texture and decay of the foam, spray, haze |
| Water body | clarity, light, glow of the crests, shafts of light, particles |
| Plankton | chlorophyll, patches, bloom, glow at night |
| Sea floor | the floor, silt raised by the waves; the objects, which stand in the water while the floor is on; the lanterns of the buoys (off, flashing, steady) and how far they shine |
| Time and sky, Moon | the hour, the speed of time from real to 24×, 8× at the start, clouds; height and phase of the moon |

What the chosen sea does not have is not shown. The interface is in English or Russian, by the flags at the bottom of the panel; the page remembers the choice.

## The seas

Every sea opens on a typical day of its summer or of its best season, as if the page had just been opened with it: the camera looks towards the sun, or the moon at night, and only the language stays.

| Sea | The day | Clarity of the water | Floor |
|---|---|---|---|
| Pacific Ocean (open) | January, trade wind 5.5 m/s, long swell | 39 m | none, open ocean |
| Mediterranean Sea | July, 4.5 m/s | 24 m | sand with algae, 20 m; off at the start |
| Black Sea | July, 5.5 m/s | 16 m | dark mud, 15 m; off at the start |
| Caribbean Sea | April, trade wind 5.5 m/s | 33 m | five banks of white sand, 8 m, down to ~40 m between them; rocks, corals, buoys |
| Surin (Andaman Sea) | 1 March, 4.3 m/s | 25 m | five coral reefs on sand, 10 m |

Clarity is the depth at which a white disk is lost from sight. The winds are means of a weather reanalysis for 2020–2024 [40], the period and the direction of the swell come from a wave model [43], the clarity from measurements at sea and from satellites [28, 38, 60, 64]; that of the open Pacific is computed for its type of water.
The shapes of the banks and the reefs are made up. The numbers of each sea and their basis are in [docs/model.md](docs/model.md) §4.1.

## How it works

- **The sea is a sum of waves.** About 200 thousand waves of all lengths and directions are added up in every frame. The wind and the distance over which it blows decide how strong each one is, and each travels at the speed that physics gives it. The ripples are a second, finer sea on top of the first.
- **Crests break where the water is squeezed.** The model knows where the surface is about to fold. There the front leans forward, white water runs down it, foam is born and spray is torn off, all by one threshold.
- **Foam has a memory.** It stays on the water where it was born, drifts with the current and melts while the crest moves on. So trails and patches come out by themselves.
- **Colour follows from what is in the water.** Absorption and scattering are taken from measurements of real water types. The same numbers give the colour from above, the look under water, the visibility of the floor and the light on it. Clarity, plankton and silt change these properties, not a tint.
- **Light is one for all.** The sun or the moon, the sky, the clouds and the lanterns light the water, the foam, the floor and the objects by the same laws, in the air and through the surface.
- **One rule of the eye decides what is drawn.** A thing is drawn if a person would notice it there: by its contrast, its size, the ripples, the glitter and the murk before it. The rule is the same in every sea and saves the work that nobody would see.
- **Detail follows the pixel.** Near by there are bubbles and grains of sand, far away only what is large enough to be seen. So the picture does not shimmer.
- **The whole sea lives, the visible part is drawn.** The waves and the foam go on around the camera over a square kilometre that repeats without a seam, so one can travel as far as one likes.

## The models

| What | Model | Sources | How sure |
|---|---|---|---|
| Waves by the wind and the fetch | JONSWAP and Pierson–Moskowitz spectra, summed by the fast Fourier transform | [1–3], [5] | measured up to 21 m/s, beyond that an extrapolation |
| Ripples | spectrum of short waves, total slope by Cox and Munk | [29], [32], [67–71] | measured to 16 m/s, compared with photographs |
| Breaking | an imitation: the front leans, no curling tube | [13], [16] | shape by eye |
| Amount of foam | Monahan's law of the wind | [4], [12], [14] | measured mostly up to 12 m/s |
| Look of the foam | matte scatterer that dulls with age | [15], [17–19] | brightness measured, pattern by eye |
| Spray | plumes carried by the wind, a volumetric fog | — | by eye |
| Colour and clarity of the water | Jerlov water types, Secchi disk after Lee | [22–24], [34] | measured |
| Reflection and glitter | reflection by a rough surface, counted glints | [33], [35] | theory; share of sparkles by eye |
| Glow of the crests | scheme of the game "Atlas" | [30] | by eye |
| Floor | measured colours of sand and algae | [31] | mud and living coral are estimates |
| Sky | places of the sun, the moon and the stars, haze of clear sea air | [36], [41], [42] | to a degree; the night is brighter than in nature |
| Under water | scattering by particles, blur of the distance, the eye getting used to the light | [44], [72–75] | theory with parts by eye |
| Plankton | absorption and scattering by chlorophyll, blooms, glow of shaken water | [45–54], [59] | the glow by the order of magnitude |
| Reefs | generated shapes, tints after photographs | [76], [77] | shapes made up |

## Limitations

- A crest does not curl into a tube.
- The waves repeat every kilometre, the shorter ones and the ripples more often, each along its own direction.
- Above the winds that were measured, both the waves and the foam are an extrapolation.
- The waves do not change over a bank or a slope, and there is no shore.
- Lamps cast no shadows, and foam does not shade the floor.
- A sea has nine different rocks, turned and scaled in many ways.

The full list is in [docs/model.md](docs/model.md) §5.

## Read more

| Document | What it answers |
|---|---|
| [docs/model.md](docs/model.md) | how each thing is computed: formulas, constants, what they are fitted to |
| [docs/rendering.md](docs/rendering.md) | how a frame is put together on WebGL2 and WebGPU, what keeps it fast, and what the ocean asks of an engine |
| [AGENTS.md](AGENTS.md) | the rules for working with the code |

The sources are in `src/`, the pages are built by `python3 build.py`, with nothing but Python. A sea is one file in `src/scenes/`: its place, air, water, waves, floor and objects in physical units, and where the numbers come from. A new sea needs no change of the code.

## Sources

1. Tessendorf J. Simulating Ocean Water. SIGGRAPH course notes, 2004 revision.
   <https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf>
   The FFT method, horizontal displacement, the Jacobian as a sign of a surface fold.
2. Hasselmann K. et al. Measurements of wind-wave growth and swell decay during the Joint North Sea
   Wave Project (JONSWAP). Deutsche Hydrographische Zeitschrift, Reihe A (8°), Nr. 12, 1973.
   <https://repository.tudelft.nl/record/uuid:f204e188-13b9-49d8-a6dc-4fb7c20562fc>
   The spectrum of wind waves with limited fetch.
3. Pierson W. J., Moskowitz L. A proposed spectral form for fully developed wind seas based on the
   similarity theory of S. A. Kitaigorodskii. Journal of Geophysical Research, 69(24), 5181–5190,
   1964. <https://doi.org/10.1029/JZ069i024p05181>
   The spectrum of a fully developed sea.
4. Monahan E. C., O'Muircheartaigh I. Optimal power-law description of oceanic whitecap coverage
   dependence on wind speed. Journal of Physical Oceanography, 10(12), 2094–2099, 1980.
   <https://researchrepository.universityofgalway.ie/entities/publication/955c2fc7-e4f6-4a44-ab15-7e7073732378>
   Foam fraction as a function of wind speed.
5. Gerstner F. J. Theorie der Wellen. Abhandlungen der Königlichen Böhmischen Gesellschaft der
   Wissenschaften, Prague, 1802; reprinted in Annalen der Physik, 32(8), 412–445, 1809.
   <https://en.wikipedia.org/wiki/Trochoidal_wave>
   A wave with circular particle motion.
6. Schlick C. An Inexpensive BRDF Model for Physically-based Rendering. Computer Graphics Forum,
   13(3), 233–246, 1994. <https://doi.org/10.1111/1467-8659.1330233>
   The Fresnel approximation.
7. Narkowicz K. ACES Filmic Tone Mapping Curve. 2016.
   <https://knarkowicz.wordpress.com/2016/01/06/aces-filmic-tone-mapping-curve/>
   The tone mapping curve.
8. Perlin K. Improving Noise. ACM Transactions on Graphics, 21(3), 681–682, 2002.
   <https://doi.org/10.1145/566654.566636>
   Gradient noise with smooth interpolation.
9. Sigg C., Hadwiger M. Fast Third-Order Texture Filtering. GPU Gems 2, chapter 20, 2005.
   <https://developer.nvidia.com/gpugems/gpugems2/part-iii-high-quality-rendering/chapter-20-fast-third-order-texture-filtering>
   Bicubic filtering in four texture fetches.
10. Acklam P. J. An algorithm for computing the inverse normal cumulative distribution function.
    2000. Discussion of the algorithm: <https://stackedboxes.org/2017/05/01/acklams-normal-quantile-function/>
    The quantile function of the standard normal distribution.
11. Jarzynski M., Olano M. Hash Functions for GPU Rendering. Journal of Computer Graphics
    Techniques, 9(3), 21–38, 2020. <https://www.jcgt.org/published/0009/03/02/paper.pdf>
    The integer hash `pcg2d`.
12. Albert M. F. M. A., Anguelova M. D., Manders A. M. M., Schaap M., de Leeuw G. Parameterization
    of oceanic whitecap fraction based on satellite observations. Atmospheric Chemistry and
    Physics, 16, 13725–13751, 2016. <https://doi.org/10.5194/acp-16-13725-2016>
    The data on which Monahan's formula is built.
13. Duncan J. H. An experimental investigation of breaking waves produced by a towed hydrofoil.
    Proceedings of the Royal Society A, 1981. <https://data-ww3.ifremer.fr/BIB/Duncan_PRSLA1981.pdf>
    The breaking zone is a turbulent region on the front face at the crest.
14. Callaghan A. H. et al. Observed variation in the decay time of oceanic whitecap foam. Journal
    of Geophysical Research: Oceans, 2012.
    <https://data-ww3.ifremer.fr/BIB/Callaghan_etal_JGR2012.pdf>
    The decay time of whitecap foam.
15. A review of whitecap stages (active stage A and residual foam of stage B). Remote Sensing, 2021.
    <https://doaj.org/article/a53f540f7deb493d85d2421efbf1dfa5>
    Residual foam covers an area 1.5–40 times larger than an active whitecap.
16. Banner M. L. et al. Crest slowdown before breaking. Physical Review Letters, 2014.
    <https://data-ww3.ifremer.fr/BIB/Banner_etal_PRL2014.pdf>
    A breaking crest slows down to about 0.8 of the wave speed.
17. Koepke P. Effective reflectance of oceanic whitecaps. Applied Optics, 23, 1816–1824, 1984.
    <https://scilit.com/publications/d02e8fb48e351aa7a4b6391ef50b0338>
    The effective reflectance of foam is about 22 %, it falls as the foam ages.
18. Frouin R., Schwindling M., Deschamps P.-Y. Spectral reflectance of sea foam in the visible and
    near-infrared. 1996. <https://modis.gsfc.nasa.gov/sci_team/pubs/abstract_new.php?id=03642>
    The reflectance of foam is high and almost flat across visible colours.
19. Dupuy J., Bruneton E. Real-time Animation and Rendering of Ocean Whitecaps.
    <https://doi.org/10.1145/2407746.2407761>
    Whitecap coverage far away comes from prefiltered statistics, through mip levels.
20. Samelson. Surface drift of about 3 % of the wind speed (US CLIVAR poster, 2020).
    <https://usclivar.org/sites/default/files/meetings/2020/posters-surface/SCW2020poster_RMS.pdf>
21. Observation and estimation of Lagrangian, Stokes and Eulerian currents induced by wind and
    waves at the sea surface. <https://arxiv.org/pdf/0810.3537>
    Surface currents of 1–3 % of the wind speed.
22. Solonenko M. G., Mobley C. D. Inherent optical properties of Jerlov water types. Applied Optics,
    54(17), 5392–5401, 2015. <https://opg.optica.org/ao/abstract.cfm?uri=ao-54-17-5392>
    Absorption and scattering of types I–III by wavelength (tables 4–6).
23. Mobley C. Ocean Optics Book: Petzold's measurements.
    <https://oceanopticsbook.info/view/scattering/petzolds-measurements>
    The particle phase function: mean cosine 0.924, backscattering fraction 0.0183.
24. Jiang D. et al. A Secchi depth algorithm: the Kd formula (Lee et al. 2005, 2013), QAA
    (Lee et al. 2002) and the disk visibility (Lee et al. 2015). <https://tsukuba.repo.nii.ac.jp/record/51822/files/ISPRS_152.pdf>
25. Morel A. et al. Optical properties of the "clearest" natural waters. Limnology and Oceanography,
    52, 217–229, 2007. <https://www.obs-vlfr.fr/proof/ftpv/biosope/prj_life/others_papers/accepted/Morel_et_al_LO_07.pdf>
26. Optical properties of the waters of Turkey: Jerlov types of the Mediterranean and Black Seas (METU thesis,
    tables 9–10). <https://open.metu.edu.tr/bitstream/handle/11511/17490/index.pdf>
27. Zhao J. et al. Kd(490) of the waters of Florida and the Caribbean Sea (NOAA, 2013).
    <https://www.aoml.noaa.gov/phod/docs/Zhao_RSE2013_Kd_assessment.pdf>
28. Phongsuwan N. et al. Status and changing patterns on coral reefs in Thailand during the last two decades. Deep-Sea Research II 96, 19–24, 2013.
    <https://www.sciencedirect.com/science/article/abs/pii/S0967064513000726> Secchi depth ~20 m at the Surin and Similan Islands.
29. Mobley C. Ocean Optics Book: Cox–Munk sea surface slope statistics.
    <https://oceanopticsbook.info/view/surfaces/cox-munk-sea-surface-slope-statistics>
    Surface slope variance: `0.003 + 5.12·10⁻³·U`.
30. Mihelich M., Tcheblokov T. Wakes, Explosions and Lighting: Interactive Water Simulation in Atlas. GDC, 2019.
    <https://gdcvault.com/play/1025819/Advanced-Graphics-Techniques-Tutorial-Wakes>
    The scheme of the crest glow: height of the point, view toward the sun, tilt of the normal.
31. Maritorena S., Morel A., Gentili B. Diffuse reflectance of oceanic shallow waters: influence of
    water depth and bottom albedo. Limnology and Oceanography, 39(7), 1689–1703, 1994. Floor spectra
    from the OSOAA data: <https://frouingroup.ucsd.edu/RT_demo/OSOAA/OSOAA_V2.0/fic/info_OSOAA_SEA_BOTTOM_REFLECTANCES.txt>
32. Cox C., Munk W. Measurement of the roughness of the sea surface from photographs of the sun's
    glitter. Journal of the Optical Society of America, 44(11), 838–850, 1954.
    <https://data-ww3.ifremer.fr/BIB/Cox_Munk_JOSA1954.pdf> Data up to 14 m/s, the mean square slope there is
    (tan 16°)².
33. Bruneton E., Neyret F., Holzschuch N. Real-time Realistic Ocean Lighting using Seamless Transitions
    from Geometry to BRDF. Computer Graphics Forum, 29(2), 487–496, 2010.
    <https://evasion.inrialpes.fr/Publications/2010/BNH10> Mean Fresnel (eq. 26), mean sky (eq. 22).
34. Pope R. M., Fry E. S. Absorption spectrum (380–700 nm) of pure water. II. Integrating cavity
    measurements. Applied Optics, 36, 8710–8723, 1997. <https://omlc.org/spectra/water/abs/pope97.html>
35. Deliot T., Belcour L. Real-Time Rendering of Glinty Appearances using Distributed Binomial Laws on
    Anisotropic Grids. Computer Graphics Forum, 42(8), 2023. <https://arxiv.org/abs/2306.05051>
    Counting of glinting facets (eq. 3–4); it also cites Zirr, Kaplanyan 2016.
36. MODTRAN: aerosol models, including Rural-VIS-23km. <https://help.agi.com/stk/Content/comm/MODTRANmodel.htm>
37. Lottes T. FXAA. NVIDIA, 2009. Edge smoothing over the finished frame by luma.
38. Detecting centennial changes in the clarity and colour of the Red and Eastern Mediterranean Seas by retracing the
    “Pola” expeditions.
    Frontiers in Marine Science, 2024. <https://www.frontiersin.org/articles/10.3389/fmars.2024.1358899/full>
    The mean of 24 m is for both seas together.
39. Lee M. E., Latushkin A. A., Martynov O. V. Long-term variability of the transparency of the surface waters of the
    Black Sea. Fundamental and Applied Hydrophysics, 11(3), 2018 (in Russian).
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
55. Centurioni, Niiler, 2003. Surface drifters: the current of 0.3 m/s to the west in the Venezuela Basin of the Caribbean Sea.
56. Lewis et al. Renewable Energy 114, 2017. The profile of tidal currents by depth, the seventh root.
57. Black Sea Environmental Programme. Mean salinity of the Black Sea, 18.2 g/kg.
58. FAO survey of the Thai coast. Salinity in the south of the Andaman Sea, 32.6–32.8 g/kg.
59. Stanichny, Kubryakova, Kubryakov, 2021. Brightness of a coccolithophore bloom in the Black Sea: Rrs 0.018 1/sr at 555 nm for 10 million cells per litre.
60. Churilova T. et al. Frontiers in Marine Science 4:90, 2017. The deep western part of the Black Sea, August 2011: Secchi depth 16 ± 2.1 m, chlorophyll 0.15–0.30 mg/m³.
61. Karageorgis et al., 2008; Yücel, Oceanologia, 2018. Chlorophyll of the eastern Mediterranean Sea in summer, 0.08–0.19 mg/m³.
62. Aguirre, Geofísica Internacional, 2014. Chlorophyll of the open Caribbean by satellite, July 2001: 0.109 ± 0.023 mg/m³.
63. Morel A. et al. Remote Sensing of Environment 111, 2007. The Secchi depth by the chlorophyll.
64. NASA MODIS-Aqua by NOAA ERDDAP, monthly: attenuation at 490 nm, https://coastwatch.pfeg.noaa.gov/erddap/griddap/erdMH1kd490mday.html, and chlorophyll,
    https://coastwatch.pfeg.noaa.gov/erddap/griddap/erdMH1chlamday.html. The Similan Islands, 18 February – 5 March 2008–2021: 0.034–0.036 1/m and 0.13–0.16 mg/m³ in the clearest weeks, 0.042 1/m and 0.20 mg/m³ on the median; south of Grand Cayman in April: 0.024 1/m and 0.07 mg/m³.
65. Jantzen C. et al. Benthic Reef Primary Production in Response to Large Amplitude Internal Waves at the Similan Islands. PLoS ONE 8, e81834, 2013.
    https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0081834. Light at 7 and 20 m, table 1.
66. OSCAR, ocean surface currents by satellite, by NOAA ERDDAP, https://coastwatch.pfeg.noaa.gov/erddap/griddap/jplOscar.html. April 2014–2018 south of Grand Cayman.
67. Bringer A., Chapron B., Mouche A., Guérin C.-A. Revisiting the Short-Wave Spectrum of the Sea Surface in the Light of the Weighted Curvature Approximation. IEEE Transactions on Geoscience and Remote Sensing, 52(1), 679–689, 2014.
68. Yurovskaya M. V., Dulov V. A., Chapron B., Kudryavtsev V. N. Directional short wind wave spectra derived from the sea surface photography. Journal of Geophysical Research: Oceans, 118, 4380–4394, 2013. <https://doi.org/10.1002/jgrc.20296>
69. Plant W. J. A relationship between wind stress and wave slope. Journal of Geophysical Research, 87(C3), 1961–1967, 1982. <https://doi.org/10.1029/JC087iC03p01961>
70. Guimarães P. V. et al. A data set of sea surface stereo images to resolve space-time wave fields. Scientific Data, 7, 145, 2020. <https://doi.org/10.1038/s41597-020-0492-9>. Photographs and wind of the platform at Katsiveli, Black Sea, 2011 and 2013.
71. Fedorov A. V., Melville W. K., Rozenberg A. An experimental and numerical study of parasitic capillary waves. Physics of Fluids, 10, 1315–1323, 1998.
72. Mobley C. D., Sundman L. K., Boss E. Phase function effects on oceanic light fields. Applied Optics 41, 2002. The phase function of Fournier and Forand for the particles of Petzold.
73. Wells, 1973; Hou et al., 2008. The contrast that sea water leaves of a pattern, by the Hankel transform of the phase function.
74. Ma, Hanselaer, Teunissen, Smet. The effect of adapting field size on chromatic adaptation. Optics Express 28, 2020.
75. Rinner O., Gegenfurtner K. Time course of chromatic adaptation. Vision Research 40, 2000.
76. Gibson S. Surface nets, 1998.
77. Hochberg et al. Coral Reefs 23, 2004. The spectra of corals, their blue mode.
