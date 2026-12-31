**English** | [Русский](model.ru.md)

# The model: sea, light and life

How each thing on the page is computed: the formulas, the constants, what they are fitted to and where the model ends. An overview is in [README.md](../README.md), the order of the passes and the meshes are in [rendering.md](rendering.md).

Numbers in square brackets are the sources listed in [README.md](../README.md#sources). Paths of scripts are given relative to `src/`, those of shaders relative to `src/webgl/shaders/`; the shaders of WebGPU are in `src/webgpu/shaders/`, most of them under the same names
with the ending `.wgsl`, and count by the same formulas.

## 1. Wave geometry

### 1.1. The sea as a sum of many waves

The surface is a sum of sinusoids of different length and direction: 196,608 waves in three 256×256 grids.
The sum is computed by the inverse fast Fourier transform (FFT) following Tessendorf [1]: a texture
holds the amplitude and phase of each wave, and the FFT turns them into the surface height.

Grids (cascades):

| Cascade | Tile size | Wavelengths | Texel size |
|---|---|---|---|
| 1 | 1000 m, along the axes | from 25 m | 3.9 m |
| 2 | 447 m, turned by 26.6° | from 7 to 25 m | 1.75 m |
| 3 | 79.8 m, turned by −28.6° | from 0.8 to 7 m | 0.31 m |

A single grid cannot give both long swells and fine ripples at once. The grids split the waves by length without
overlap (`KCUT`), and the result is summed. The tiles repeat across the sea, and the repeats must not show. In light wind nearly all the waves are shorter than 25 m, so
they are split between two tiles turned against the first one and against each other: the repeats of one small tile along the axes would line up in
rows up to the horizon. A tile is given by two integers (`TILES`, `common/config.js`), so each of them closes over 1000 m, the period of the foam.

### 1.2. Which waves the wind raises

The amplitudes come from the JONSWAP spectrum [2] with limited fetch. Fetch is the distance over which
the wind builds up a wave. Two sliders set the spectrum:

- "Wind speed" raises the wave energy.
- "Fetch" shifts the spectral peak: a short fetch gives a young, steep sea, a long one gives long
  developed swells.

```
ω_p = max( 22·(g²/(U·F))^(1/3), 0.877·g/U )     peak frequency
α   = 0.076·(U²/(F·g))^0.22                      energy level
S(ω) = α·g²/ω⁵ · exp(−1.25·(ω_p/ω)⁴) · 3.3^r     r: peak sharpness
```

The dependence of `ω_p` and `α` on fetch, the peak enhancement factor 3.3 and the peak widths 0.07 and 0.09 are taken from JONSWAP [2].
The second argument of `max` is the fully developed sea limit of Pierson and Moskowitz [3].

The directional distribution is simplified and not taken from JONSWAP: 90 % of the energy follows a cos² law around
the wind direction, 10 % is uniform within ±90° of the wind. There are no waves against the wind: in a wind sea
their energy is negligible, and in the model they would run against the current that carries foam and ripples. Random amplitudes and phases come from the integer
hash `pcg2d` [11] of the cell index.

**Swell** is a separate slider (0–5 m, 0 — none): long waves from distant storms that do not depend on the local wind and may come from any side.
It is a narrow bell around the peak period (10 % in frequency, ~14° in direction) added to the first cascade; its period and direction
belong to the sea (§4.1). The gain comes from the sum over the grid, so the height is exactly the one on the slider. A swell raised high gets
a longer period, so that its height stays below 0.04 of its length. Foam and breaking follow the crests of the whole sea, but the size of the breakers comes from the wind waves only.

### 1.3. Motion in time

Each wave travels at its own speed. The speed is set by the dispersion relation
`ω² = g·k·tanh(k·h)`: long waves are faster than short ones, and in shallow water (`h` is the depth) all of them
slow down. The first FFT pass (`simulation/fft_first.frag`, function `timePack`) rotates the phase of each wave
by `ω·t` every frame. The phase is computed in integers: each frequency is rounded to a multiple of 2π/4096 rad/s,
time is counted in ticks of 1/4096 s modulo 2²⁴ (a period of 4096 s), and the phase `2π·(n·t mod 2²⁴)/2²⁴` comes from an
unsigned integer product, exactly. A float phase `ω·t` loses precision as the session goes on; the integer one does not.

The waves are also carried by the surface current `u`, the same one that carries foam and ripples (section 1.6,
section 2.1): the drift by the wind, `0.03·U` along it, plus the own current of the sea (`currentAt`, `common/ocean/medium.js`). `K·u` is added to the frequency of each wave (Doppler shift); in `timePack` this is the factor
`exp(−i·K·u·t)`, that is, the whole wave field shifts by `u·t`. The drift enters the same way, as an integer: the accumulated
drift modulo the tile, in fractions of the tile × 2²⁴ (`common/ocean/simulate.js`). Without it the foam and ripples, which travel with
the current, would slide over the waves, and the water would seem to run backwards.

**The own current** of a sea is one velocity for the whole of it and does not depend on the wind. The Black Sea has it: 0.4 m/s to the south, the Rim Current along the
western shore (0.3–0.5 m/s). Off the Cayman Islands the current is weak and turns with the eddies, 0.16 m/s on the mean [66], and it is taken as 0; in the open Caribbean, in the Venezuela Basin, it is 0.3 m/s to the west [55]. For places like the other three no measurements were found, and it is 0 there.
Under the surface the two parts go apart. The drift by the wind falls to a tenth in the upper metres, `0.1 + 0.9·exp(−z/(1 + 0.5·Hs))` (by eye). The own current falls as
`(1 − z/h)^(1/7)`, the profile measured in tidal currents [56]: nearly the same at all depths, less only near the floor. The floating buoy and its rope get both at their depth; the clouds of
plankton (§4.5) are carried by the own current as a whole, and only the drift by the wind tears them.

### 1.4. Sharp crests

A sum of sinusoids gives rounded hills. A real wave has a sharp crest and a flat trough: water
particles move in circles and shift towards the crest. So the FFT also computes the horizontal displacement of points
(as in Gerstner waves [5]). The "Crest sharpness" slider is a multiplier on this displacement.

The same FFT gives the surface slopes for lighting and the Jacobian, a number that shows whether
the surface is compressed or stretched at a point. Away from a crest the Jacobian is close to 1, on a sharp
crest it is smaller; below 0 the surface intersects itself. Foam, breaking and
spray are built on the Jacobian.

### 1.5. Crest breaking

A height-field model cannot curl a crest over: it has one height at each point. Breaking is imitated: where the smoothed
Jacobian is below the foam birth threshold (section 2.4; the same threshold as for foam, with a smooth transition), the
whole front of the wave leans forward in the direction of its travel, the top more than the slope, and the front face becomes
steep. Right below the crest, white water is drawn on the front face: a narrow band of up to 1.8 m that
travels with the crest. This is how the breaking zone looks in observations: a small turbulent
region on the front face right at the crest [13]. The "Crest breaking" slider controls both
effects.

The crest-top mask and the exhaustion by which foam is born (section 2.1) are not used by the breaking shift and the white water: they
switch per cell of about 1 m and from frame to frame, and the white-water edge would jump with them. Near the camera
the Jacobian is read with a cubic B-spline, otherwise the edge steps across the `jacTex` cells of 3.9 m.
The front face is determined from the large wave, the first cascade and the second at level `LODJ`, without short waves:
with the full normal, ripples would cut flickering patches out of the band. The front edge of the band is torn: swirl-warped noise
in the coordinates of the foam pattern (its copies, section 2.5), stretched 1.5 times in the direction of wave travel,
tears it into tongues running down the face. At the true surface scale a fourfold stretch without the warp would line the tongues
up into an even comb.
The tongues only cut away white water, they do not widen the band; far away, where they are smaller than a pixel, the edge is smooth.

The shift of the water point with rest point `p` is `λ·n` (`common/breakfield.glsl`):

```
λ = breaking · (0.25·Hs_wind + 0.2) · 2 · m(p) · φ(q),     φ(q) = q² / (1 + q²/2.25),     q = η_large / (0.5·Hs + 0.3)
```

- `m` is the breaking mask: once per frame the pass of the smoothed Jacobian (`simulation/jac.frag`) writes the soft foam birth
  threshold on it into its fourth channel (16 bits, with mip levels), and `m` is its level 2.6 (boxes of ~23 m, like a Gaussian of
  ~12 m) divided by 0.35, the peak of a crest line averaged this way;
- `n` is the direction across the crest: the wind direction projected on the eigenvector of the Jacobian components with the
  largest eigenvalue, the direction in which the surface is compressed (`breakDir`). Its length is at most 1. At the ends of crests,
  where no direction stands out, it passes smoothly to the wind: a unit vector would flip its sign there from point to point
  and tear the surface by up to 8 m at 100 m/s;
- `η_large` is the height of the large wave: the first cascade and the second at level `LODJ`. With the exact height the short
  waves on the front would make the shift oscillate on their own scale and turn single triangles inside out;
- the top also drops by `0.25·λ·q`.

`m`, `n` and `η_large` depend only on the water point and the time, not on the mesh or the camera, so neighbouring vertices
along a crest get close shifts and the shape does not change as the camera turns; a shift computed per vertex and limited
against its neighbours on a mesh that slides with the camera gives teeth and sheets. Checked in numpy on profiles of
the first cascade sampled every 0.25 m at 40 and 100 m/s: the profile does not cross itself, and the shift changes along
the crest by at most 0.17 m per metre.

The shift moves the vertices, but not the foam on the water. Vertices within a cell shift unevenly, and
the rest point interpolated over a triangle would lie on the water piecewise linearly: the foam pattern would stretch
with the triangles and break at their edges. So the water shader finds the exact rest point of each
pixel: the shift is known as a function of the rest point, and the equation `λ = λ(q − n·λ)` is solved by secants along `n`.
The normal of the leaning front comes from the same map (§4.1), and the foam pattern keeps its proportions on it through the
copies of the pattern (section 2.5); the vertices, the rest-point solve, the waterline and the probe read the same fields.

### 1.6. Ripples

Ripples are the waves from 3.2 m to 1.9 cm. They change only the normal; the shape of the surface stays the same. The FFT of the sea has no waves shorter than 0.8 m at all.
Those of 0.8–3.2 m it does have, and they stay in the shape of the surface, but the light takes their slopes from the ripples: between 3.2 and 2 m one set gives way to the other
(`shortShare` in `common/ocean/spectrum.js`, the same in `simulation/fft_first.frag`).

Ripples are random waves with an inverse FFT of their own, computed once per frame in three square tiles (`common/scene/ripples.js`, `scene/ripinit.frag`, `ripfirst.frag`, `ripfft.frag`); the water shaders add up the tiles (`rippleG` in `scene/watersurface.glsl`):

| Side of the tile | Waves |
|---|---|
| 60 m | 3.2–0.62 m |
| 14 m | 62–14 cm |
| 1.9 m | 14–1.9 cm |

Each wave runs at its own speed by the law of capillary-gravity waves: `c = √(g/k + (σ/ρ)·k)`, `σ/ρ ≈ 7.4·10⁻⁵ m³/s²`; surface tension keeps it from falling below ~0.23 m/s. It is carried at this speed along the wind and not across its own crest: real waves run across
their crests, but then those with the crest along the wind run in lines across it, and the eye catches on them. Each wave also falls out of step to a slow rhythm of its own, or one pattern would travel along whole (`scene/ripfirst.frag`). The pattern as a whole is carried by
the surface current (section 1.3), like the foam. The tiles are turned at different angles to the wind, and the pattern is bent by a few metres over tens of metres, so the repeats do not line up.

**Direction.** The waves stand in a wide fan over the half-plane downwind, a little weaker towards its sides. At sea decimetre waves run almost equally in all directions [68]. Waves that cross at wide angles give short peaks,
a narrow fan would give long even crests.

**Crests.** The water is shifted towards the crests, as in the large waves (section 1.4), but more strongly: up to 5 times (`rippleSharp`). Where waves of different directions meet, the water rises in short pointed peaks. The rms compression is held at 0.32:
beyond that the surface folds over itself and the crests flicker. The shifted picture is laid on a grid twice as fine as the FFT, 512², by a cubic spline (`scene/ripmap.frag`).

**Capillaries.** Trains of waves 4–9 mm long run before the crests of steep waves of 3.5–9 cm (`capillaries`) [71]. They are seen only from a few metres.

**Strength by the wind.** How the variance of the slopes is shared between the lengths comes from the spectrum of short waves of Bringer et al. [67] for 5–15 m/s. In light wind viscosity puts the short ripples out: a wave grows only when the wind gives it more energy
than viscosity takes [69]. Waves of 1 cm appear from 3.5 m/s, of 2 cm from 2.8 m/s, of 5 cm from 2 m/s; below 1 m/s there are no ripples. Their sum below 5 m/s follows measurements at sea [32, 68]. Above 16 m/s the ripples do not grow.
Waves shorter than 1.9 cm are not drawn and count only as roughness. Up to 8 m/s only 55 % of this variance is shown as waves, from 11 m/s all of it; the rest goes into the roughness. Compared with photographs from the platform [70] and from a ship, the full amount makes the ripples in light wind about 1.35 times too contrasty.
In strong wind the ripples below 14 cm are shown weaker: their slope goes down from 0.14 at 11 m/s to 0.08 at 20 m/s (`ripStorm`, by eye, after photographs of a rough sea), and the rest goes into the roughness too.

The slopes of all waves together have the variance of Cox and Munk, `0.003 + 0.00512·U` [29], with `U` not above 16 m/s. What the FFT waves and the ripples do not show stays in the roughness of the glint and the reflection (§4.1). In a storm the FFT waves
alone may exceed this sum; the ripples keep their own variance then (`rippleRest` in `common/scene/frame.js`). A pixel seen at a grazing angle covers a long strip of
water: at 46 m from the usual camera, 5 cm across and 18 cm in depth. The tiles are read with the anisotropic filter, which averages along the strip, so the waves running across the view stay visible much farther than
the ones running along it. How much is left is a fit by the two sides of the strip (`ripKeep`, numpy). Fading ripples are amplified: a share `W` of the variance is shown as `W^0.8`, or the water would turn matte from
30–50 m on (the exponent is chosen by eye). From 11 to 20 m/s this fades out: in a storm the far water is grey and even. The variance that is not shown goes into the roughness of the glint and the reflection (§4.1), so
that at any distance the total is the full Cox–Munk variance.

The ripple height lives in rest coordinates, so its slope is added to the FFT slopes before the transform through the
Jacobian of the surface (§4.1): where a wave stretches the surface (back slope, trough) the ripples are longer and flatter,
where it compresses it (crest) they are shorter and steeper, as short waves are modulated by long ones on the sea. The
variance they show changes by the mean squared stretch of the inverse Jacobian.

**Gusts.** The ripples are not the same everywhere: the variance of their slopes is multiplied by a field of patches from ~15 to 250 m stretched along the wind
(`gustK`), so the water is darker and rougher in some places and smoother in others. The patches run downwind at 0.4 of the wind speed. The contrast is strongest in light wind and
falls towards 14 m/s; the mean over the sea stays that of Cox and Munk. The shape, the speed and the contrast are chosen by eye. Large waves carry the ripples unevenly too: there are more of them on the crest and just before it, fewer in the trough.
The current also carries patches of a few metres where the ripples are stronger or weaker.
Under foam the variance of the ripples falls to a sixth.

Ripples rock the foam like a Gerstner wave: the displacement is the slope of the ripples divided by the wavenumber,
the surface compression is `1 + div` of the displacement, for a sinusoid `1 − k·h`. The foam is drawn without the ripples, by a pass of its own ([rendering.md](rendering.md) §1), and the
water shader takes it from the pixel that this displacement points to (`foamStep`; `ripOff`, centimetres, oscillating around zero). The density is divided by the compression
(`ripJ`, within 0.5–2) before it is decided where the foam is white: the net of thin threads in melting foam comes from this. The foam rocks back and forth in time with the running ripples and is denser on their crests,
but does not drift away. The effect grows with the ripples, that is, with the wind, and fades with them far away.

## 2. Foam

### 2.1. Where it is born and how it dies

Foam is born on a crest and decays when the crest moves on. A separate pass (`simulation/foam.frag`)
maintains a 1024×1024 foam texture over the whole first cascade (texel about 1 m, two 16-bit floating-point
numbers, `RG16F`: foam and the bubbles under it, §4.1). Every frame:

```
foam = max( previous_foam · exp(−decay·dt),  birth )
birth = crest · (1 − spent) · ((threshold − jacobian) / width)^0.7,   from 0 to 1
```

The deeper the Jacobian has dropped below the threshold, the sharper the crest and the denser the foam. The decay rate is set by
the "Foam decay" slider (0.2–2 1/s, default 0.7, time constant ~1.4 s): this is the lower end of
the observed 1.4–4.8 s [14], and the trails behind the crests are shorter because of it. The slider does not go down to zero: foam
would not decay and would accumulate without end.

Foam is a passive tracer; it is carried by the surface current (section 1.3), in which the drift by the wind is about 1–3 % of the wind speed [20, 21].
Every frame the foam field shifts by `u·dt` (transport "back along the current" in the foam
pass). The density is drawn where the foam lies, with no time shift.

Foam is born only at the top of a crest, not over the whole face. The factor `crest` is 1 if
the Jacobian at the point is not higher than 2 m ahead and behind along the wave: the minimum of compression is the top. Without
this mask the threshold picked out the whole upper part of the wave: for a sinusoid the Jacobian is below 1 over its whole upper
half.

The texture is tied to the water at rest. The water only moves along its orbit, and the crest passes through it
at the wave speed. Foam born at the top stays in place, the crest moves on, and a fading trail
stretches behind it. This is how an active whitecap turns into residual foam, which covers
a larger area [15].

A real whitecap loses energy when it breaks, and its active stage is short. An FFT crest
loses no energy and would "break" as long as the Jacobian is below the threshold, leaving a trail of tens of metres.
So the trail length is limited by the factor `spent`: a crest stops laying foam when the fresh
foam from it lies behind at the distance it travels in the time `tA`. The speed of a breaking crest
is taken as 0.8 of the peak wave speed: a crest slows down before breaking [16]. The time `tA`
varies over the sea with smooth noise from 0.6 to 1.4 s, otherwise a long crest would leave a regular
dashed line.

### 2.2. Wave crests foam, not ripples

The Jacobian for foam is smoothed: the second cascade is read from mip level 3, that is, averaged over 14 m, and the third is not read
(`FOAM_LOD`). Without smoothing the threshold triggers on every steep ripple, and the water is covered with
identical small spots.

The smoothed Jacobian is assembled once per frame. A separate pass (`simulation/jac.frag`) writes its three
components into the 256×256 texture `jacTex` (`RGBA16F`, with mip levels) on the cells of the long cascade.
The foam pass, the white water and the vertices read them in one texture fetch instead of four and compute
the Jacobian from them. The components are stored, not the Jacobian itself: when interpolating a ready Jacobian, its minima
would fall on the cell nodes every 3.9 m, and the crest-top mask (section 2.1) would give birth to foam on a regular
grid.

### 2.3. Foam at the breaking point

In the sharpest third of the foam area, foam is born with a reserve of several "layers": 2 at the middle
position of the "Foam breakup" slider, from 4 at 0 to 1 at 1. The reserve is multiplied by the "Crest
breaking" slider. A value above 1 looks the same on screen as 1, but decays longer: the patch stays
solid longer, then the foam tears into a veil. The patch is wider than the crest by 2 m on
each side and stretches 1 m back from it, not forward. This birth is subject to the same crest-top
mask and exhaustion as in section 2.1.

### 2.4. How much foam

The fraction of the sea under foam grows with wind by Monahan's formula [4]: `W = 3.84·10⁻⁶·U^3.41`. Where foam
is born is set by the wind: the birth threshold is the area fraction at which the target fraction of visible foam is
`0.15 · min(2·W, 45 %)`. The threshold does not depend on the "Foam amount" slider, so spray, the breaking shift and the white water
(section 3, section 1.5) do not depend on it either.

The "Foam amount" slider (0–0.03, default 0.015; the panel shows `value / 0.015`, 0 to 2) amplifies the displayed foam density, linearly in visible
foam: `value / 0.015` is how many times more visible foam there is than by default; 0 is no foam,
0.03 is twice as much. The visible fraction grows non-linearly with the gain (at half the gain about
15 % of the visible foam remains), so a table inverts it (`FOAM_R`, `FOAM_K`, `foamGain`). The table was
measured on frames: top view from ~200 m, 200 frames, mean foam coverage at wind 12, 20, 30 and
45 m/s; the ratio to the default view hardly depends on wind (spread ~10 %).

The Jacobian threshold is found through statistics. The Jacobian is distributed almost normally, and its
standard deviation `σ` is computed from the spectrum on the CPU. The threshold below which a
fraction `c` of the area lies is
`1 − z(c)·σ`, where `z` is the quantile function of the standard normal distribution [10]. The visible foam `V` is not
equal to the fraction `c`: the trail behind the crest widens the patch, and weak foam is not visible on screen. The relation
`V = 1.35·c^1.36` was measured on frames and is inverted in the code (`coverOf`). It was measured before
foam birth was limited to the crest top and the trail length (section 2.1), so the visible foam at the default
is below the target: 0.017 against 0.032 at 20 m/s, 0.024 against 0.068 at 45 m/s.

### 2.5. How foam looks

Sea foam is a matte scatterer with a high reflectance that is almost the same across visible colours
[18]; aged foam is duller, and its effective reflectance is about 22 % [17]. So the colour of foam is
the albedo multiplied by the diffuse light of the sun and the sky, with no specular sparkles and no iridescence. The albedo depends
on the "age" of the foam: fresh ≈ 0.92 of white, aged ≈ 0.62.

What is drawn depends on the pixel size on the water `fpS` ([rendering.md](rendering.md) §3; the transitions are smooth):

- Far away (pixel larger than ~3 m): only the coverage fraction from the foam mip level, an even matte white.
  Whitecap coverage is filtered the same way in work on real-time foam [19].
- In the middle: the shape of the patches. The edge is torn by noise stretched in the direction of wave travel (`foamLook`), sparse foam is
  modulated by noise with periods of 19 m and 7 m (these patches fade last, at a pixel of 1–3 m), inside are soft clumps from 17 cm to 7 mm (`foamClumpsD`).
  Decaying foam tears into lace: gaps open along a static, almost round pattern, the more
  the older and thinner the foam. Fresh foam on the crest is solid.
- Near (pixel smaller than ~3 mm): bubbles. Fresh foam is a dense mass of bubbles 1.6–9 mm
  (`raft`), with faint sun glints on their caps. In decaying foam, burst bubbles leave round
  gaps from 1 to 8 cm with a soft edge and a thin light wall (`bubbles`). A gap is the distance
  to a random point in the cell, not the border between cells, so there is no grid.

Foam and water are mixed in the pixel by the opacity of the foam and by its whiteness (`foamCover`, `scene/water.frag`): white threads weigh up to
4 times more than the water under them and cover it, dark places up to 4 times less and let it through. In the last thin remnants the range
grows to 8 times. Mixed by opacity alone, melting foam would turn into an even grey film that seems to sink into the water. The whiteness is that of the pattern, without
the light. The choice fades where the fibres are finer than the pixel (0.4–1 m) and as the "Foam texture" slider goes from 0.6 to 0; there the opacity alone decides.

The texture pattern is static relative to the water: its coordinates travel with the same current as the foam
(`pT = rest − D`, where `rest` is the pixel's rest point, section 1.5, and `D = ∫ u dt` is
the accumulated drift of the current; the same `D` carries the ripples, §1.6; the ripples also rock the pattern, see there), and the pattern itself does not change. Streaks and clumps go through one
coordinate warp (`foamWarp`), stretched along the wind by a factor of 1.15: at 1.5 the decaying patches
tore into parallel teeth.

The waves stretch the surface against the rest coordinates (a back slope or a trough up to 1.5–3 times along the wave), compress
it on a crest, and a steep breaking front adds its height. On a crest the pattern would flatten into streaks. So it is
evaluated in up to four copies (`foamCopies`): a copy is the pattern shrunk 2, 4 or 8 times along one of three fixed axes
(−35°, 0 and +35° from the wind), `q = pT + (2^−L − 1)·e·(e·pT)`, and where the surface is compressed finer detail appears
in the same place. The weights of the copies come from the metric of the drawn surface `G = H'ᵀH' + ∇z∇zᵀ` (`H'` is the
horizontal Jacobian of the waves and the breaking shift, §4.1): the ratio of its stretches sets the level `L`, the direction
of the strongest compression sets the axis. The axes and levels are the same over the whole sea, so the pattern does not
move over the water, one copy only gives way to another. Fibres, clumps, lace, bubbles and the white-water tongues keep
their proportions, but not completely: by a numpy calculation the pattern on the worst 5 % of the foam is drawn out 1.4 times
or more at 20 m/s and 2 times or more at 100 m/s. The coverage (density) stays in rest coordinates: a stretched surface
stretches a foam patch too. On flat water only the pattern itself is drawn.

Sliders:

- "Foam texture" (0–1): the strength of the texture; at zero all the noise texture and the contour warp are
  switched off, the foam is even and matte, as in the far tier (coverage by density from the mip).
- "Foam breakup" (0–1, default 0.5): how fast dense foam turns into shreds: at 0
  there is no breakup, the foam stays solid until it decays; at 1 it tears right behind the crest. The slider
  shifts the "age" of the foam by density, the growth rate of the gaps and the reserve of dense foam (section 2.3).

The noise is gradient noise [8] with an integer hash, each level rotated. It is read from a ready tile together with its
gradient (`scene/noisetile.frag`: 64 × 64 cells, 8 texels per cell, `RGB10_A2` 512² with mip levels, drawn once at load) and not
computed in every pixel; the ripples have tiles of their own (§1.6). Plain lattice noise gives
spots with an even spacing, and Voronoi cell borders give a net.

When magnified, the foam texture is read with bicubic filtering [9], otherwise its texels show through.

## 3. Spray and sea spray haze

Spray is a volumetric fog that the wind tears off the crests. There are no individual particles or droplets: real
storm spray has no separate puffs, the wind tears it off the crest in strands and veils
that spread out and dissolve in flight. The "Spray" slider (0–1) sets the amount; at zero everything
described in sections 3.1–3.3 is switched off, and the plume field is cleared.

### 3.1. The spray field

Where the wind tears off spray is told by the spray field. It is maintained by the same pass as the foam, as a second output:
a 1024×1024 texture, 8 bits (`R8`). Spray is torn off where foam is born: from the same crest
top, by the same threshold and with the same exhaustion (section 2.1). There the field rises to 1, then decays linearly
over 0.4 s (`SPRAY_FADE`). In 8 bits a linear decay reaches exactly zero, an exponential one would get stuck
at small values. The threshold does not depend on the foam slider, so there is spray even at foam 0.

### 3.2. Plumes

The plume field (`simulation/plume.frag`) is two 512×512 textures (`RG16F`, or, if the GPU does not
pass the self-test of this format, `RGBA16F`/`RGBA32F` or an encoded `RGBA8`) per tile of the
long cascade: the density and its mean age. Every frame:

- the plume drifts downwind at 0.95 of the wind speed (a little slower than the wind, but faster than the crest);
- it spreads: the blur radius grows with age, from 0.75 to 3 cells (cell 1.95 m);
- it decays: `exp(−dt / 0.5 s)`;
- it is fed from the spray field, in proportion to the "Spray" slider.

At a wind of 25 m/s the plume at the crest is about 3 m wide, after 7.5 m 6 m, after 15 m 10 m, by 30 m
almost nothing of it is left. This is an estimate from the formulas of the pass, it was not measured on frames. A plume is never
narrower than about 3 m: that is two cells of the field.

### 3.3. Volumetric fog

A separate pass (`scene/sprayfog.frag`) at half resolution marches a ray through the layer above
the water from `−0.6·Hs` to `1.6·Hs + 4 m`, no farther than 130 m, 10 steps with an offset for each pixel and
frame; towards 130 m the density fades smoothly, starting from 80 m. At each step:

- the water height below the point is taken from the displacement textures; a ray that has gone under the water stops;
- density = plume × `exp(−z/H) / (1 + 1.5·a)`, where `z` is the height above the water, `a` is the plume age,
  `H = 0.4 + 1.2·a` m: a fresh tear-off is low and dense, along the way the plume rises and thins;
- the plume is torn into strands by three-dimensional noise drifted by the wind;
- light: forward scattering by Henyey–Greenstein (`g = 0.6`), so the fog glows against the sun; the shadow comes
  from the density over 1.5 m towards the sun; diffuse sky light from above.

The result is stretched over the whole frame (`scene/fogcomp.frag`) and composited over the water and the sky.
Under water the spray fog is not drawn.

### 3.4. Sea spray haze

The "Sea spray haze" slider acts at winds from 12 m/s and reaches full strength at 30 m/s. The haze
consists of two parts:

- a whitish haze above the foam;
- a layer near the surface with density `ρ₀·exp(−y/4 m)`, `ρ₀ = 0.005·slider` per metre (at the default 0.2 a
  visibility of ~4 km, at 1 about 800 m). The height `y` is counted from the water, not from the mean level: along the view
  ray it goes linearly from the camera's height above the water under it (from the probe) to zero at the water point.
  Counted from the mean level, troughs would sit in the densest haze and high crests above it. The integral along the view ray is
  computed exactly, so the haze is denser near the horizon.

## 4. Water, light and life

### 4.1. Water colour

The colour of a water pixel is a mix of the reflection and what is seen in the water body:

```
colour = water_body·(1 − F) + reflection·F,     F = 0.02 + 0.98·(1 − cos θ)^(5·e^(−2.69·σ)) / (1 + 22.7·σ^1.5)
```

`F` is the fraction of reflected light by Fresnel. At σ = 0 this is Schlick's approximation [6]: at normal incidence
water reflects 2 % of the light, near the horizon almost all of it; near the camera the water body is visible, far away the sky.

A procedural sky with clouds is reflected. The sun is not drawn in the mirror reflection: it comes from the glint (below).

**Normal.** The slopes of the FFT waves, of the ripples and of the breaking shift are all known in rest coordinates; they reach
the drawn surface through the horizontal Jacobian `H'` of the map "rest point → drawn point":
`N ∝ (−adj(H')ᵀ·∇z, det H')`, `H' = I − [[a, c], [c, b]] + n·∇λᵀ`, where a, b, c are the Jacobian components of the waves and
`n·∇λᵀ` the breaking shift (section 1.5), and `∇z` includes the drop of the leaning top. `∇λ` is taken from the smooth fields
(the slope of the large wave and `φ'(q)`), so the normal of the leaning front is smooth and does not depend on the mesh.

**Reflection by a rough surface.** Slopes that the pixel does not see as facets (the same
variance as for the glint roughness, below) are also taken into account in the sky reflection following Bruneton, Neyret,
Holzschuch [33]: `F` above is their fit of the mean Fresnel (equation 26), σ is the slope spread towards
the viewer; the sky is the mean over four reflection directions from facets with slopes ±√2·σ (equation 22), read from a
map of the sky without the discs, drawn once per frame (`scene/skymap.frag`, 256², in a window higher than 1620 pixels more);
the water body is taken with the transmittance `1 − F` (equation 28). The fit matches the mean Fresnel over the visible
facets within ~10 %. Where ripples are visible, σ is small; where they fade, their contribution to the mean brightness passes
here without a jump. A ray reflected below the horizon meets the water again: sky by Fresnel, the rest is
the water body; the horizon in its place would give a bright veil.

**Water from measured properties.** The absorption a and the scattering b are taken from the tables of the Jerlov water
types [22] at 600, 550 and 450 nm (channels R, G, B). Type I has almost no particles, its b is the scattering of sea
water itself, b_w; the turbid types have particle scattering b_p on top of it. The backscattering b_b: for water half
of the scattering, for particles 0.0183, the mean cosine of particle scattering 0.924 (after Petzold [23]). In the red 0.09 1/m of absorption is added to the
tables (`RED_MORE`, `common/ocean/seas.js`): the eye sees red by the light of 600–700 nm, and water absorbs the longer waves more than 600 nm. From these
numbers everything else is computed, the same for the view from above, from below and for the floor
(`common/lighting.glsl`):

- attenuation of the image along the path `c = a + b_w + b_p·(1 − 0.924)`: light scattered forward by particles hardly
  leaves the image;
- attenuation of irradiance with depth after Lee et al. [24]:
  `Kd = (1 + 0.005·θ)·a + 4.259·(1 − 0.265·η_w)·(1 − 0.52·e^(−10.8·a))·b_b`, θ is the solar zenith angle,
  η_w is the water share of b_b;
- the subsurface reflectance of the water body `r_rs = 0.089·u + 0.125·u²`, `u = b_b/(a + b_b)` (QAA [24]);
- the radiance of the water body by view direction v at irradiance E (`waterRad`): down `r_rs·E`; toward the horizon it grows,
  1.45 times for water itself and up to 4 times for particles (fitted to a Monte Carlo of the scattering in numpy, within
  ~25 %); above the horizon it rises to `E/π` straight up by `v.y^2.5` (fitted by eye, not measured);
- the irradiance that entered the water: the sun on a horizontal plane (`S.y`), the sky is π · the mean
  radiance of the hemisphere, less the share reflected by foam on the surface (Monahan foam fraction × albedo 0.5).
  Not by the facet slope: the light from the water body is scattered at depths of metres and tens of metres and entered through the whole
  surrounding surface, and `r_rs` is defined against the irradiance of a horizontal plane. The facet sets only the direction of the
  refracted ray and the transmittance `1 − F`; irradiance by `N·S` would shade the water body like a matte object
  (the slope facing the sun brighter), and the water near the camera would look matte.

From above the water body is seen along the refracted ray: its radiance in the water is divided on exit into the air by n² = 1.77
and by `1 − 1.7·r_rs`, the light reflected by the surface back into the water (`R_rs = 0.52·r_rs/(1 − 1.7·r_rs)`,
QAA [24]). Water without a floor is therefore dark: clear ocean water has a water-body reflectance of about 1 %, and its colour is
blue: it absorbs red and green. The amount of particles varies over the sea with a slow "water
mass" noise (patches of ~180, ~48 and ~9 m, by a factor of 1.4–0.6), which travels with the current.

**The sea** is chosen in the list above the wind speed; it sets the water type, the floor type and depth (the floor is switched on by
the "Sea floor" checkbox, §4.2) and the default clarity (`src/scenes/`):

| Sea | Water type | Floor | Based on |
|---|---|---|---|
| Pacific Ocean (open) | I | no floor | the South Pacific Gyre, the clearest natural water [25] |
| Mediterranean Sea | I | sand with algae, 20 m | "very clear" and type 1 in the north-east of the sea [26]; clarity 24 m, the average by satellite [38] |
| Black Sea | III | dark mud, 15 m | type 5 (= III) in the western part, much dissolved organic matter [26]; clarity 16 m, measured in the deep western part in August 2011: 16 ± 2.1 m [60]; 7.4 m in the worst years, 20–22 m the record of 2016 [39] |
| Caribbean Sea | IA | white carbonate sand with rocks and corals, 8 m, on five banks whose edges go down to ~40 m (§4.2) | plankton-poor blue waters, Kd(490) from 0.03 m⁻¹ [27]; clarity 33 m off the Cayman Islands in April, by the chlorophyll [64], [63] |
| Surin (Andaman Sea) | IB | five coral reefs on sand, 10 m, with deep sand between them (§4.8) | one of the clearest weeks at the end of February and the beginning of March: clarity 25 m, the most that the chlorophyll of such a week at Similan allows [64]; measured ~20 m at the Surin and Similan Islands [28], 16–21 m by the light at two depths at Similan [65] |

The scene of a sea also sets a typical summer day, for the Caribbean and Surin a day of the best season, dry, calm and with the clearest water. Wind speed and direction are means of the ERA5 reanalysis for 2020–2024 at one point of
each sea [40]. Clouds are taken lower than there where it counts thin high ones. The period and
direction of the swell are means of a wave model for the same month of 2022–2025 [43], the peak period taken as 1.2 of the mean one; its height is chosen by the mean height of the waves
there, in the Caribbean it is that of the swell itself. Fetch, crests and foam are an estimate:

| Sea | Latitude, month | Wind | Fetch | Swell | Clouds | Floor |
|---|---|---|---|---|---|---|
| Pacific Ocean (open) | 26° S, January | 5.5 m/s, trade from the east | 800 km | 1.9 m, 12 s, from the south-south-west | 0.35 | none |
| Mediterranean Sea | 35° N, July | 4.5 m/s from the north-north-west | 200 km | 0.6 m, 5.8 s, from the north-north-west | 0.03 | off |
| Black Sea | 43.5° N, July | 5.5 m/s from the north | 150 km | 0.2 m, 5 s, from the north-north-west | 0.15 | off |
| Caribbean Sea (Cayman Islands) | 19.5° N, April, the height of the season | 5.5 m/s, trade from the east | 50 km | 0.9 m, 6.8 s, from the east-south-east | 0.2 | on |
| Surin (Andaman Sea) | 9.4° N, 1 March, the height of the season | 4.3 m/s from the north-east | 60 km | 0.4 m, 11.4 s, from the south-west | 0.2 | on |

Crest sharpness, breaking, spray and foam follow the wind; foam of the less salty Black Sea decays faster.
A scene also holds the own current of the sea (section 1.3) and the salinity and the temperature of the water. These two set only its density, for the floating buoy: 18.2 g/kg in the Black Sea [57],
32.7 g/kg in the Andaman Sea [58]; the other salinities and all the temperatures but those of Surin and the Caribbean are an estimate.

**"Clarity"** is the slider of the Secchi disk visibility depth, m. The default comes from the measurements in
the table, and for the Pacific Ocean it is the value computed for the water type after Lee et al. [24]: `ln(|0.14 − R_rs|/0.013) / (2.5·min Kd)` (I: 39 m, IA: 32, II: 16,
III: 7). Pure water does not change: its absorption follows Pope and Fry [34] (0.2224 / 0.0565 / 0.0092 1/m),
its scattering is b_w. The slider scales the impurities of the type, particles and dissolved organic matter:
`a = a_w + k·(a − a_w)`, `b_p = k·b_p`, k is found by bisection so that the disk visibility
equals the slider. The usual plankton of the sea (§4.5) is in the water while the disk is measured, so the impurities are only what is left. The colour changes with the composition of the impurities: for types II–III these are scattering particles,
so more turbid means brighter and greener; for I–IA it is mainly absorbing organic matter, so more turbid means darker.
Water is never clearer than pure sea water (~67 m).

**"Silt from waves"** (0–3, default 1, works only with the floor on). Waves move the water at the floor at the speed
`u = Hs·ω/(2√2·sinh(k·h))` (linear waves, h is the depth of the ground at the place). Above the threshold, 0.25 m/s for sand and 0.12 m/s for mud (`silt` in the file of the floor, §4.2),
particles rise and add scattering `(u/u_t)² − 1` with a limit (`siltAt`, `common/ocean/seas.js`): the water becomes turbid and lighter. At a fetch
of 100 km the Secchi depth over the bank of the Caribbean Sea falls from 33 m in light wind to 19 m at 10 m/s, 9 m at 20 and 6 m at 40; over the deep floor beside it, ~40 m, no silt rises. The clarity slider
stays the clarity of calm water. The swell adds its own motion at the floor. The thresholds and the amount of silt are chosen by eye, not measured; at 0 there is no silt.

**"Light in water"** (0–4, default 1) multiplies the sunlight that entered the water; 0 removes it.

**The sun glint** is a lobe of facets with a Gaussian distribution of slopes, as measured at sea [32], with Smith visibility and Schlick Fresnel; the glint of a lamp has a GGX lobe. The irradiance is the direct beam of
the sun, or the moon at night (`uSunB`): clouds dim it the same way as the sun disc in the sky (under full cloud cover
down to zero). The water body, foam and floor are lit by `uSunE`, the whole irradiance from the sun or the moon, including the part scattered by clouds.
The roughness α² is the slope variance of the waves that the pixel does not see as facets:

- FFT waves shorter than a pixel (from the spectrum, a table by pixel size in `spectrum.js`);
- ripples too fine for the pixel (§1.6);
- the normal spread within the pixel `(|∂N/∂x|² + |∂N/∂y|²)/12` and a small floor value.

Near the camera the pixel sees the facets of almost all waves: the lobe is narrow, the glint sparkles on the facets of waves and ripples. Far away
the slopes go into the roughness: the sun path is wide.

**Glitter.** The sun path is made of glinting points, not of an even lobe: a smooth lobe
assumes there are infinitely many facets in a pixel. The scheme is Deliot, Belcour [35] (after Zirr, Kaplanyan):
the radiance of the lobe is multiplied by `1 − s + s·count/λ`, the count is Poisson with mean λ, so
the mean brightness at each point of the lobe is the same as for the smooth glint. λ is the density of glinting points by
the Kac–Rice formula: on an area A there are `A·p(ζ)·E|det H|` of them (H is the second derivatives of the height), for a narrow
band of waves `E|det H| = 0.29·k²·σ²`. The brightness of a point is inversely proportional to `|det H|`, so the visible sparkles come from waves
slightly smaller than a pixel: `λ = 2.4·p(ζ)·σ²` per pixel, p(ζ) is the Gaussian slope density. The share s is `1.8 / log2(2.2·pixel/1.7 cm)`, not above 1:
the octaves of the spectrum that give sparkles out of all the unseen ones (1.8 is chosen by eye). It is multiplied by the "Sun glitter" slider (0 means no sparkles,
a smooth lobe; default 1); clouds suppress the sparkles. The count runs only for λ from 10⁻³ to 50:
below that a pixel almost never has a sparkle, and the smooth lobe with the same mean is drawn instead of scattered single
sparkles far from the sun path. The count is computed on cells about
a pixel wide in water coordinates with smooth interpolation between cells and a smooth change ~6 times per
second: a sparkle is a soft spot of 1–2 pixels. The cell indices and the time step are integers
computed in JavaScript from the accumulated drift, so the pattern does not lose precision over a long session.

**Light from the water body at the crest.** The floor and the water body are mixed along the path to the floor as
`floor·exp(−c·path) + water_body·(1 − exp(−(c + Kd·cos θ)·path))`, θ is the angle of the ray to the vertical (the light itself fades with depth), so the opacity grows gradually with the path. The view ray is not traced
through the crest to the sky behind it: that search does not change the picture and costs about 5 ms per
frame. On top of the water body comes
the glow of the crests against the sun, after the scheme of "Atlas" [30]. It is stronger:

- the higher the point is on the wave;
- the closer the view is to the direction toward the sun (`(−V·S)³`): with the sun behind the camera there is no glow;
- the more the slope is turned away from the sun;
- at a thin edge of the crest ("thickness" is the height minus the height averaged over 5 m; a leaning front is the thinnest water).

The colour is `exp(−μ·path)` with diffuse attenuation `μ = √(3a(a + b′))` and a path from 1.5 m at a thin edge to 6 m in the body of the
wave. This part is a heuristic with fitted gains, not a scattering computation. The "Crest glow" slider (0–4, default 1) sets its
strength, 0 switches it off. "Glow height" (0 to 1, default 0.7) sets how far down the wave it goes: 0 is off, about 0.4 the mean level, 1 the whole wave with its troughs
(it starts at −4 halves of Hs; at the default at −1.3).

**Bubbles under the foam.** A breaking crest drives bubbles into the water. They are born together with the foam and are carried
by the same current, but live 1.5–4 times longer, the longer the higher the waves (channel G of the foam texture, §2.1). They are
not drawn on the surface: the water scatters more light where they are (`waterBubbles`, fitted to the same Monte Carlo), so a turquoise trail
stays behind the crest. There are two layers, 0.5 m deep (the fresh cloud) and 1.2–3 m deep (the old trail, softer), each found along the
refracted view ray, and the light weakens on the way down and back. The amount grows with the wave height and the "Foam amount" slider; at 0
there are no bubbles.

### 4.2. The floor and the light on it

The "Sea floor" checkbox switches on the floor at the depth of the chosen sea (§4.1). The view ray is refracted at the surface
(index 1.33) and goes down to the floor. The floor depth also sets the wave dispersion (shallow water). The floor is procedural:
ridges, grain, and for sand with algae, soft meadows. The ridges run in one mean direction and bend
by a smooth coordinate warp: their length (0.6–1.5 of the mean) and direction (±30°) are the same at any
distance.

The relief and the albedo fields are one periodic tile of 512² cells with a period of 128 m (cell 25 cm, `scene/floortex.frag`,
`FT_N` and `FT_T` in `common/config.js`), drawn once when the floor is switched on or becomes another one, with mip levels; with the
floor off the tile is freed. A camera move costs the floor nothing. All noise lattices close over the period, and the wave
vectors of the ridges lie on the lattice of the period: the steps (8, 4) and (−10, 20) give lengths of 14.3 and 5.7 m and a
direction of 26.6°. The tile is read at three scales, rotated against each other (`floorRelief`, `common/scene.glsl`): ×1 the
ridges and patches, ×8 (period 1 km) the large basins, ×1/8 (period 16 m) the fine bumps near the camera, which fade by pixel
size. The other scales and the rotation hide the repeat. With high waves the floor is lowered to
`1.3·Hs + 9` m (`floorDepthAt`, `common/ocean/spectrum.js`) so that the troughs do not reach it. The waves are computed for the same depth:
for the 8 m of the Caribbean and Hs 16 m they would be too short and steep, and the surface would fold.

The mesh of the floor is made by the shape of the ground, by the same rule on all the pages: triangles are halved where the ground bends, so they are dense on slopes, edges and ridges and sparse on even sand. Their corners stand still in the world. A mesh that slides with the camera would meet the top of a ridge now with a vertex, now between two, and far
ridges would jump up and down. A new corner grows out of the middle of its side, so nothing jumps when the camera comes nearer. Only what is in the frame and is noticed there is divided. On WebGPU the graphics card divides (`scene/floorsplit.wgsl`, [rendering.md](rendering.md) §7), on WebGL the processor (`webgl/scene/floormesh.js`, [rendering.md](rendering.md) §1).

**Seen from above.** For an eye in the air the floor and the objects are drawn first into one picture with one depth (`webgl/scene/ground.js`): by a camera with a wider view, each point where flat water would show it (`oceanBend`, `common/bend.glsl`).
In the picture is only the thing itself, lit as in the air, with the distance to it. The water shader then follows the refracted ray of each pixel, turned by the waves and the ripples, to the point that it meets there (`objMeet`, `scene/watersurface.glsl`), and adds what the
water does, by one law for sand and rock: the light that is left at that depth, the veins of light, the loss and the haze on the way back. So the waves tear and shift the image, and a rock hides the floor behind it. The picture is
0.3 of the frame high and wide in a window of 1620 pixels and more, 0.5 at 800 and less: the waves tear the image more finely than a finer picture would show. The floor stands in it as far as anything of it may be noticed, 400 m at most;
from 150 m on it passes into its mean colour, which goes on beyond.

**A map of heights.** A floor may have banks, slopes and channels, all of them under water: a map laid once in the world, on which the tile lies, so heights and slopes of both add up (`floorGround`, `common/scene.glsl`).
It is a grey PNG of 16 bits a point (8 are allowed, but 256 steps show as terraces), at most 1024 points a side, with the north at the top, or a shader for a place that is made up. It is written once into 512² cells, one more
layer in the texture of the tile (`scene/floormap.frag`), with slopes up to 45°; the points of a picture are joined by a cubic B-spline (`common/mappoints.glsl`), so that neither they nor their steps show. Beyond the edge of the
map the heights of its border go on. The waves do not know the map and are computed for the depth of the sea; so that their troughs do not lay a bank bare, its ground bends smoothly, over 2 m, to a limit of
`−(1.3·Hs + 2)` m. The Caribbean has such a floor (`src/floors/bank`): a bank of sand ~1.4 km across with a few shoals and channels. Its western edge is ~130 m from the start of the camera, in its first view, and goes down
to ~40 m; within 60 m of the start, where the buoys stand, the map is level. A map from a shader may show several places, each with a form of its own: there are four more banks, 4.3 to 5.8 km of deep water apart, and at Surin (`src/floors/reef`) five reefs with 0.9 to 1.2 km of
deep sand between them. The shapes are made up, not surveyed.

A kind of the floor is a folder of its own in `src/floors/`, and a scene names it in `floor.kind`. Its file `floor.json` says what lies there: the albedo of the ground, the strength of the ridges and of the fine
ripple marks, the meadows, the silt, and where the numbers come from; the mean colour of the floor is computed from them (`floorMean`, `common/scene/env.js`). A floor may also bring a shader of its own that
draws the tile in place of the common one, and a map of heights. The build checks the files against `src/floors/floor.schema.json`. The kinds are: sand with algae meadows, white carbonate sand, the same sand on banks and on reefs, there a little lighter and with pieces of dead coral that are seen from near by under water (`common/sand.glsl`), and dark mud, with a smoothed relief. The albedos are the measured spectra of Maritorena, Morel,
Gentili [31]: coral sand `(0.518, 0.456, 0.339)`, green algae `(0.215, 0.269, 0.055)` at 600/550/450 nm. For mud
no measurements were found: it is a dark estimate.

Floor irradiance: the sun along the refracted ray (on a horizontal plane `E·sin(elevation)·0.97`, on a tilted
patch by the angle to the ray, with caustics) and the sky, attenuated by Kd (the sun angle is already included in Kd after Lee).
The floor radiance is `albedo·E/π`, in the same units as the radiance of the water body; seen from above, it is divided by
n² = 1.77 on exit into the air, like the water body (§4.1).

The water body blurs the floor: for a camera under water the pixel footprint on the floor grows by at least `0.008 · path` metres
(over a path of 35 m, about 0.28 m), so sand grain and fine ripple marks fade, the sand ridges remain, and
the slope averaging in the caustics uses the same added step (`FLOOR_BLUR_K` in
`common/lighting.glsl`). For the view from above the picture is read from its coarser levels, by what the ripples and the scattering spread on the way (`softOf`, `scene/watersurface.glsl`).

Scattering also weakens the image of the floor itself: along the path it is attenuated by `c` (§4.1), while the scattered light of the water body
grows, so the floor fades into the water body and does not stretch to the horizon.

Where details are not visible, they are not computed. In the view from above `floorColor` gets `lite`: without
fine ripple marks, grain and leaf stripes. Under water the same light computation runs from 90 m and where the water has left 5 % of the image; from 3 to 1 % of it, and from 130 to 160 m, the pattern gives way
little by little to the mean floor colour (`floorColorFar`). The relief slope is stored in the tile (a central difference over half
a cell: averaged over the cell, the mip levels do not flicker) and summed over the three scales. The nodes of the mesh
(`scene/nodes.frag`) hold the height of the floor below them and tell whether it is seen there at all (§4.7). Where it is not, the water looks for no floor.

The light pattern on the floor is computed from the real waves (`waveCaustic`). A wave acts as a lens: the slope of
the surface deflects the sun ray. The brightness on the floor equals `1/|det|`, where `det` is the determinant of
the mapping "surface point → floor point". Under a crest the rays converge into a bright vein, under
a trough they diverge into shadow. The slopes are taken smoothed to 5 % of the depth; the value
is fitted. Seen from the air, on the sand and on the rocks alike, the veins lose contrast with the way in the water, as a pattern of one metre does (`imageKeep`, §4.4).

### 4.3. Sky, haze, colour on screen

- The sun, the moon and the stars move by the local solar time, the latitude of the sea and the day of its summer (`common/scene/celestial.js`). The
  moon goes along the ecliptic, its phase changes with the days; at the start it is three quarters lit and sets about 2 at night. The "Moon" group can hide it or set
  its height and phase by hand, by day and by night (`placeMoon`); its direction stays that of the calendar, its lit side looks to the sun.
- One light source works at a time: the sun down to −5° of elevation, then the moon. At the change the direct light of both is zero, so there
  is no jump. Twilight lasts to −18°, with a glow at the horizon over the sun. The night is brighter than in nature: the light falls about
  60 times and not 10⁵–10⁶, as for a camera that adapts.
- A scene sets the colours of the clear sky by day: overhead (`sky.zenith`), at the horizon (`sky.horizon`) and at the horizon with a low sun (`sky.sunset`); those of the
  twilight and the night are the same for all scenes. It also sets how bright the night is (`sky.night`, 1 in the seas here): a factor for the sky, the clouds, the spray haze and the light
  of the moon, in full with the sun at −12° and lower. The stars, the disc of the moon and the glow of the plankton keep their brightness.
- The discs of the sun and the moon are drawn as the eye sees them: 1.7 times the real 0.53° high in the sky and 1.5 times more at the horizon,
  where the eye takes them for larger ones. Refraction flattens a low disc by up to 1/7 [41]. The light reddens with the air mass [42]: the disc is white by
  day, yellow at 3° and orange at the water. Around it are a glare and, at sunset, a golden sky.
- Droplets scatter all colours alike, so clouds and haze take the colour of the low sun. Clouds hide the disc and leave a bright patch in its
  place; under overcast there is none. The moon has a glow, and a corona in thin clouds.
- The horizon is soft: in the last degree the water passes into the colour of the sky at the horizon; in a storm the strip is four times narrower, or it would hide the crests that stand on the horizon.
- The stars are generated (`scene/sky.frag`): about 7 thousand bright ones by the counts of real stars, faint ones, and the Milky Way with dark dust along
  the galactic equator. They turn around the celestial pole, dim in moonlight and at the horizon, and hide behind clouds. The
  constellations are not real, the position of the Milky Way is.
- "Cloud cover" overcasts the sky and dims the sun; the direct beam (disc and glint) down to zero. The cloud field is a
  8-bit texture (`scene/clouds.frag`), 256² or, in a window higher than 1620 pixels, more, computed once per frame around the wind shift; the sky and the reflection read it
  instead of computing the noise in every pixel.
- The haze colour is taken as the sky colour at the horizon at the view azimuth. When looking straight down the azimuth
  is undefined, so near the point below the camera the colour smoothly turns into the horizon colour without the sun:
  otherwise the sun disc would be mixed into the haze and a white wedge would appear below the camera.
- A slider at zero switches its effect off completely. The aerial haze has no slider and is always there; it is that of clear sea
  air. A scene sets its visibility (`air.visibility`), in the seas here 23 km (the MODTRAN Rural-VIS-23km model [36]); attenuation by Koschmieder
  3.91 / 23 km = 1.7·10⁻⁴ per metre (3.91 ≈ ln 50, contrast threshold 2 %).
- Radiances are computed in linear light, without an upper bound. Before output they are compressed by the ACES curve in
  Narkowicz's approximation [7], then gamma 2.2 is applied.

### 4.4. Camera under water

If the camera is below the water height above it (the third pixel of the probe: the height of the drawn water, with
the breaking shift), the underwater view is switched on:

- The light of the water along the ray (`underIn`, `common/underwater.glsl`): each metre adds `r_rs·(c + Kd)·E(z)`, and the irradiance
  `E(z) = E(0)·exp(−Kd·z)` itself changes along the ray, so the sum is `(1 − exp(−k·path))/k`, `k = c − Kd·d_y`, `d_y` is the vertical part of the ray. In clear water the
  horizon is up to twice as bright as the view down, which agrees with a Monte Carlo of the scattering (type I) within 5–23 % up to 40° above the horizon. The image is attenuated by `exp(−c·path)`, as from above.
- The glow around the sun (`sunIn`): particles scatter the direct beam forward (Henyey–Greenstein with their mean cosine; it widens with the
  path). In the clearest waters the scattering of particles is taken not below 0.02 1/m, chlorophyll of ~0.02 mg/m³: type I of the tables has none.
- Shafts of light are one mechanism for the sun, the moon and a lamp over the water (§4.6). A window of 80 m around the camera (256²) holds how the waves focus the beams at four depths, 1.5 to 40 m, by the same
  formula as the light on the floor (§4.2), with shade under foam. Each ray sums it over 16 steps up to 45 m at a third of the width and height. A ray crosses many
  shafts, and the sum differs from the mean by only ~5 %, so the difference is amplified 4 times, by eye.
  The "Shafts of light" slider (−1 to 1, default 0) only weakens them, to none at −1, or makes them up to 3 times stronger.
  - The sun and the moon: the strength follows the direct beam, that is, the height (reflection at the surface, share of the sky light) and clouds.
  - A lamp has a map of its own, in a window around the camera that reaches no farther than the range of sight. The map is made for parallel light from above. The beam of a lamp is broken at flat water, and its bundle spreads:
    from the surface to the depth `D` it grows `J` times, the mean of its two directions; so the map is read where the beam enters the water, for a smaller depth `D_map`:

    ```
    D_map = D/J · (1 − 0.75·ci/ct) / (0.25·ct),     J = √( (1 + 0.75·(D/A)·(ci/ct)³) · L/x )
    ```

    `ci` and `ct` are the cosines of the beam in the air and in the water, `A` is the height of the lamp over the water, `L` the horizontal distance from the lamp to the point, `x` the part of it in the air.
    The pattern grows `J` times too: a low lamp gives a fan of broad shafts, a high one narrower ones. They only shift the light of the glow (below); over a flat sea there are none, and a lamp in the water has none.
- Water glows in the light of a lamp (`lampGlow`, `scene/undershaft.frag`): the particles scatter a part of that light to the eye. Along each ray it is summed over 12 steps, closer together where the ray passes nearest to the lamp,
  with the same scattering of the particles as in the glow around the sun. Light that was scattered once is scattered again, so the sum is divided by `1 + 0.4·b·path`; the factor is fitted to a Monte Carlo of a lamp in even water,
  and at 5 and 15 m green and blue agree with it within a factor of 1.4. The glow is added to the frame. Before an object that hides the lamp the water stays dark. A lamp gets no glow where even its brightest ray would
  not be noticed by the rule of §4.7 (`raysOf`, `common/scene/lamps.js`); a strong one at night is seen from afar.
- The surface from below. In a cone of about 97° overhead (Snell's window) the sky is seen through refraction, its radiance n² = 1.77 times
  higher; the sun is refracted by the rough surface (Walter et al. [44]). Of the facets that a pixel does not show some let the sky through, others mirror the water. The share `s` of the light that comes through them all is a formula fitted to the integral over a normal
  distribution of the slopes, within 0.006 on the mean (`skyThrough`, `scene/waterbelow.frag`):

  ```
  s = 0.98·(1 − (1 − √(1 − 1.7689·(1 − c₁²)))⁵) / (1 + e^(−1.377·u)),     u = (c − 0.6593)/w,     w = σ·√(1 − c²) + 0.0114,     c₁ = 0.6593 + 0.536·w·ln(1 + e^(2.77·u))
  ```

  where `c` is the cosine between the ray and the normal, 0.6593 that of the critical angle and `σ` the spread of the slopes on an axis. The sky itself is read once, by the ray of the mean facet of those that let it through. Outside the cone, total internal reflection shows the water body and
  the floor. Crests glow against the sun, foam and bubbles let diffuse light through.
  The picture of the waves blurs with distance by the turbidity. Sharp stays the light that is not scattered or turns by less than half the angle of a detail 1 m large (`imageKeep`, `common/lighting.glsl`, by the
  function of Fournier and Forand for the particles of Petzold [72]), times `exp(−(path/25 m)²)`: this factor is beyond nature, by eye, for a soft
  distance in the clear seas. The rest, turned by particles, shows only waves longer than a spot of
  0.07 rad and more, with the slopes of the shorter ones as roughness. At 10 m that is ~20 % in the Pacific Ocean, ~35 % in the Mediterranean Sea, ~30 % in the Caribbean, ~35 % at Surin and ~55 % in the Black Sea.
- The outlines of what is far (`webgl/scene/soften.js`). The light that the particles scatter forward is not lost, it reaches the eye a little from aside. After the solid things four passes find for each pixel how much of its light was scattered on the way behind it, take that share
  out and spread it around, so that a pattern keeps the contrast that sea water leaves of it: `exp(−τ·(1 − P(ψ)))` after `τ` scatterings for `ψ` periods in a radian [73], within 0.017 on the mean. Only what differs from the light of the water itself is spread, so a far rock gets soft
  edges and stays solid. What the water blurs is drawn with fewer triangles and coarser textures.
- The eye gets used to the water by day (`common/scene/env.js`): it sees up to 2.5 times brighter there, by eye after photographs, and near things look less blue than to a camera. How far the eye adapts to the colour is that of the model of Ma et al. [74], how fast that of
  Rinner and Gegenfurtner [75]: most of it at once, the rest with a half-life of 20 s. Far things stay blue. On the way up it is gone in about a second.
- The clouds of plankton (§4.5). For every ray their mean density is kept up to three distances, 6, 18 and 45 m, and what is seen takes the one up to its own distance: a cloud behind a rock does not colour the rock (`murkTo`, `common/underwater.glsl`).
  The outlines blur by the density along the whole ray.
- Particles: a cube of 6 m around the camera with fixed places in the water, 0.4–2.2 mm in radius. Their number (60,000 at the slider's default and maximum 1, ~280 per m³) is chosen by eye.
  The slider also scales the scattering of the impurities of the water: at 0 only the water itself, the plankton and the silt are left.
- Range of sight: farther than `6.9/c` in the clearest channel a thousandth of the light is left. The water and the floor beyond it are not drawn.
  The floor is drawn as far as anything of it is noticed (§4.7), from above and from the water; from the water, while a lamp shines near by, to the end of the range of sight.
- The way down: E or Page Down lowers the camera, to 10 m, and so does moving forward with the gaze down; Q or Page Up brings it back. It looks up and down alike in the air and in the water. The depth is
  counted from the water; the waves carry the camera, less with depth. No camera comes nearer to the floor than 1 m: its height with its
  ridges under the camera and 0.9 m around is read back from the GPU (`scene/floorprobe.frag`).
- The mesh is built for the camera mirrored in the water plane: it covers the same area. The spray
  fog is not drawn under water.

When a wave cuts through the lens, part of the frame sees the water from above, part from below. The side is decided by the medium
in which the view ray starts: it starts on the near plane of the lens (0.1 m from the eye).
Once per frame a separate pass computes the height of the near-plane points above the drawn water on a
grid (`scene/waterline.frag`; 64×64 at 2880×1620, it follows the window and has at least 48 cells a side; the water height uses the same formula as the vertices, with the breaking shift,
`common/waterheight.glsl`). The water, sky, floor and spray fog take one value per pixel from it
(`rayStartsUnder`, `common/waterline.glsl`), so the frame is split along one waterline in all
passes. The bilinear sampling weights are computed in float: the hardware filter has a step of about 1/256 of a texel,
and the line would go in steps. A wave fold or the underside of a leaning front seen by the camera from the air is also seen from the air.

The per-pixel mode is switched on when the near plane can touch the water: the camera is closer to the water height
above it (probe) than the size of the near plane plus a margin of `0.3 + 0.25·Hs` m. The margin covers
the probe lag: the height above the camera changes over 3 frames by no more than 0.07·Hs, on a breaking
crest at 100 m/s it jumps by up to 0.14·Hs. Farther from the water the side is decided by the "camera under water" flag
from the probe. The sky below the horizon smoothly turns into the colour of the water body.

### 4.5. Plankton

The amount and the glow at night belong to the sea, the bloom is 0 by default. The usual chlorophyll of the season, mg/m³: 0.02 in the Pacific Ocean [25], 0.11 in the Mediterranean Sea [61], 0.07 in the Caribbean off the Cayman Islands [64] (0.11 in its open part in July [62]), 0.22 in the
Black Sea [60], 0.15 at Surin, as in the clearest weeks [64]. The clarity of a sea is measured with this plankton in it (§4.1); more of it makes the water murkier than that.

- "Chlorophyll" is the amount of plankton, up to 10 mg/m³ by the cube of the slider position: the colour changes most at the lowest values. Absorption `A·chl^E` (Bricaud et al. [45]) with 20 % of dissolved matter, scattering `0.416·chl^0.766` and its backward
  share after Morel et al. [46] (`planktonIOP`, `common/ocean/seas.js`). It adds to the properties of the sea, so the water turns green and murky from above, from
  below and over the floor alike.
- "Patches" (0 — even, default and maximum 1): the density is log-normal with the mean kept (`plkField`, `common/plankton.glsl`): clouds and filaments of 8–300 m that
  travel with the current, and rows along the wind from 3–8 m/s (Langmuir circulation); under water also thin layers. The shape is an estimate.
- "Turquoise bloom": coccolithophores, million cells per litre; in the Black Sea up to 9–20 [47]. Their chalk plates scatter light and hardly absorb it. The
  backscattering of 0.0017 1/m per million cells is fitted to the brightness of a bloom in the Black Sea [59].
- "Glow at night": flashes of ~475 nm where the shear of the water is above the threshold of the cells, 0.02–0.3 Pa by species [49]. In the open water the shear is at most ~0.003 Pa (estimate), in a breaker, at ~0.8 W/kg
  [53], ~0.9 Pa. So it is the shaken water that glows and not the foam: all the cells of the breaker flash at once and spend their light. It is brightest at the moment of the collapse, fades in ~0.5 s, faster than
  the foam, and leaves a dim trail of ~1.5 s that falls apart into sparks (both times by eye); the cloud under and around the breaker down to 1.2–3 m gives a soft halo. The wind drags the skin of the water at ~0.1 Pa, about the
  threshold: in fresh wind single sparks flash all over the sea, calm water is dark. The rarer sparks are brighter and seen farther, beyond them a faint shimmer is left. The brightness follows the density of the plankton: its clouds glow, between them it is almost dark.
  - Under water single large organisms are seen, to 8–12 m. Their light falls with the square of the distance, compressed as the night of the page (below); a flash lasts 0.1–0.6 s [48], [52]; how often they flash follows the wind (by eye), with depth they thin out.
  - The slider is in cells per ml of 6·10⁸ photons each [52], 0 — off, then 0.01 to 300 by equal ratios. 100 cells/ml are about as bright as foam under the full moon (estimate, [50]); the brightness goes with the power 0.45 of
    the number, as the night of the page is compressed.
  - Choosing a sea sets its value and the share of the light in large sparks (`life.glow` and `life.sparks` of its scene, `src/scenes/`). They are right by the order of magnitude only [54]:

    | Sea | Cells/ml | In large sparks | Basis |
    |---|---|---|---|
    | Pacific Ocean | 0.05 | 80 % | no measurements found, an estimate |
    | Mediterranean Sea | 0.1 | 60 % | a tenth of the Black Sea |
    | Black Sea | 1 | 40 % | bright, many Noctiluca |
    | Caribbean Sea | 0.2 | 80 % | as the open Sargasso Sea |
    | Surin | 1 | 60 % | no measurements found, an estimate |

    A glowing bay of Puerto Rico is the Caribbean with the slider at about 160.
  - The light goes through the water of the sea: it stays blue in clear water and turns greener in the Black Sea.
  - Only at night: it starts with the sun at −6° and is full at −12°.

### 4.6. Lamps

A lamp is a point that shines alike to all sides (`common/scene/lamps.js`). The lamps of the pages are the lanterns of the buoys in the Caribbean: on the home bank one on an anchor with a red lantern and a sunken one with a green lantern, on the sand ~10 m from the anchor, and two on each of the other banks. By default they flash, by day and by night, for 1 s every 3.5 to 5.5 s,
each buoy in a rhythm of its own; the rhythm and the power are chosen by eye. In every frame the lamps
whose light cannot come into the picture are left out first: those farther from all that the camera sees than their range, behind the horizon or behind the camera. If more than 8 are left, the 8 brightest where the camera
is count, by a rough estimate: the power over the square of the distance, less what the water takes on its part of the way.

The power `P` of a lamp is the irradiance it gives at 1 m to a surface facing it, in the units of the light of the sun. At the distance `d` it is

```
E = P/d² · (1 − (d/R)⁴)² · exp(−Kd·w)
```

where `w` is the part of the way that goes through the water and `R` the range. The range is the distance at which the lamp adds 2/255 to the colour on the screen of a white matte surface (albedo 0.92), on top of
the light of the frame: farther away nobody sees its light. So a lamp reaches farther at night than by day and less far in the water; the bracket brings the light to zero at the range without an edge.
The slider "Lantern light" is the share of this range; at 0 the lamp lights nothing around it. The glint of a lamp on the sea can be far brighter than that surface, up to 15 times in a wind from 14 m/s
and up to 100 times at 3 m/s, so it has a longer range of its own by the same rule.

The lamp and the place it lights may each be in the air or in the water (`lampRay`, `common/lamps.glsl`). On one side of the surface the light goes straight. To the other side it goes through flat water and
is broken at it: a part is mirrored by the exact Fresnel formulas, and the spreading of the broken bundle stands in place of `1/d²`. The eye may be on either side too. A lamp on its side is mirrored in the waves
and ripples by a GGX lobe, from above with the glitter of the sun path (§4.1); a lamp on the other side shines through the rough surface, as the sun does for a camera under water [44].

The light of a lamp falls on all that is there: the water with its glint, foam and body, the floor, the particles, the objects. An object that an engine draws with materials of its own is lit by the engine, which counts a straight way and no water, so the colour of
such objects in the water is corrected by the true light (`lampsReal`). For a camera under water the water itself glows in it (§4.4).

Where on the sea its light is seen from above is found at the nodes of the water mesh, as the objects are ([rendering.md](rendering.md) §2): at every node an estimate from above tells whether the lamps change the colour on the screen there by
2/255 or more, on the water itself or on what is seen through it (`scene/lampmark.frag`, [rendering.md](rendering.md) §1). Whether the floor and the objects are seen at all is asked with every lamp at its full brightness, or they would go
out between the flashes.

### 4.7. What is seen in the water

One rule holds for all the seas, for the floor and for the objects (its numbers are in `common/noticed.js`). The eye notices

- a difference of luminance of at least 1 % of all the light of the place, if it changes the screen by 2/255 or more;
- another tint: a difference of at least 8 % of one of the three colours, and of 2/255 on the screen.

The first number is the least contrast that the eye sees; the second one is chosen by eye on frames of the day and of the night. All the light of the place is the reflected sky, the water and the haze; the reflection, the haze and the flying
spray (section 3.2) also take from what comes from under the water. The path of the sun or the moon hides what is under it only where a pixel covers more than 5–40 cm of water: nearer one sees between the sparkles.

**The floor.** How far its pattern and its even tone are seen in the mean water is counted on the processor (`common/scene/sight.js`), from the light that entered the water, its loss on the way down and that of the image on the way back.
Along a slanted ray the floor is seen until

```
s = B / (c + K·|y|)
```

metres in the water, where `y` is the vertical part of the ray, `c` and `K` are the losses of the image and of the light per metre, and `B` is found once for the ray straight down. The nodes of the mesh carry this to their place: to the water,
the reflection and the lamps there. Where neither the pattern nor the tone is noticed, the floor fades out.

**The objects.** Each has the mean colours of its six sides and the share of its box that is filled there, by what is seen of its form from each side (`thingSides`, `common/objects/solidset.js`). Once per frame a pass with a pixel per object (`scene/objsee.frag`) compares the sides that the eye
sees with what is behind them. A small object has to differ more, for the ripples blur it, and one smaller than a pixel is not drawn. On the pages on WebGL what nobody could notice is dropped on the processor before
that pass (`objectNear`, `webgl/scene/objects.js`): by the end of the picture, by the frame, by the size on the screen and by the depth, whole groups of rocks at once. The wireframe shows the same objects as the usual picture.
A rock near the threshold is drawn smaller until it vanishes.

An object also has to differ from the water by more than the water differs from place to place by itself, or it is lost among the ripples. This contrast `V` of the water is counted by one formula for any waves (`motley`, `common/spots.glsl`, on WebGPU `common/noticed.wgsl`):

```
V² = (0.075²·R + 0.33²·G²) / √D + 0.38²·h·(1 − h)
```

where `R` is the share of the reflection in the brightness of the place, `G` the share of the glints of the sun or the moon, `D` the size of the object on the water in metres and `h` the share of the foam. Shining water is motley, water that one looks into is even. The numbers are fitted to frames of the page on WebGPU, at winds of
3–100 m/s, by day and at night, over deep water and over light sand; the spread around them is 1.6 times. At a low angle the contrast of the objects themselves is still taken 2–3 times too high, so some rocks are drawn that are not seen.

The same pass finds the smallest detail of the object that is noticed there, and by it a rock gets its level of detail. For an eye in the air everything counts that takes detail away: the angle at which the ray meets the water, which squeezes the image; the waves shorter than the detail,
which tear it; the ripples, the turbidity, the haze and the spray. Straight down through clear water a rock is drawn with more triangles, at a low angle or in green water with few. The finest detail noticed on any object also sets how coarse the textures of the floor and of the
rocks are read.

Where in the waves an object is looked for goes by the same pass. Each one that is noticed is laid as a rectangle into a small picture of the directions of view (`scene/objmarks.vert`), as much wider than the object as the slopes of the waves throw the rays aside, and wider still for a bright object, for
which fewer rays are enough. The water looks for objects only where such a mark lies.

What is seen is drawn as it is: the water before a solid object hazes it as it hazes all around it, and nothing behind the object shows through.

### 4.8. Coral reefs

All the pages have reefs at Surin and on the banks of the Caribbean (`src/objects/corals`). They are generated when the sea is chosen, nothing of them is stored in the page.

- **A rock** is old coral grown into one mass, 1 to 5 m high, with lumps, ledges, crevices and passages: a function of space, below zero inside, whose zero is laid out as a mesh by surface nets [76]. It goes on 2 m into the sand, so on a slope it does not hang in the air. There are nine of them in a sea, three sizes of three stands.
- **What grows on it**: 39 kinds of corals, sponges, anemones, feather stars and clams, large colonies first, each where a ray from above or from the side meets the rock and finds room. Each kind is a shape with chance in it: a branching coral is a fractal of three generations, a massive one a dome of lobes on lobes. The tints are taken from
  photographs of living colonies in the two seas, how often a colour comes is by eye; a blue mode of Acropora is after [77].
- **The skin** is one texture of 512² with patterns for ridges, cups, pores and rock, and with their slopes. The large folds of the lobed and the giant corals have a finer skin of their own near by.
- **Where they stand**: every tile of the floor, 128 m, has its own places by its number, gathered in masses with sand between them, so nothing repeats, and only what is around the camera is kept. The height of the ground under a rock is that of the drawn floor; no rock stands deeper than 15 m. In shallow water there is more Acropora, in
  deeper water more sea fans and soft corals.
- **What is soft goes with the water**, by the same count as the particles and the camera: the motion of the long waves reaches the floor, that of the short ones dies out near the surface.
- A rock has seven levels of detail, chosen by what the eye notices there (§4.7). One level gives way to the next point by point of the picture, so a rock is solid at every moment.

## 5. Limitations of the model

- A crest does not curl into a tube: breaking is an imitation on top of a height-field model.
- The wave pattern repeats every 1000 m, the waves of 7–25 m every 447 m, the shorter ones every 80 m, each along its own direction; the ripples repeat every 60, 14 and 1.9 m. The foam patches and the spray repeat with the waves every 1000 m.
- The clouds are infinitely far: they do not shift when the camera moves.
- The formulas are applied beyond the data from which they were derived. The Pierson–Moskowitz spectrum
  is built from measurements at winds of 20–40 knots, that is, 10–21 m/s [3]. Monahan's formula relies on
  data mostly up to 12 m/s [12]. The wind slider goes up to 100 m/s: above these values both the spectrum and
  the foam fraction are extrapolation.
- The sun and the moon are placed with an accuracy of degrees: no equation of time, circular orbits. The swell comes from one
  side with one period, and repeats with the 1 km tile. The water does not reflect the stars.
- Ripple slopes do not grow above 16 m/s: there are no measurements beyond that. The strength of the ripples in light wind is set by a few photographs, and the lens and the light of each of them add an error of their own.
- The density of glinting points is an estimate for a narrow band of waves; the rate of sparkle change (~6 times per second) is
  an estimate, not a measurement.
- The waves do not change over a bank or a slope of a map of heights: they are computed for one depth, that of the sea. There is no shore.
- Foam does not shade the floor, and the spray fog is not reflected in the water.
- The spray fog is computed at half resolution and stretched over the frame: at a sharp crest edge
  a bright halo is possible. The plume field with a cell of ~2 m cannot hold a plume narrower than ~3 m.
- On the pages on WebGL the camera depth under water comes from the probe measurement, which arrives one to three frames late. Shafts of light, those of the lamps too, are computed for a flat
  surface and without the shortest waves (a cell of their map is up to 0.31 m); plankton does not change the light that reaches the depth under a patch. The shape of the underwater radiance distribution by direction
  is fitted, not measured. The crest glow is a heuristic, not a scattering computation.
- Lamps are points and cast no shadows: neither the crests nor the objects hide their light. Between the air and the water it goes through a flat surface. The red light of a lamp weakens in the water too fast: at 15 m its glow is about half
  as strong as by the Monte Carlo.
- What a rock hides is not in the picture for the view from above: where a wave would show it past the edge of the rock, the nearest that is known stands in its place. With the camera right at the surface, a little under it, the part of the lens in the air shows the floor in its mean
  colour, without the pattern.
- A sea has nine different rocks: they differ by the turn, the size and the lean, not by the shape.
- Edges are smoothed over the finished frame: thin details within one surface are not smoothed.
