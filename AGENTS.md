# Rules for working with this code

A WebGL2 ocean demo: FFT waves, foam, spray, an optional sea floor. The deliverable is one
self-contained page, `bin/ocean-webgl.html`. `README.md` (in Russian) explains the simulation
approaches and names the sources.

## 1. Layout

```
bin/ocean-webgl.html   build output — never edit by hand
build.py               the build script (Python 3, standard library only)
src/manifest.json      what is built, and in which order
src/index.html         page template with the marks {{STYLE}} and {{SCRIPT}}
src/css/               styles
src/shaders/           one GLSL file per shader or shared chunk
src/js/config.js       model constants
src/js/engine/         WebGL plumbing: context, programs, textures, math, draw helpers
src/js/ocean/          the model: programs, render targets, radial water mesh, spectrum, simulation
                       (FFT, Jacobian, foam, spray plumes), boat
src/js/app/            controls and the frame loop
```

## 2. Build

```
python3 build.py            write bin/ocean-webgl.html
python3 build.py --check    compare bin/ with a fresh build, write nothing
```

- Edit `src/`, then build. A change that is not built is not delivered.
- Run `build.py` as a script. Importing it from Python leaves a `__pycache__` folder in the project.
- A new file takes effect only after it is listed in `src/manifest.json`.

## 3. Hard constraints

- The page opens from disk (`file://`). No web server, no network requests, no external files, no
  libraries, no build tools other than `build.py`. Node is not installed on the machine.
- The page needs WebGL2 and `EXT_color_buffer_float`. It reports their absence itself, in `#err`.
  `OES_texture_float_linear` is optional: with it the wave displacement textures are `RGBA32F`,
  without it `RGBA16F` (`js/ocean/targets.js`).
- Memory is shared with the system (integrated GPU). Pick the smallest texture format that holds
  the data: foam is `R16F`, the spray field `R8`, the spray plume field `RG16F` 512², the spray fog
  target `RGBA8` at half the canvas size.
- The project folder is a local git repository with no remote. Commit only when asked.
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
  `shaders/common/header.glsl`, marked `"template": true`: it reads `FOAM_LOD` through `${…}`.
- A shader is assembled from shared chunks listed in its `prepend` entry, in that order. A chunk
  must stand above its user in the manifest.
- Shared helpers live in their own chunks: `common/noise.glsl` (integer hashes, value noise, `fbm`,
  gradient noise and its tile-periodic variant), `common/complex.glsl` (`cmul`, `imul`),
  `common/random.glsl` (`pcg2d`), `common/cubic.glsl` (B-spline weights). Do not copy them into a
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
  `uWindAng`, `uStorm`, `uBottom`, `uFog`, `uMist`, `uSun`, `uFloorDrop`; `common/lighting.glsl`
  declares `uNrm1`, `uNrm2`, `uL1`, `uL2`, `uUnder`, `uCamDepth`; `common/spectrum.glsl` declares
  `uL`, `uDepth`.
- Derivatives are undefined inside non-uniform control flow. Call `fwidth`, `dFdx`, `dFdy` and
  `texture()` without an explicit level only at the top level of `main`, or in a function called
  from there. Inside a branch, use `textureLod` and values computed earlier (`fpx` in
  `scene/water.frag` is the pattern).
- Detail is switched by pixel footprint, not by distance: each noise octave fades when its feature
  is smaller than about three pixels. New procedural detail follows the same rule, or it shimmers
  far away.
- Shader text cannot be compiled on this machine outside a browser. Treat every shader edit as
  unverified until the page has rendered (section 7).

## 6. Behaviour that must hold

- **The whole world is simulated, only the visible part is drawn.** Waves, foam, the spray field
  and the boat probe run on the full cascades. The water mesh is radial and tied to the camera
  (`js/ocean/radial.js`): `radFootprint` fits its angle ranges to the view frustum every frame. Do
  not add a world-fixed mesh or draw water outside the footprint.
