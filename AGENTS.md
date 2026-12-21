# Rules for working with this code

A WebGL2 ocean demo: FFT waves, foam, spray, an optional sea floor. The deliverable is one
self-contained page, `bin/ocean-webgl.html`. `README.md` (in English, the same text in Russian in
`README.ru.md`) explains the simulation approaches and names the sources.

## 1. Layout

```
bin/ocean-webgl.html   build output — never edit by hand
build.py               the build script (Python 3, standard library only)
src/manifest.json      what is built, and in which order
src/index.html         page template with the marks {{STYLE}} and {{SCRIPT}}
src/css/               styles
src/shaders/           one GLSL file per shader or shared chunk
src/js/config.js       model constants
src/js/engine/         WebGL plumbing: context, programs, textures, math, draw helpers; gpu.js — the backend
                       every pass goes through (gpuPass, gpuTex, gpuTarget, gpuReadback), the only place
                       besides engine/* that touches gl.*; a port to another engine replaces engine/*
src/js/ocean/          the model: programs, render targets, spectrum, simulation (FFT, Jacobian, breaking mask,
                       foam, spray plumes), boat probe, seas (water types, floor, slider defaults); ocean.js —
                       the one interface the scene reads (textures, Hs, thresholds, drift, slope variances)
src/js/scene/          the frame passes: programs, radial water mesh, floor tile, per-frame constants (env.js),
                       render.js (clouds, waterline, floor, water, sky, spray fog)
src/js/app/            interface language (i18n.js, the first script), controls and the frame loop
```

## 2. Build

```
python3 build.py            write bin/ocean-webgl.html
python3 build.py --check    compare bin/ with a fresh build, write nothing
```

- Edit `src/`, then build. A change that is not built is not delivered.
- Run `build.py` as a script. Importing it from Python leaves a `__pycache__` folder in the project.
- A new file takes effect only after it is listed in `src/manifest.json`.
- Comments are stripped at build from every shader, script and style (`//` and `/* ... */` in JS
  and shaders, `/* ... */` in CSS); strings, template literals and regular expressions are kept,
  line numbers are kept, and the page carries no comments of its own.

## 3. Hard constraints

- The page opens from disk (`file://`). No web server, no network requests, no external files, no
  libraries, no build tools other than `build.py`. Node is not installed on the machine.
- The page needs WebGL2 and `EXT_color_buffer_float`. It reports their absence itself, in `#err`.
  `OES_texture_float_linear` is optional: with it the wave displacement textures are `RGBA32F`,
  without it `RGBA16F` (`js/ocean/targets.js`).
- Memory is shared with the system (integrated GPU). Pick the smallest texture format that holds
  the data: foam is `R16F`, the spray field `R8`, the spray plume field `RG16F` 512², the spray fog
  target `RGBA8` at half the canvas size, the breaking mask `R8` N² with mips, the cloud field `R8` 256², the floor
  tile `RGB10_A2` + `RGBA8` 512² with mips (only while the floor is on). The FFT buffers: displacements 32-bit
  (16-bit made the surface near the camera jitter by 3–13 mm), slopes and Jacobian `RGBA16F`; the fine cascade
  displacement `RGBA16F` (≤ 0.5 mm). Higher precision only where 8–10 bits fail measurably (banding, jitter,
  overflow); check it in numpy before choosing.
- The project folder is a git repository with the remote `origin` on GitHub. Commit and push only
  when asked.
- The parent folder holds unrelated files. Do not touch anything outside `waves-ocean/`.

## 4. JavaScript

- ES modules do not load from `file://`. The build concatenates every script into one `<script>`,
  so all files share one global scope. Do not add `import` or `export`.
- A name declared in one file is visible in all files. Check for a clash before adding a top-level
  `const`, `let` or `function`.
- The order of `scripts` in the manifest matters for code that runs at load time: a `const` or
  `let` must be declared above the first statement that executes it. Code inside a function called
  from the frame loop may use any top-level name.
- Shader constants are generated at the `@shaders` entry of the list, after `js/config.js`. Model
  constants that a shader needs at build time live in `js/config.js`.
- Uniform locations come from `prog.u('name')`. Set every uniform a pass depends on in every
  frame: a uniform keeps its last value, and a pass that skips a mode must reset it.

## 5. Shaders

- A shader file becomes a JavaScript template literal. It must not contain a backtick, a
  backslash or `${`. The build stops on any of them. The one exception is
  `shaders/common/header.glsl`, marked `"template": true`: it reads `FOAM_LOD`, `TONE_OUT`, `FT_N` and `FT_T`
  through `${…}`.
- A shader is assembled from shared chunks listed in its `prepend` entry, in that order. A chunk
  must stand above its user in the manifest.
- Shared helpers live in their own chunks: `common/noise.glsl` (integer hashes, value noise, `fbm`,
  gradient noise and its tile-periodic variant), `common/complex.glsl` (`cmul`, `imul`),
  `common/random.glsl` (`pcg2d`), `common/cubic.glsl` (B-spline weights), `common/breakfield.glsl` (the breaking
  shift: mask, direction, profile `φ`, large-wave height; water, waterline and probe prepend it). Do not copy them into a
  shader file: a second definition does not compile. `common/scene.glsl` and
  `common/lighting.glsl` call the noise functions, so a shader that prepends either of them must
  prepend `NOISE` before them.
- The simulation is 8 passes over a 512×256 atlas holding both cascades: a radix-4 Stockham FFT
  (`common/fft.glsl`); the first X pass (`simulation/fft_first.frag`) also applies the time step,
  the middle passes are `simulation/fft.frag`, the last Z pass (`simulation/fft_last.frag`) also
  combines displacement, slopes and Jacobian into 4 colour targets. `N` must be a power of 4
  (`simulate.js` checks it at load). `const int N` in `fft.frag`, `fft_last.frag` and
  `common/spectrum.glsl` is written by hand and must match `N` in `js/config.js`. A change to the FFT is checked in numpy against `numpy.fft.ifft2` first,
  then by rendering the page and judging the overall picture (section 7).
- GLSL ES 3.00 rejects a second declaration of the same uniform in one shader. Before declaring a
  uniform in a shader file, check the chunks it prepends: `common/scene.glsl` declares `uTime`,
  `uWindAng`, `uStorm`, `uBottom`, `uFog`, `uMist`, `uSun`, `uFloorDrop`, `uFloorDepth`, `uFloorType`,
  `uFloorA`, `uFloorB`;
  `common/lighting.glsl` declares `uNrm1`, `uNrm2`, `uL1`, `uL2`, `uUnder`, `uCamDepth`, `uWaterA`,
  `uWaterBp`, `uWaterBw`, `uEdSky`, `uKdT`, `uCloudTex`, `uScatK`, `uSurfLoss`; `common/spectrum.glsl` declares
  `uL`, `uDepth`; `common/waterheight.glsl` declares `uDisp1`, `uDisp2`, `uJac`, `uBreakM`, `uL1`, `uL2`, `uJT`,
  `uBreak`, `uHs`; `common/waterline.glsl` declares `uWaterline`, `uCamF`, `uCamR`, `uCamU`,
  `uNearSurf`.
- Derivatives are undefined inside non-uniform control flow. Call `fwidth`, `dFdx`, `dFdy` and
  `texture()` without an explicit level only at the top level of `main`, or in a function called
  from there. Inside a branch, use `textureLod` and values computed earlier (`fpx` in
  `scene/water.frag` is the pattern), or `textureGrad` with derivatives taken at the top level
  (`jacLow` in `scene/water.frag`): it selects the same level as `texture()`.
- Detail is switched by pixel footprint, not by distance: each noise octave fades when its feature
  is smaller than about three pixels. New procedural detail follows the same rule, or it shimmers
  far away.
- Precision: `highp` by default; `mediump` only where FP16 is shown in numpy to be enough (noise internals: fractions,
  weights and values; sky colour; the GGX lobe, rearranged as `s2 = |N×H|²`). Coordinates, hashes converted to float and
  phases stay `highp`. Some drivers ignore `mediump` (RADV: identical statistics), so it saves only where honoured.
- What can be integer is integer: hashes (`common/noise.glsl`, neighbour cells by adding the constants), the wave
  phase (frequency rounded to 2π/4096 rad/s, time in ticks of 1/4096 s modulo 2²⁴, drift modulo the tile as a fraction
  × 2²⁴, `fft_first.frag` and `simulate.js`), the ripple and glint lattices (integer parts computed in JavaScript in
  double: `rippleLevels`, `uGlintDi`). A float phase or lattice offset loses precision over a long session.