- **The mesh slides with the camera, so near-camera vertex fetches must be exact.** In
  `scene/water.vert`, where the mip level is below 1, displacement is read with `texelFetch` and
  weights computed in the shader, and the fine cascade with a cubic B-spline: the code does not
  rely on the precision of hardware filter weights, and the shortest waves of the fine cascade
  (about two texels long) do not pulse in place. From 1 m, 1 mm of surface movement is about one
  pixel.
- **The underwater view is the same water seen from the other side.** `underFog` uses the same
  attenuation and scattering as the view of the floor from above (`scene/water.frag`); keep them
  equal, or the floor looks darker from below than from above.
- **A slider at zero switches its effect off completely.** This holds for foam, spray (also its
  checkbox), foam texture, ripples, breaking, cloud cover, fog and water mist. One deliberate exception: with fog at zero a
  faint aerial haze (`0.0012` per metre in `common/lighting.glsl`) remains, because it hides the
  edge of the water mesh.
- **The checkbox `wire` off leaves the picture unchanged**: the wire mode only adds its own branches.
- **Waves travel with the wind.** The time step (`timePack` in `simulation/fft_first.frag`) uses
  `exp(-iωt)` for `h0(K)`. The opposite sign sends every wave against the wind.
- **Foam is born on crests and dies behind them.** `simulation/foam.frag` adds foam where the
  smoothed Jacobian is below the threshold, more for a sharper crest, and lets it decay
  (`FOAM_DECAY`). Birth is limited to the crest top (`crest`: the Jacobian is not higher than
  2 m ahead and behind along the wave) and stops once the crest is spent (`spent`: fresh foam
  already lies `uCrest · tA` behind it). Without these, foam covers whole slopes and solid trails
  tens of metres long. The white water in `scene/water.frag` is a band of at most 1.8 m below the
  crest; do not widen it to the slope. No foam appears where the accumulated density is zero: in `foamLook`
  (`scene/water.frag`) the texture term is scaled by the density.
- **Foam, breaking and spray follow wave crests, not ripples.** They read the Jacobian of the fine
  cascade at mip level `LODJ` (`FOAM_LOD` in `js/config.js`), through `jacTex`: its three
  components, written once per frame by `simulation/jac.frag`. Store components, not the Jacobian
  itself: interpolating the Jacobian puts its minima on the 3.9 m texel grid, and the crest mask
  then births foam on a regular grid. The thresholds in
  `js/ocean/simulate.js` are computed for that smoothed field; change both together.
- **The foam slider is linear in visible foam.** `coverOf` in `js/ocean/simulate.js` inverts a
  relation measured on screenshots, `V = 1.35 · c^1.36`. A change to foam birth, decay or
  appearance invalidates the constants: measure again and update them. The constants predate the
  crest-top birth and the spent-crest limit and were not measured again after them.
- **The foam slider runs from 0 to 0.03** (`src/index.html`). The mapping
  `min(2·W, 0.45) · value / 0.1` in `simulate.js` keeps the meaning of a value; change the range in
  the input only. Spray does not depend on the foam slider: its threshold `jSpray` comes from the
  wind norm of foam cover.
- **Spray is a volumetric fog, with no particles and no droplets.** The operator rejected point
  sprites, noise tufts and motion streaks. The spray field (foam pass) feeds a plume field
  (`simulation/plume.frag`) that is advected downwind, widens and thins with age; it is raymarched
  at half resolution in a slab above the water (`scene/sprayfog.frag`) and composited over water
  and sky (`scene/fogcomp.frag`). Plumes must disperse strongly in flight: dense at the crest, a
  veil after 10–20 m, gone by 25–30 m.
- **Fresh foam is nearly even white; texture belongs to decaying foam.** Clumps, bluish hollows
  and bubble gaps (`bubbles`: F1 distance to a jittered point, soft edge, random size and depth,
  not cell borders) grow with foam age; no bubbles in the faintest veil.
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

- Interface text and code comments are in Russian. Write new ones in Russian.
- `README.md` is in Russian. It describes the model; update it when the model changes.
- This file is in English.
- No author, tool or model names in any file.