- Values that do not depend on the pixel are computed once per frame in JavaScript (`scene/env.js`: sky irradiance
  `uEdSky`, diffuse attenuation `uKdT`) with copies of the GLSL formulas (`skyColJS`, `kdJS`, …). A change to the
  GLSL formula changes its copy too; the copies were checked to differ from the shader by at most one 8-bit step.
- Shader text cannot be compiled on this machine outside a browser. Treat every shader edit as
  unverified until the page has rendered (section 7).

## 6. Behaviour that must hold

- **The whole world is simulated, only the visible part is drawn.** Waves, foam, the spray field
  and the boat probe run on the full cascades. The water mesh is radial and tied to the camera
  (`js/scene/radial.js`): `radFootprint` fits its angle ranges to the view frustum every frame. Do
  not add a world-fixed mesh or draw water outside the footprint.
- **The mesh slides with the camera, so near-camera vertex fetches must be exact.** In
  `scene/water.vert`, where the mip level is below 1, displacement is read with `texelFetch` and
  weights computed in the shader, and the fine cascade with a cubic B-spline: the code does not
  rely on the precision of hardware filter weights, and the shortest waves of the fine cascade
  (about two texels long) do not pulse in place. From 1 m, 1 mm of surface movement is about one
  pixel.
- **The underwater view is the same water seen from the other side.** `underFog` uses the same
  attenuation (`waterCt`) and the same water radiance (`waterRad`) as the view of the floor from above
  (`scene/water.frag`); keep them equal, or the floor looks darker from below than from above.
- **Water optics come from measured inherent optical properties, one model for every view.** The sea
  (`js/ocean/seas.js`) picks a Jerlov type: absorption a and scattering b at 600/550/450 nm from
  Solonenko and Mobley 2015 (tables 4–6); b of type I is the scattering of sea water itself (b_w), the
  rest is particle scattering b_p; backscatter fraction 0.5 for water, 0.0183 for particles, particle
  mean cosine 0.924 (Petzold). `common/lighting.glsl` derives everything from these: image attenuation
  `waterCt = a + b_w + b_p·(1 − 0.924)`, `waterKd` by Lee et al. 2005/2013 (it already contains the sun
  angle: do not divide the path by the refracted sun direction again), below-surface reflectance
  `waterRrs = 0.089·u + 0.125·u²` (QAA), one radiance by view direction `waterRad` (down `r_rs·E`,
  up `E/π`, shape `((1 + v.y)/2)^2.5`, fitted, not measured), the water seen from above `waterLinf`
  divided by n² = 1.7689 and by `1 − 1.7·r_rs` on the way out (`R_rs = 0.52·r_rs/(1 − 1.7·r_rs)`).
  Every radiance is in the same unit: water `waterRad`, floor `albedo·E/π` (measured albedos of
  Maritorena, Morel, Gentili 1994; mud and living coral are estimates). Image and in-scattered light
  mix as `L·exp(−c·d) + L_water·(1 − exp(−c·d))` for the floor path and
  `underFog`, so water turns opaque gradually with the path. The body is lit by the irradiance of a
  horizontal plane, not by the facet's `N·S`: `r_rs` is defined against horizontal irradiance, and `N·S`
  shades the water like a matte object. The slider «Прозрачность» is the Secchi depth (Lee et al. 2015,
  at 30° sun): pure water (absorption of Pope and Fry 1997, scattering b_w) stays fixed, and
  `clarityK` in `seas.js` scales only the impurities of the type (`a − a_w` and b_p) until the Secchi
  depth matches; do not scale the water itself, or the colour never changes. «Свет в толще» multiplies the
  sun light entering the water. Surface foam (Monahan coverage × albedo 0.5, `uSurfLoss`) reduces the
  light entering. A change to these numbers is checked against the cited tables, not by eye.
- **Two sun quantities, each used everywhere it applies.** `sunDir` (`common/lighting.glsl`) is the
  direct beam: the sun disc in the sky and the GGX glint, dimmed by clouds (`1 − 0.8·cloud`) and, for the
  glint, by fog (`sunFogK`, the same fog mix the sky gets at the sun's elevation). `sunColor` (with the
  part clouds scatter) lights the water body, foam and floor. The sun disc is removed from the sky
  reflection (`skyNoSun`), or it would be counted twice.
- **One slope budget: Cox–Munk.** The total slope variance is `0.003 + 0.00512·U` with U capped at
  14 m/s (the end of the Cox–Munk data). FFT waves carry their share; the ripple carries the rest
  (`uRipR`, equal per level; the ripple slider is the share, 1 = Cox–Munk, 0 = none anywhere), but never less than
  the slope variance of the same spectrum in the ripple band (`rippleBandVar`, `spectrum.js`): with the floor on and
  the strongest wind the FFT waves alone exceed the total, and the ripples vanished with their slider. The ripple
  slope is added to the FFT slopes in rest coordinates and goes through the same Jacobian (below). What the
  pixel does not resolve — FFT waves shorter than the pixel (`lostVarTab`, `spectrum.js`), ripple levels
  faded by footprint, and the in-pixel normal spread `(|∂N/∂x|² + |∂N/∂y|²)/12` — is `varU`: it is the
  GGX roughness α² and the rough-surface sky reflection (Bruneton et al. 2010: mean Fresnel of their
  eq. 26 with σ = √(varU/2), sky averaged over four facet directions at ±√2·σ). Ripple levels fade by
  the major axis of the pixel footprint (`fpR`), from ~5 to ~2.2 pixels per wavelength. One normal
  serves glint and sky: a separate weak normal for the sky leaves sparkles only in the sun path and the
  rest of the water satin-matte. A reflected ray below the horizon hits the water again (sky by Fresnel
  plus the water body, `reflSky`); clamping it to the horizon lays a bright veil over the water. Do not
  flatten the normal toward vertical with distance: the roughness does that job.
- **Sun glints are counted, with the smooth mean kept.** The glint lobe is multiplied by
  `1 − s + s·count/λ` (`glintCount`, Poisson count, Deliot and Belcour 2023): the mean equals the smooth
  GGX lobe at every point, so the sun path never darkens. λ is the Kac–Rice density of specular points of
  the waves just below the pixel, `2.4·p(ζ)·σ²` with a Gaussian slope density p (GGX tails scatter
  sparkles over the whole sea). Never replace the GGX lobe by another lobe inside the mix: where they
  differ, the path gets dark rings that follow the wave slopes. The share s is one octave of unresolved
  waves times the slider «Искры на воде», zero under full cloud and from fog 0.5. Counts live on cells of
  ~2×2 pixels in water coordinates, interpolated between cells and over time (~6 changes per second), so
  a glint is a soft spot of 3–4 pixels. The count runs only for λ in [10⁻³, 50): below it scattered single sparkles
  appear far from the sun path; there the smooth lobe with the same mean is drawn.
- **Crest light is a heuristic.** The view ray is not traced through the crest to the sky behind it: on the
  rendered views that search (`waterRayGap`, ~22 m, 13 steps) did not change the picture and cost ~5 ms per frame.
  The light that entered the back face and scattered to
  the eye follows Poseidon's scheme (entry by `−N·S`, Henyey–Greenstein g = 0.62, path from the crest
  thickness, colour by `waterMuD`) with fitted gains: it is a heuristic, not a scattering integral.
- **A slider at zero switches its effect off completely.** This holds for foam, spray (also its
  checkbox), foam texture, foam breakup, ripples (their slopes leave the roughness too), sun glints,
  breaking, light in water, cloud cover, fog and water mist. The transparency slider (Secchi depth) starts
  at 1 m, not 0: zero visibility has no meaning. The foam decay slider stops at 0.2, not 0: at 0 foam would
  never decay. One deliberate exception: with fog at zero the clear-air haze remains (`1.7e-4` per metre in
  `applyFog`, `common/lighting.glsl`: visibility ~23 km by Koschmieder, MODTRAN Rural-VIS-23km).
- **The sea selector sits under the wind slider and resets the scene.** Choosing a sea returns every other
  setting to its default from `index.html` (`applySea`, `js/app/controls.js`), except wind speed, wind
  direction and the view toggles (boat camera, moving sun, wire); it sets the sea's Secchi depth and
  leaves the floor off until its checkbox is ticked.
- **The checkbox `wire` off leaves the picture unchanged**: the wire mode only adds its own branches.
- **Waves travel with the wind.** The time step (`timePack` in `simulation/fft_first.frag`) uses
  `exp(-iωt)` for `h0(K)`. The opposite sign sends every wave against the wind. The directional
  spreading has no energy beyond ±90° of the wind (`init.frag` and `spectrum.js` must match).
- **One surface current carries waves, ripples and foam.** `uDrift = 0.03·U` along the wind: the
  waves through the Doppler factor `exp(-i·K·u·t)` in `timePack`, the ripples (`rippleG`) on top of
  their capillary-gravity phase speed, the foam density by semi-Lagrangian advection in the foam
  pass, the foam pattern through `pT`. The foam pattern and the ripple shift use accumulated
  integrals in `simulate.js`: `D = ∫ u dt` (metres) and `W = ∫ wd dt` (seconds), with
  `pT = rest − D` (`rest` is the pixel's rest point, below; less the ripple orbit `ripOff`)
  and ripple shift `D + c·W`; update them
  with the same `dt` and wind as the foam pass, or the pattern slides over the density field when
  the wind changes. If one of them misses
  the current, the others slide over it (the water then seems to run backwards). Never offset the
  foam density lookup in `water.frag` by the drift: it detaches foam from the crests; only the small
  `wp1` contour warp follows `pT` with the material. The one other shift is the ripple orbit: foam
  rides the ripples like a Gerstner wave, so the pattern (`pT`) and the density lookup move by
  `ripOff` (centimetres, oscillating around zero, from `rippleG`), and the density is divided by the
  ripple compression `ripJ` (0.5–2). It fades with the ripple levels by pixel footprint and is off
  with the ripple slider at zero.
- **Breaking leans the whole front, from smooth fields in world coordinates.** The shift of a water point is
  `lam·n` (`common/breakfield.glsl`): `lam = brk·(0.25·Hs + 0.2)·BRK_GAIN·m·φ(q)`, `φ(q) = q²/(1 + q²/2.25)`;
  `m` — the breaking mask (`simulation/breakmask.frag`, the soft `uJT` ramp on the smoothed Jacobian, `R8` with mips)
  at level `BRK_LOD` = 2.6 divided by `BRK_NORM` = 0.35; `n` — the eigenvector of the Jacobian components with the
  largest eigenvalue (compression direction), toward the wind; `q` from the large-wave height `breakH` (coarse cascade
  plus the fine one at `LODJ`); the top drops by `0.25·lam·q`. Everything depends on the water point and time only:
  never compute or limit the shift per vertex or by the mesh step — the mesh slides with the camera, and per-vertex
  limits against unlimited neighbours gave teeth, sheets and self-intersecting profiles. With the exact height the short
  waves on the front folded single triangles. The constants were checked in numpy on profiles at 0.25 m (40 and
  100 m/s): no self-intersection, the shift changes along a crest by ≤ 0.17 m per metre. The shift moves the surface,
  not the foam on it: vertices within a cell shift unevenly, so the rest point `vRest` interpolated over a triangle is
  piecewise linear on the water, and textures would stretch with the triangles and break at their edges. `water.frag`
  solves the pixel's exact rest point `rest` from `lam = lam(qL − n·lam)` (`lipAtRest`, secants along `n` from the
  interpolated shift), and every rest-frame lookup takes `rest`. The vertices (`water.vert`), that solve, the waterline
  and the probe (`waterheight.glsl`) read the same fields.
- **The normal goes through the full Jacobian of the drawn surface.** Slopes of the FFT waves, of the ripples and of
  the breaking shift are in rest coordinates: `N ∝ (−adj(H')ᵀ·∇z, det H')`, `H' = I − [[a, c], [c, b]] + n·∇lamᵀ`, with
  the drop of the top in `∇z` and `∇lam` from the smooth fields (`breakPhiD`, large-wave slope). Do not mix in the
  triangle's geometric normal: it is one per triangle, and over the wide breaking field the mesh showed in the glitter.
- **The foam pattern keeps the surface scale.** The waves stretch the surface against rest coordinates (back slope,
  trough up to 1.5–3×), compress it on crests, and a steep front adds height. The pattern (fibres, clumps, lace, bubbles,
  white-water tongues) is evaluated in local frames: cells of `FOAM_CELL` = 4 m in pattern coordinates, in each
  `q = c + S·(pT − c)` with `S = √(HᵀH + ∇z∇zᵀ)` at the cell centre (`foamFrame`: Jacobian of the waves and the
  breaking shift, height slope, smooth fields at fixed levels, stretch 0.3–4), the four cells blended with
  `smoothstep(0.3, 0.7)` weights; the detail tiers use the footprint on the pattern (`fpxP`). The coverage (density)
  stays in rest coordinates. Do not fix stretching by shifting the pattern coordinates with a weight that varies in
  space or by a per-vertex quantity: where the weight changes the coordinate jumps by metres (stripes), and on the
  sliding mesh it flickers.
- **Which side of the water a ray starts on is decided per pixel near the surface.** A ray starts on
  the near plane (`CAM_NEAR` in `main.js`). `scene/waterline.frag` writes, once per frame, the height
  of the near-plane points above the drawn water on a `WL_N`² = 64² grid (`wlTex`, foam format);
  `rayStartsUnder` (`common/waterline.glsl`) reads it with float bilinear weights in the water, sky,
  floor and spray fog passes, so a camera crossing the surface splits the frame along one waterline
  in all of them. Hardware filter weights (about 1/256 of a texel) made the line step. The water height
  (`waterHeightAt`, `common/waterheight.glsl`) is the vertex formula: rest point by three fixed-point
  steps over displacement and the breaking shift, minus the drop of the leaning top. The per-pixel
  mode (`uNearSurf`) is on while `|eye.y − camSurfY| < nearY + WL_MARGIN(Hs)`: `camSurfY` is the
  probe's height above the camera (`boat/probe.frag`, pixel 2, the same `waterHeightAt`), read 1–3
  frames late; `WL_MARGIN = 0.3 + 0.25·Hs` is twice the measured drift (≤ 0.07·Hs over 3 frames at
  30 fps, a jump of 0.14·Hs on a breaking crest at 100 m/s). Outside it the lagging probe flag `uUnder`
  decides. In the per-pixel mode the mesh covers the union of the normal and the mirrored footprint,
  the floor is drawn as its own pass, and the spray fog runs.
- **Slopes are read without bilinear kinks where magnified.** `water.frag` reads the slope maps and
  the Jacobian terms of both cascades with a cubic B-spline (`bspline4`) where a texel is larger
  than a pixel. Bilinear kinks stand still in the world and moving waves make them visible as
  stationary lines across the wind.
- **Foam is born on crests and dies behind them.** `simulation/foam.frag` adds foam where the
  smoothed Jacobian is below the threshold, more for a sharper crest, and lets it decay
  (slider `foamDecay`). Birth is limited to the crest top (`crest`: the Jacobian is not higher than
  2 m ahead and behind along the wave) and stops once the crest is spent (`spent`: fresh foam
  already lies `uCrest · tA` behind it). Without these, foam covers whole slopes and solid trails
  tens of metres long. The white water in `scene/water.frag` is a band of at most 1.8 m below the
  crest; do not widen it to the slope. No foam appears where the accumulated density is zero: in `foamLook`
  (`scene/water.frag`) the texture term is scaled by the density.
- **Foam, spray, breaking and white water share one threshold.** The foam pass injects spray where foam is
  born (`act` in `foam.frag`: crest mask and `spent` included). The breaking mask (`simulation/breakmask.frag`)
  and the white water (`breakAt` in `scene/water.frag`) use the same threshold `uJT` (`jFoam`) on the
  smoothed Jacobian with a soft ramp; the white water reads it with a B-spline where a `jacTex` texel is larger
  than a pixel. They do not use the crest mask or `spent`: those switch per 1 m texel and per frame, and the
  white-water edge then jumps. The white water lies on the front slope of the large wave (`front` from
  the coarse cascade plus the fine one at `LODJ`), not of the full normal: ripples and short waves
  would cut it into flickering patches. Its front edge is torn into tongues running down the slope by
  gradient noise in the local frames of the foam pattern, swirl-warped (`foamWarp`) and stretched 1.5× along the wave
  (4× without the warp lined the tongues up into an even comb at the surface scale); the tongues only cut white water and never
  widen the band. The three `breakAt` samples run only where `front > 0` and breaking is on: elsewhere
  the white water is zero whatever they return.
- **Foam, breaking and spray follow wave crests, not ripples.** They read the Jacobian of the fine
  cascade at mip level `LODJ` (`FOAM_LOD` in `js/config.js`), through `jacTex`: its three
  components, written once per frame by `simulation/jac.frag`. Store components, not the Jacobian
  itself: interpolating the Jacobian puts its minima on the 3.9 m texel grid, and the crest mask
  then births foam on a regular grid. The thresholds in
  `js/ocean/simulate.js` are computed for that smoothed field; change both together.
- **The foam slider is linear in visible foam.** The slider is a gain on the displayed foam
  density (`foamAmt` in `js/ocean/simulate.js`, `uFoamAmt` in `scene/water.frag`); foam birth does
  not depend on it. `foamGain` inverts a table measured on renders: `FOAM_R` is the visible foam
  `V(k) / V(1)` at gain `FOAM_K` (top view from ~200 m, 200 frames, mean foam coverage `foam` of
  `water.frag`, winds 12, 20, 30 and 45 m/s; the ratio hardly depends on wind). A change to foam
  birth, decay or appearance invalidates the table: measure again and update it.
- **The foam slider runs from 0 to 0.03** (`src/index.html`). `value / 0.015` is the visible foam
  relative to the default 0.015: 0 is no foam, 0.03 twice the default. Change the range in the input
  only. The foam birth threshold `jFoam` comes from the wind: the area fraction `c` of
  `coverOf(0.15 · min(2·W, 0.45))`, where `coverOf` inverts `V = 1.35 · c^1.36`, measured on
  screenshots before the crest-top birth and the spent-crest limit. The visible foam at the default
  is below `0.15 · min(2·W, 0.45)`: measured 0.017 against 0.032 at 20 m/s, 0.024 against 0.068 at
  45 m/s. Spray does not depend on the foam slider: it is injected where foam is born.
- **Sea spray haze follows the water.** Its layer `ρ₀·exp(−y/4 m)` (`mistDepth`, `common/lighting.glsl`,
  `ρ₀ = 0.005·uMist` per metre: visibility ~4 km at the default 0.2) counts `y` from the water: along the ray it goes
  linearly from the camera's height above the water under it (`uCamAbove = eye.y − camSurfY`) to 0 at the water point.
  Counted from the mean level, troughs sat in the densest haze and crests above it (whitish troughs, dark blue crests);
  counted from the water point alone, a wave above the camera got surface density along the whole ray and turned white.
- **The floor is one periodic tile, drawn once.** `scene/floortex.frag` writes relief, slope (`RGB10_A2`) and albedo
  fields (`RGBA8`) for a 128 m period on 512² cells when the floor is switched on or its type changes; with the floor
  off the tile is freed. A camera move costs the floor nothing: do not bring back a cache that follows the camera
  (refilling it on a fast move froze the frame). Every noise lattice of the tile closes over the period (`vnoiseP`,
  `fbmP`), and ridge wave vectors lie on the period lattice. The tile is read at ×1, ×8 and ×1/8 with rotations
  (`floorRelief`, `common/scene.glsl`); coral heads stay per pixel.
- **Passes outside the usual view are warmed up.** In the first frame the waterline pass and the floor pass
  (one pixel) are drawn once (`render.js`), so their GPU pipelines are built at load and not when the camera first
  comes near or under the water.
- **Spray is a volumetric fog, with no particles and no droplets.** The operator rejected point
  sprites, noise tufts and motion streaks. The spray field (foam pass) feeds a plume field
  (`simulation/plume.frag`) that is advected downwind, widens and thins with age; it is raymarched
  at half resolution in a slab above the water (`scene/sprayfog.frag`) and composited over water
  and sky (`scene/fogcomp.frag`). Plumes must disperse strongly in flight: dense at the crest, a
  veil after 10–20 m, gone by 25–30 m.
- **Foam is a matte scatterer.** Colour = albedo by age (fresh ≈ 0.92, aged ≈ 0.62) × diffuse
  sun and sky light; no specular sparkles, no iridescence, no time-animated bubbles or morphing
  noise (all were tried and rejected). Only tiny glints on the near bubble raft are allowed.
- **Foam detail follows distance.** The footprint is the one on the pattern (`fpxP`, local frames). Far (≳ 0.6 m):
  coverage from the foam mip only. Middle:
  torn edges, clumps, lace holes from a static, nearly isotropic noise. Near (≲ 3 mm): bubble
  raft in fresh foam, burst-bubble gaps in decaying foam. The pattern is static relative to the
  water (`pT`); `foamWarp` stretches 1.15 along the wind (1.5 made comb-like teeth). The texture
  slider `uTex` at 0 switches `foamWarp`, `foamLook` and the `wp1` contour warp off completely: the
  look is then the coverage-only far mode at every distance; a short ramp (0–0.1) keeps the default
  look unchanged and avoids a jump at `uTex` just above zero.
- **Fresh foam is nearly even white; texture belongs to decaying foam.** Clumps, bluish hollows,
  lace and bubble gaps (`bubbles`: F1 distance to a jittered point, soft edge, random size and
  depth, not cell borders) grow with foam age; the slider `foamBreakup` sets how fast (0: no
  breakup, 0.5: the default look, 1: shreds right behind the crest).
- **A crest-moving breaking memory does not work.** A field advected at one crest speed was tried
  to limit each crest to one breaking episode; crests of other speeds left it and re-broke, giving
  barcode stripes. Trail length is limited by `spent` and the decay rate instead.
- **Foam has no regular pattern.** Each of these produces one and is not used: Voronoi cell
  borders (a net), ridged value noise (round blobs and holes), value noise on a lattice (evenly
  spaced spots), `|noise|` creases (thin dark lines), a hard threshold on density (two-tone foam).

## 7. Verification

Text review does not show whether the picture is right. Render the page and look at it.

- Headless Chrome renders on the real GPU with
  `--headless=new --enable-gpu --ignore-gpu-blocklist --use-angle=vulkan --enable-features=Vulkan`,
  a `file://` URL, `--screenshot=<png>` and a dedicated `--user-data-dir`.
- `--virtual-time-budget` alone renders about three frames in ten seconds. Foam and spray have
  memory, so such a frame shows neither. Work on a temporary copy of the page, outside the project,
  with code injected into its script: set the inputs, disable `window.requestAnimationFrame`, call
  `frame(now)` synchronously for a hundred or more timestamps 1000/30 ms apart.
- **Judge the overall picture, not pixels.** The water moves, so what matters is that the picture
  is right as a whole: no errors in `#err`, water, foam on crests with trails behind them,
  breaking, spray, sky and floor look as intended, nothing broken, no regular patterns. Do not
  count differing pixels or demand pixel-identical output, also after a refactoring; the operator
  asked for this explicitly.
- To see whether a change altered the character of the picture, render a copy of the previous
  `bin/ocean-webgl.html` next to the new one with the same inputs and the same synchronous timestamps, so both show the same scene, and look
  at both.
- Correctness of a formula is checked on the formula, not on the picture: port it to numpy and
  compare with a reference (an FFT with `numpy.fft.ifft2`, an analytic gradient with finite
  differences).
- To debug a field, output it as a colour instead of the final colour in the temporary copy.
- Leave no browser running: the page animates and keeps the GPU busy. Stop a leftover process by
  PID. `pkill -f` with the profile path as the pattern also kills the calling shell.
- Report what was rendered and what was not. A still frame says nothing about motion.

## 8. Language and documents

- The interface is bilingual: English (the default) and Russian, switched by the flag buttons at the
  bottom of the panel; the choice is kept in `localStorage`. Every visible string lives in both languages
  in the dictionary `I18N` of `js/app/i18n.js`. The markup is written in English and carries the key in
  `data-i18n` (text) or `data-i18n-aria` (`aria-label`); text built in code, including the `fail`
  messages at load, uses `L(en, ru)`. `i18n.js` is the first script for that reason. A new interface
  string gets both languages.
- Code comments are in English. Write new ones in English.
- `README.md` is in English, `README.ru.md` holds the same text in Russian; each starts with a link to
  the other. They describe the model; update both when the model changes.
- This file is in English.
- No author, tool or model names in any file.
