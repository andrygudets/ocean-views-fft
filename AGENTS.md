# Rules for working with this code

An ocean demo on WebGPU and WebGL2: FFT waves, foam, spray, an optional sea floor. The deliverable is three
self-contained pages with the same sea: `bin/ocean-three-webgpu.html`, the main one, on WebGPU; `bin/ocean-three-webgl.html`, on WebGL2 inside three.js; `bin/ocean-webgl.html`, on WebGL2 alone. They have the same features (section 3). `README.md` says what the
pages show, by which approaches and models, and names the sources; the technical description is in `docs/` (section 8).

## 1. Layout

```
bin/                   build output, ocean-three-webgpu.html, ocean-three-webgl.html and ocean-webgl.html — never edit by hand
research/              what the model is checked against: photographs of the sea, stereo records from platforms, papers, numpy models and the scripts that compare the page with them; not built into the pages and kept only on the machine (`.gitignore`)
docs/                  the technical description, each file in English and in Russian (.ru.md): model.md — what is computed and by which formulas, rendering.md — the frame, the meshes and the speed on both kinds of pages
lib/three/             three.js r188, built into ocean-three-webgl.html, its core alone (three.core.js) into the two others: the geometry and the matrices of the objects are counted by it
build.py               the build script (Python 3, standard library only)
src/manifest.json      the pages: scripts, styles, libraries, the kind of the ocean (backend) and the host of each
src/webgl/manifest.json, src/webgpu/manifest.json   the ocean of each kind: its files (core) in their order and its shaders
src/scenes/            a scene per file: place, air, water, waves, floor, objects, in JSON by scene.schema.json
src/floors/            a kind of the sea floor per folder: floor.json by floor.schema.json and, if it has them, the shader of its tile and the map of its heights
src/objects/           a module of objects per folder: module.json by module.schema.json, scripts, shaders, assets
src/common/            what the ocean of both kinds takes; no passes and no shaders (radial.js hands its mesh to the gpuMesh of the kind)
  config.js, host.js   model constants; what the ocean gets from its host (fail, L)
  noticed.js           what the eye notices: all the numbers of the rule, for JavaScript and for the shaders
  engine/math.js       vectors and matrices
  ocean/               the model: spectrum; the water of the seas: Jerlov types, clarity, silt, plankton, period of the swell (seas.js);
                       a scene from its JSON to a complete description (scenes.js) and to the parameters of a frame (settings.js);
                       the medium around a body: density, wind and current (medium.js), the water at a moving body between the answers of a probe (waterpoint.js);
                       a step of the sea without its passes: paths of the current, thresholds of the foam (simulate.js)
  scene/               place of the camera in the world (world.js), water mesh (radial.js), sun, moon and sky light (celestial.js), per-frame constants (env.js), plankton (plankton.js),
                       lamps of a host, their ranges and the glow of the water in their light (lamps.js), the rule of the eye on the processor: how far the floor and things are noticed in the water, the range of sight, the floor that is lost (sight.js), what the ripples are (ripples.js),
                       the numbers of a floor for the shaders (floor.js), the look of the water, the light on things, sizes of the maps and pictures (frame.js)
  objects/             the objects of a scene (stage.js), a solid object with physics, simple or made of parts (seaobject.js), what the stage needs to put them into the ocean of either kind (sea.js), a set of many things of a few forms (solidset.js)
src/webgl/             the ocean on WebGL2
  api.js               what createOcean returns: all that a page sees of the ocean
  engine/              WebGL plumbing: context, programs, textures, their compression (pack.js), draw helpers; gpu.js — the backend
                       every pass goes through (gpuPass, gpuTex, gpuTarget, gpuReadback), the only place besides engine/* that touches gl.*
  ocean/               programs, render targets, simulation (FFT, Jacobian with the breaking mask, foam, spray plumes), boat probe, heights of the water and of the floor at any
                       points (heights.js); where the flying spray may be seen (sprayseek.js); ocean.js — the one interface the scene reads (textures, Hs, thresholds, drift, slope variances)
  scene/               the frame passes: programs, nodes of the water mesh (nodes.js), the heights of the ground on the processor (floorfield.js), the mesh of the floor (floormesh.js), the things of the sea, their numbers, levels and draw calls (things.js), which things are seen and how finely (objects.js), debug pictures (debug.js), the contract of the sea floor, its tile and its map of heights (floortex.js),
                       the picture of the floor and the things that the water looks into (ground.js), soft outlines of what is far in the water (soften.js), ripple tiles (ripples.js), light and particles under water (underwater.js),
                       render.js (clouds, waterline, floor, water, sky, spray fog, edge smoothing)
  three/               the ocean inside three.js (adapter.js), the colours of the six sides of an object with a material of three.js (cube.js)
  shaders/             GLSL, one file per shader or shared chunk
src/webgpu/            the ocean on WebGPU
  api.js               what createOceanSteps gives at its end
  engine/              device (context.js), textures and buffers (resources.js), passes and readbacks (passes.js), structures of numbers (params.js), the numbers of a frame, sea and cam (numbers.js), programs (programs.js), mips (mips.js), compression (pack.js)
  ocean/               targets, simulation, heights at any points
  scene/               ripples, floor, what an eye in the water sees (under.js), bodies that the card moves (bodies.js), things (objects.js), whether the water may be in the frame (seen.js), frame.js — the passes of a frame in their order
  shaders/             WGSL, one file per shader or shared chunk
src/page/              page template with the marks {{STYLE}} and {{SCRIPT}} (index.html), styles (style.css), interface language (i18n.js, the first script), the start of a page with its progress (loading.js), canvas and error box (canvas.js); for each page a script
                       before the ocean is made and one after: page.js and page-ready.js, page-three.js and page-three-ready.js, page-webgpu.js and page-webgpu-ready.js; controls, the lines of the objects in the panel
                       (objectspanel.js), the marks of the places of a floor (marks.js), the flight of the camera to one (flight.js), the clock and the way of the camera (trip.js), the frame loop: main.js for the pages on WebGL, main-webgpu.js
```

- **`webgl/` and `webgpu/` never take a file from each other**, both take from `common/`. What both need goes to `common/`, without passes and shaders.
- Paths of scripts in this file are given from `src/`. A shader named without its folder is one of `src/webgl/shaders/`; its twin in WGSL has mostly the same name in `src/webgpu/shaders/`.

## 2. Build

```
python3 build.py            write the pages into bin/
python3 build.py --check    compare bin/ with a fresh build, write nothing
```

- Edit `src/`, then build. A change that is not built is not delivered.
- Run `build.py` as a script. Importing it from Python leaves a `__pycache__` folder in the project.
- A new file takes effect only after it is listed: a file or a shader of the ocean in the `manifest.json` of its kind, one of `common/` in both, a script of a page in `src/manifest.json`. Scenes, floors and modules of objects are found by their place, `src/scenes/*.json`,
  `src/floors/<name>/` and `src/objects/<name>/`, and laid into the page at the entries `@scenes` (`SCENES`, `SCENE_NONE`), `@floors` (`FLOORS`) and `@objects` (`OBJECT_MODULES`).
- **A new scene is one file**, `src/scenes/<name>.json`: `format`, the parent (`from`; without it the root, `sea`) and, at least, what differs from the parent, with a `title` in both
  languages and an `order` for the list of the page, and in `sources` where the numbers come from. A scene without a `title` is a base for others (`sea`, `shallow`) and is not in
  the list. What each field means, its unit and its limits: `src/scenes/scene.schema.json`. The seas of the page name all their fields, those that repeat the root too, so what a sea is
  stands in its own file; a new field of the root goes into all of them.
- **A new floor is one folder**, `src/floors/<name>/`: `floor.json` with what lies there (`look`), in `about` where the numbers come from, and, if the common shader of the tile will not do,
  a shader of its own (`tile`). A floor that brings a shader, of its tile or of its map, brings it twice: in GLSL and, under the same name with `.wgsl`, for the page on WebGPU. It lies in the sea when a scene names it in `floor.kind`. Nothing else changes, neither the core nor the other shaders. What each field means, its unit and its
  limits: `src/floors/floor.schema.json`; what the shader of a tile has to write: the head of `webgl/scene/floortex.js`.
- **A floor with a map of heights** (`map` of `floor.json`) lies on banks, slopes and channels, all of them under water: a grey PNG of 16 bits a point next to it, at most 1024 points a side, or a shader with
  `float mapHeight(vec2 u)` for a place that is made up, with the size of the map, its middle in the world and the heights of black and white over the depth of the sea. Beyond the edge the heights of the
  border go on: make the border even. A map by a shader may show up to 7 other places (`more`), each a form of its own with a middle and a layer of its own; a place with a `title` gets a mark on the page. The examples are `src/floors/reef`, the reefs of Surin, and `src/floors/bank`, the floor of the Caribbean; within 60 m of (0, 0) it is level at 0, for there the
  objects of that scene stand.
- **A new module of objects is one folder**, `src/objects/<name>/`: the manifest `module.json` (its format: `src/objects/module.schema.json`), scripts and, if it has any, shaders
  and assets. It stands in the sea when a scene names it in its `objects`, there with `"panel": false` when it should have no lines in the panel. Neither the page nor the panel nor the stage changes. What the scripts get and what they give back is
  written in the head of `common/objects/stage.js`.
- What a module has of its own for a kind of the ocean stands in its manifest in the parts `webgl` and `webgpu`: the material of its sets, in GLSL and in WGSL (`material`), and for `webgpu` also shaders and scripts that stand in place of the usual ones. A module that has a material brings it twice, as a floor its shader.
- All the pages get all the scenes and the floors that some scene names. A module goes only into a page whose `host` in `src/manifest.json` it names in its `hosts` (`webgpu`: `ocean-three-webgpu.html`; `three`: `ocean-three-webgl.html`; `webgl`: `ocean-webgl.html`),
  and only when some scene uses it; its assets go in as base64.
- The build checks every scene, every floor and every module, used or not, against its schema and stops at the first mistake with the file, the field and what is wrong. Besides what the
  schemas forbid it stops at:
  - a keyword in a schema that `build.py` does not check: such a limit would be ignored in silence;
  - in a scene: an unknown parent or a circle of parents, a part or a field that the root does not name or sets to `null`, a key of `sources` that is no part and no field, an
    unknown floor, two objects of one `id`, an unknown module, a param that the module does not have or does not allow;
  - in a floor: a missing file, an unknown chunk in `prepend` or one that reads constants of the core (`"template"`); in its map: `low` not below `high`, a file that is neither `.png` nor `.frag`, a
    PNG that is not grey, has a transparency, other than 16 or 8 bits a point, more than 1024 points a side, interlacing or damage, a shader without `mapHeight`;
  - in a module: a missing file, a default outside its own limits, an unknown chunk in `prepend` or one that reads constants of the core (`"template"`), a texture that is not an
    image.
- Comments are stripped at build from every shader, script and style (`//` and `/* ... */` in JS
  and shaders, `/* ... */` in CSS); strings, template literals and regular expressions are kept,
  line numbers are kept, and the page carries no comments of its own.
- The scripts of a page are compressed (gzip in base64, unpacked at load by `DecompressionStream`). There is no other kind of build. `unpack(text)` in `build.py`
  gives the page with plain scripts back. A page on WebGPU does not start by itself in that form: a test copy is packed again, `pack(page, waits=True)`.
- **The ocean is made by steps, so that a page can show how far it is.** The build lays the scripts of the list `core` into a generator, `createOceanSteps(gl, host)`: it stops after every file and at every line
  that begins with `yield;` (`webgl/scene/programs.js`, between the long shaders). Such a line stands only at the top level of a file of the core. `page/loading.js` goes through the steps and draws the bar. The entry
  `@wait` of `scripts` ends a script: what needs the finished ocean is listed after it. Who needs no progress calls `createOcean(gl, host)`, all the steps at once.
  On WebGPU the generator is asynchronous, `createOceanSteps(device, host)`: `await` may stand at the top level of a file of its core, and there is no `createOcean`.

## 3. Hard constraints

- **The three pages have the same features, more or less**: the same seas, floors, objects, lamps and settings, and a picture that looks alike. A new feature goes into all three, a module of objects names all three in its `hosts`. The approaches are alike too, as far as WebGL2 allows. Whatever one page cannot do or does not have yet is
  said to the operator and written into the table of `README.md`. Now that is one thing: the debug view, which is on the pages on WebGL alone.
- The page opens from disk (`file://`). No web server, no network requests, no external files, no
  libraries except three.js inside `ocean-three-webgl.html` and its core inside the two others, no build tools other than `build.py`. Node is not installed on the machine.
- The page on WebGPU needs a device and reports its absence in `#err`. What it can do without is listed in `FEATURES` (`page/page-webgpu.js`) and asked for by `device.features`: small formats that a shader can write (`STORES`, `webgpu/engine/context.js`), a filter for 32-bit
  textures, a frame of 11, 11 and 10 bits (`FRAME_FORMAT`, `webgpu/engine/numbers.js`), the compression BC. It never goes over to WebGL by itself.
- The pages on WebGL need WebGL2 and `EXT_color_buffer_float`. They report their absence themselves, in `#err`.
  `OES_texture_float_linear` is optional: with it the wave displacement textures are `RGBA32F`,
  without it `RGBA16F` (`webgl/ocean/targets.js`).
- Memory is shared with the system (integrated GPU). Pick the smallest texture format that holds
  the data. On the pages on WebGL: foam with bubbles is `RG16F` 1024² with mips, the spray field `R8`, the spray plume field `RG16F` 512², the spray fog
  target `RGBA8` at half the canvas size, the breaking mask is the 4th channel of the smoothed Jacobian (`RGBA16F` with mips), the cloud field `R8` and the sky map `RGBA16F` 256² (larger in a window higher than 1620 pixels), the ripples `RGB10_A2` 512² × 5 layers with mips (7 MB; the fifth is a copy of the foam noise tile) and their FFT, two atlases `RGBA16F` 1024 × 256, the finished fields `RGBA16F` 256² × 4 layers (2 MB) and the spectrum `RGBA16F` 768 × 256, the nodes of the water mesh `RGBA32F`, a texel per node of the mesh of this window, 255 × 181 at 2880×1620 (5 panels side by side for the water shader), the marks of the lamps at these nodes `R8` of the same size (only for a host with things), the numbers of the things `RGBA32F`, 8 texels a thing, 128 things in a row, their answers 2 × 3 `RGBA32F`, a texel a thing (`webgl/scene/things.js`, `objects.js`), the marks of the things in the view `RGBA16F` of the size of the map of the water, the map of the water in the frame 4 × `RGBA16F` 128 × 128 there, the cells of the water at the pixels `RG16UI` + 24-bit depth at the canvas size, the foam at the pixels with the bubbles in a strip over it `R32UI` at 17/16 of the canvas size (20 MB at 2880×1620), the floor
  tile `RGB10_A2` + `RGBA8` 512² with mips (only while the floor is on), its map of heights one layer more of that `RGB10_A2` 512² for every place (1.4 MB, only for a floor that has one; the points of its PNG, `R16UI`, are there for one pass), the foam noise tile `RGB10_A2` 512²
  with mips, the light under water `RGBA8` 256² with mips and `RGBA16F` at a third of the width and height of the canvas, for the glow of the water around the lamps one more map `RGBA8` 256² with mips and `RGBA16F` at a third of the width and height of the canvas
  (made when a lamp first gives them, freed when the host has no lamp), the scene target `RGBA8` + 24-bit depth at the canvas size, the picture of the floor and the things for the water `RGBA16F` with depth and once more
  `RGBA16F` with mips, 896 × 512 at 2880×1620 (`pictureSize`, `webgl/scene/ground.js`), that of the reflections the same, only when some thing is reflected, the soft outlines under water about 10 MB at 2880×1620 (`webgl/scene/soften.js`), the coral sand 5 MB, the noise in space (`mistTex`, `webgl/scene/programs.js`) `R8` 64³ (256 KB; the page of three.js holds it twice, 6.2). The FFT buffers: the initial spectrum `RGBA16F`, displacements 32-bit
  (in 16 bits the surface near the camera jitters by 3–13 mm), slopes and Jacobian `RGBA16F`, an array of a layer per cascade (`waveTex`), λJxz with the height `RG16F`, another one (`heightTex`); the third cascade
  displacement `RGBA16F` (≤ 0.5 mm). Higher precision only where 8–10 bits fail measurably (banding, jitter,
  overflow); check it in numpy before choosing.
  On WebGPU the fields of the sea are nearly the same; the frame is `RG11B10F`, for it holds linear brightness, 18 MB at 2880×1620 in place of 36, `RGBA16F` where a card cannot draw into it; its depth has 32 bits. The page of three.js has a frame of the same format (`frameRT`, `page/page-three-ready.js`). Between the two halves of the FFT the numbers take 16 bits: the displacement whole numbers, each line by its own span
  (`lineS`, `simulation/wavesx.wgsl`), within 0.1 mm on the mean at 45 m/s, the slopes and the ripples halves. There are besides four layers `RGBA16F` at a quarter of the width and height of the canvas (`slowT`) and a depth of 16 bits for the kinds of the water. The triangles of the surface take 19 MB, what is ready of them for the pixels (`waterReady`) 14 MB, the noise in space (`mistT`) `R8` 64³.
- A texture that is made once and never changes is compressed on the card (`gpuPack`, `engine/pack.js` of each kind): BC7 for four channels, BC5 for two that have nothing in common; where a card does not know the format it stays as it was drawn.
  Do not pack heights that stop a ray: the steps inside a block spoil the edges.
- Checked and not used: whole numbers of 16 bits for the displacement on WebGPU (`rgba16snorm`: Chrome does not filter it), the FFT of the pages on WebGL in 16 bits (`RGBA16F`: the surface trembles by 3 mm on the mean at 45 m/s), foam in 8 bits (good near by, but the mips of the sparse foam far away are 20–35 % off at 12 m/s).
- An amplitude in 16 bits has to lie above 6e-5: that of the shortest ripples is 1e-7 m, so their spectrum holds h·k² (`ripinit.frag`), and whoever reads it divides (`ripfirst.frag`, `ripx.wgsl`).
- The project folder is a git repository with the remote `origin` on GitHub. Commit and push only
  when asked.
- The parent folder holds unrelated files. Do not touch anything outside `waves-ocean/`.

## 4. JavaScript

- ES modules do not load from `file://`. The build concatenates every script into one `<script>`,
  so all files share one global scope. Do not add `import` or `export`.
- A name declared in one file is visible in all files. Check for a clash before adding a top-level
  `const`, `let` or `function`. Only the scripts of a module of objects stand in a function of their own: their names are seen by nobody else.
- The order of `scripts` in the manifest matters for code that runs at load time: a `const` or
  `let` must be declared above the first statement that executes it. Code inside a function called
  from the frame loop may use any top-level name.
- Shader constants are generated at the `@shaders` entry of the list, after `common/config.js`. Model
  constants that a shader needs at build time live in `common/config.js`.
- On WebGL uniform locations come from `prog.u('name')`. Set every uniform a pass depends on in every
  frame: a uniform keeps its last value, and a pass that skips a mode must reset it.
- What the core makes on the graphics card is known to it, so that all can be taken away. On WebGPU it makes textures, buffers and samplers by `gpuTexture`, `gpuBuffer`, `gpuSampler` and deletes them by `gpuDrop` (`webgpu/engine/resources.js`). On WebGL it makes them by `gpuNew` and deletes by `gpuDrop` (`webgl/engine/textures.js`), never by `gl.create…` and `gl.delete…`: `gpuFreeAll` deletes
  only what they know of. The one exception is `webgl/engine/probe.js`, which deletes itself what it has made.
- Whatever makes something frees it itself, by a `free()` of its own: the ocean (`api.js` of each kind; in three.js that of `webgl/three/adapter.js`, which calls it), the stage
  (`common/objects/stage.js`), an object of a module (what it holds besides its trees and sets: those the stage disposes of), a probe of heights (`ocean/heights.js` of each kind). A host that
  takes the ocean out of its page frees the stage first, then the ocean. An object lives as long as the scene shown names it (section 6).

## 5. Shaders

A formula of the picture stands twice, in GLSL and in WGSL: change both, with their copies in JavaScript, and look at a page of each kind. The rules on derivatives, footprints, registers and integers below hold for both languages.

### 5.1. WGSL

- **Bindings have no numbers of their own**: `@group(0) @binding(AUTO) var…`. `webgpu/engine/programs.js` numbers them and makes the layout from the same lines. A program keeps only the functions, the constants and the bindings that its entry reaches, so a chunk may declare all that somebody needs.
- **Chunks are joined in JavaScript** (`NUMBERS + NOISE + SCENE + …` where the program is made), not by `prepend`: the shaders of `webgpu/manifest.json` have only `name`, `file` and `about`. The rules for a template literal hold as below; the one with `"template": true` is `webgpu/shaders/common/header.wgsl`.
- **Numbers come in two structures** (`webgpu/engine/numbers.js`): `sea`, written once per frame by JavaScript, and `cam`, counted on the card by `scene/camera.wgsl`. A field is described there once, its text for WGSL and its place come from that. The buffer keeps the last value of a field that is not set.
- What every pass knows by one name, the textures and samplers of the frame, stands in `gpuThings`; a pass names only what it reads otherwise and what it writes.
- **A variant is an `override` constant** (`constants` of `gpuRender`; `gpuRenderBoth` for the light of the lamps, `LAMPS`), not a uniform and not a change of the text.
- A format that a compute shader writes is named by its use (`FOAM_STORE`, `RIP_STORE`, …): `STORES` puts the format there that the card can write. Mips are made by `gpuMips`; its program is asked for at load, `gpuMipsFor(format)`.
- **The water is fullest beside the spline of the ripples** (`ripLayer`, `scene/watersurface.wgsl`): what waits there sets the registers of the whole shader, 64 for the open sea, the floor and the view from below, 72 with things, 96 with lamps. What can be added up is added before it (the slopes with the drop of the leaning top),
  what can be counted later is counted after it (the determinant, `V`), small numbers wait in halves (`gTwo`, `gMass`, `gNode`), the place of the point as its depth (`gDepth`). Do not free a register by a second fetch: on memory shared with the system it costs more than it gives.
- **A compiler keeps what it recognises**: the same sum at the start and at the end of a shader is counted once and waits all the way. Whoever needs the pixel late in the water takes `pixelAnew` (`common/header.wgsl`), which adds a 0 that the compiler cannot foresee.
- **A compute call gets its size from JavaScript, not from a buffer.** Chrome checks every `dispatchWorkgroupsIndirect` by a compute call of its own, ~0.08 ms of the processor for each; a call of a fixed size costs ~0.005 ms. A pass whose amount only the card knows gets as many lanes as are worth it, and each lane goes through the list with that step:
  `for (var i = from + g.x; i < to; i += LANES)` (`mainSplit`, `scene/split.wgsl`). Indirect sizes are left only where a frame has a few of them (`CALL.nodes`, `CALL.cells`, `CALL.line`). Indirect draws are not dear: Chrome checks those of a pass together while their numbers lie in one buffer.
- The row 0 of the frame and of the maps is the lowest one, as in GLSL; the last pass turns the frame over (`scene/aa.wgsl`). The depth goes from 0 to 1. `%` takes the sign of its left side: use `mod1`, `mod2`, `mod3`.
- The check for uniform control flow of derivatives is switched off for the shaders that draw, because pixels leave them early: the compiler does not warn, the rule on derivatives below has to be kept by hand.

### 5.2. GLSL, and what holds for both

- A shader file becomes a JavaScript template literal. It must not contain a backtick, a
  backslash or `${`. The build stops on any of them. The one exception is
  `webgl/shaders/common/header.glsl`, marked `"template": true`: it reads `FOAM_LOD`, `TONE_OUT`, `FT_N` and `FT_T`
  through `${…}`.
- A shader is assembled from shared chunks listed in its `prepend` entry, in that order. A chunk
  must stand above its user in the manifest.
- Shared helpers live in their own chunks: `common/noise.glsl` (integer hashes, value noise, `fbm`,
  gradient noise and its tile-periodic variant; `fnoiseDL`, noise with its slope from the tile of `scene/noisetile.frag`), `common/complex.glsl` (`cmul`, `imul`),
  `common/random.glsl` (`pcg2d`), `common/cubic.glsl` (B-spline weights), `common/breakfield.glsl` (the breaking
  shift: mask, direction, profile `φ`, large-wave height; water, waterline and probe prepend it). Do not copy them into a
  shader file: a second definition does not compile. `common/scene.glsl` and
  `common/lighting.glsl` call the noise functions, so a shader that prepends either of them must
  prepend `NOISE` before them. `common/waterheight.glsl` needs `CUBIC` before it, `common/spray.glsl` (density of the flying spray) needs
  `PLUME_COMMON`, `common/noticed.glsl` (what the eye notices) needs `TONE`, `common/spots.glsl` (its second half: how motley the water is, the smallest detail) needs `NOTICED`. `common/lamps.glsl` (light of the lamps at a point) needs `BEND` and a declared `uKdT`; it is named in no `prepend`, its place is a mark in the text of the shader (below).
- The simulation is 7 passes over a 768×256 atlas holding the three cascades and a last pass per cascade: a radix-4 Stockham FFT
  (`common/fft.glsl`); the first X pass (`simulation/fft_first.frag`) also applies the time step,
  the middle passes are `simulation/fft.frag`, the last Z pass (`simulation/fft_last.frag`) also
  combines displacement, slopes and Jacobian into 3 colour targets (WebGL2 promises only 4, one pass for all would need 9). The second and the third are layers of two texture arrays: `waveTex` (`RGBA16F`: slopes, λJxx, λJzz; `uWaves` in the shaders) and `heightTex` (`RG16F`: λJxz and the height again; `uHeights`). The water shaders and the spray fog read the height there and not in the
  `RGBA32F` displacement, whose filtered fetch is dear. Do not join the two: the layers of an array have one format, and a fetch of the heights would read twice as much. The X passes draw only the rows with waves (`simRows`, `targets.js`), and the target of the last X pass is cleared first: the Z passes read every row. `N` must be a power of 4
  (`webgl/ocean/simulate.js` checks it at load). `const int N` in `fft.frag`, `fft_last.frag` and
  `common/spectrum.glsl` is written by hand and must match `N` in `common/config.js`. A change to the FFT is checked in numpy against `numpy.fft.ifft2` first,
  then by rendering the page and judging the overall picture (section 7).
- GLSL ES 3.00 rejects a second declaration of the same uniform in one shader. Before declaring a
  uniform in a shader file, check the chunks it prepends: `common/scene.glsl` declares `uTime`,
  `uWindAng`, `uStorm`, `uBottom`, `uMist`, `uSun`, `uOrg`, `uFloorDrop`, `uFloorDepth`, `uFloorLook`, `uFloorMap`, `uFloorMapH`, `uFloorAt`, `uFloorPlaces`, `uFloorHere`,
  `uFloorA` (an array: layer 0 — the tile, layer 1 — the map of heights), `uFloorB`;
  `common/lighting.glsl` declares `uWaves`, `uHeights` (arrays: a layer per cascade), `uL1`, `uUnder`, `uCamDepth`, `uWaterA`,
  `uWaterBp`, `uWaterBw`, `uEdSky`, `uKdT`, `uEdUp`, `uSunE`, `uDiscC`, `uDiscQ`, `uGlareC`, `uWarmC`, `uHaloC`, `uSkyHor`, `uSkyZen`, `uTwiC`, `uTwiD`, `uCloudC`, `uMistC`, `uCloudTex`, `uScatK`, `uHaze`, `uSurfLoss`, `uPlkA`, `uPlkBp`, `uPlkBb`, `uPlkCh`, `uSiltW`, `uSiltK`, `uFloorGround`, `uFloorMean` (and globals: `gFlN` and `gFlAlb`, normal and albedo of the floor by the last `floorColor`, for the light of the lamps; `gSilt`, the silt here less that at the camera); `common/noise.glsl` declares `uNoiseT`, or, where `NOISE_LAYER` is 1, `uRipM` (the tile is then its fifth layer; the noise is read by `noiseAt`, its side is `NOISE_SIDE`), and `uMistT`, the noise in space, for `mistNoise`; `common/plankton.glsl` declares `uDriftPos`, `uPlkRow`, `uPlkQ`, `uPlkG`, `uPlkW`, `uPlkH`, `uPlkSway`, `uPlkSlow`; `common/underwater.glsl` declares
  `uShaft`, `uShaftOn`, `uShaftK`, `uSunTr`, `uBeam`, `uShaftP`; `common/spectrum.glsl` declares
  `uDepth`; `common/waterheight.glsl` declares `uDisp1`, `uDisp2`, `uDisp3`, `uJac`, `uL1`, `uJT`,
  `uBreak`, `uHs`; `common/breakfield.glsl` declares `uHsW`; `common/waterline.glsl` declares `uWaterline`, `uCamF`, `uCamR`, `uCamU`,
  `uNearSurf`; `common/lamps.glsl` declares `uLampN`, `uLampP`, `uLampC`, `uLampG` (the 8 of its arrays is `LAMPS_MAX`, `common/scene/lamps.js`, by hand); `common/spray.glsl` declares `uPlume`;
  `common/mappoints.glsl` declares `uMapT`; `common/soft.glsl` declares `uF`, `uR`, `uU`, `uCam`, `uObjQ`, `uSoftTop`, `uSiltOn`; `common/sand.glsl` declares `uSandT`, `uRubble`, `uSandO`, `uFeet`, `uFeetN`; `common/spots.glsl` declares `uPixAng`, `uRipR`, `uLostK`, `uLostVar`, `uSun`, `uSunB`, `uScatB`; `common/bend.glsl`, `common/noticed.glsl` and `common/thing.glsl` declare none.
- The light of the lamps is a variant of a program, not a uniform, and only for a host with things (`THINGS`, `common/config.js`: `host.things`, or `host.engine`): without them `waterLit` is `null`. While no lamp
  shines the usual programs draw. New light of lamps goes into such a variant, and the pipeline of a new variant is built in the first frame, as those of the others (`F.warm`).
  In the text stands a mark, a `#define` with a name of its own; `webgl/scene/programs.js` switches it on and puts the chunks `BEND` and `LAMPS_COMMON` there:
  - `WATER_LAMPS` (`watersurface.glsl`; the water shaders prepend `BEND` themselves), `FLOOR_LAMPS`, `OBJECT_LAMPS` (`objects.frag`, switched on in `webgl/scene/things.js`; `hostobjects.frag`) and `SNOW_LAMPS` (`snow.vert`, `snow.frag`, switched on in `webgl/scene/underwater.js`)
    give a second program beside the usual one; the map `waterLit` leads from the usual one to it. `SHAFT_LAMPS` (`undershaft.frag`) gives `progShaftLit`.
  - `NODES_LAMPS` (`nodes.frag`), `OBJSEE_LAMPS` (`objsee.frag`) and `LAMPMARK_LAMPS` (`lampmark.frag`) give no second program: these passes count a pixel per node or per object,
    and the light stands in their only one.
- The floor for the picture that the water looks into is a variant too: `FLOOR_PICTURE` (`floor.vert`, `floor.frag`) gives `progGround`, with `BEND` put at its mark.
- Derivatives are undefined inside non-uniform control flow. Call `fwidth`, `dFdx`, `dFdy` and
  `texture()` without an explicit level only at the top level of `main`, or in a function called
  from there. Inside a branch, use `textureLod` and values computed earlier (`fpx` in
  `scene/watersurface.glsl` is the pattern), or `textureGrad` with derivatives taken at the top level
  (`jacLow` in `scene/water.frag`): it selects the same level as `texture()`.
- Detail is switched by pixel footprint, not by distance: each noise octave fades when its feature
  is smaller than about three pixels. New procedural detail follows the same rule, or it shimmers
  far away. A footprint from screen derivatives of an interpolated value is constant over a triangle and jumps at its
  edges, and it changes when the camera turns: do not switch strong detail by it (the foam pattern uses `fpS`, section 6).
- Precision: `highp` by default; `mediump` only where FP16 is shown in numpy to be enough (noise internals: fractions,
  weights and values; sky colour; the GGX lobe, rearranged as `s2 = |N×H|²`). Coordinates, hashes converted to float and
  phases stay `highp`. Some drivers ignore `mediump` (RADV: identical statistics); with radeonsi (Chrome, `--use-angle=gl`) it is 16 bits. Time is saved by
  leaving out whole computations, not by 16 bits, shorter code or fewer fetches of small textures.
- A card reserves its registers for the fullest place of a shader, also for a branch that is never taken. The fewer it needs, the more pixels it holds at once. What needs many values of its own, as the count of the sparkles, does not
  stand where the rest of the shader is at hand: the glints of the lamps are counted after the foam (`lampsOn`, `scene/water.frag`), and before it only what enters the water (`lampsIn`). At the start of the shader they needed 168 registers in
  place of 128, and the water with lamps was 8–14 % slower. `RADV_DEBUG=shaderstats` prints the numbers.
  On WebGL the water takes 80 registers, by day, at night and from below, 96 with lamps, its foam 64 (on WebGPU 64–96, 5.1). They were freed as on WebGPU: the place of the pixel waits as its cell, its shares and its depth and is found again at the end (`gCell`, `gShares`, `gDepth`, `again`, `scene/watermesh.glsl`), and around the
  spline of the ripples stands as little as can be: the drop of the leaning top is added before it, the determinant and the drawn point are found after it (`wavesRest`, `scene/watersurface.glsl`). What waits from the start to the end is packed into one number (`foamAt`, `scene/water.frag`). Its code has 25 KB without the search for reflections, 29 KB with the glow of the plankton; a card of this
  kind keeps 32 KB of code at hand.
- A noise in space is read from a texture that repeats after 64 cells (`mistNoise`, `common/noise.glsl`, `common/noise.wgsl`): the flying spray, the plankton along the rays, the Milky Way. Do not count eight hashes for each value in its place.
- Products of 32-bit integers are slow. The hashes of neighbour cells are found by sums (`glintCount`), and a noise that needs its slope comes from the tile (`floorDetail`, `common/lighting.glsl`), not from three hashed heights.
- What can be integer is integer: hashes (`common/noise.glsl`, neighbour cells by adding the constants), the wave
  phase (frequency rounded to 2π/4096 rad/s, time in ticks of 1/4096 s modulo 2²⁴, drift modulo the tile as a fraction
  × 2²⁴, `fft_first.frag`; `ticksOf` and `driftTicks`, `common/ocean/simulate.js`), the ripple and glint lattices (integer parts computed in JavaScript in
  double: `rippleNumbers`, `uGlintDi`). A float phase or lattice offset loses precision over a long session.
- Values that do not depend on the pixel are computed once per frame in JavaScript (`common/scene/env.js`: sky irradiance
  `uEdSky`, diffuse attenuation `uKdT`, irradiance that entered the water `uEdUp`, light of the sun or the moon `uSunE`, direct beam `uSunB`,
  sky at the horizon `uSkyAnti`, body of average water seen straight down `uLsea`) with copies of the GLSL
  formulas (`zenithJS`, `kdJS`, `lseaJS`, …); the colours of the sky, clouds and haze exist only in JavaScript (`skyState`,
  `common/scene/celestial.js`); those of the clear sky by day come from the scene (`sky.zenith`, `sky.horizon`, `sky.sunset`). A change to the
  GLSL formula changes its copy too; the copies were checked to differ from the shader by at most one 8-bit step.
- Shader text cannot be compiled on this machine outside a browser. Treat every shader edit as
  unverified until the page has rendered (section 7).

### 5.3. What makes a frame cheap

The approaches that have proved themselves, on both kinds of pages. Look for the next saving in this order:

1. **Leave out what nobody sees**, whole passes first: the water out of the frame (6.1, 6.2), the floor and the things under the threshold of the eye, the side of the surface that the eye is not on, the skew of the waves (`WATER_SKEW`).
2. **Count once what is shared**: per frame in JavaScript (`env.js`), per node, on WebGPU per triangle (`mainStay`) and per 4 × 4 pixels (`slow.wgsl`), only where the thing is that smooth.
3. **Leave early.** The test that sends most pixels away stands before the dear part, not after it, as in the pass of the foam.
4. **Give a pixel the simplest program that is right for it**, for a branch that is not taken holds its registers all the same: constants of a variant, not uniforms.
5. **Free registers** at the fullest place (5.1, 5.2): add up before it, count after it, keep the small number from which the large one is found again. Never by a second fetch: the memory is shared with the system.
6. **On WebGPU count the calls too.** The card may stand idle while Chrome still checks them (indirect sizes, 5.1).

How to measure:

- A sum of the times of the passes is not the time of a frame. When a page is slower than its passes say, look at the process of the graphics card in Chrome (its processor time per frame) and at the load of the card: with ~6 ms and 98 % the card is the limit, with 10 ms and 83 % the processor was.
- Pages are compared in a real window with the start view, by turns in one run, on a machine that does nothing else; variants of one shader in one page (6.2). WebGL goes through OpenGL or Vulkan by the settings of the browser, and the same shader may differ: check a result on both.
- A saving counts when the picture is the same to the eye: day, night, storm, under water, the lens in the surface, the wire mode, lamps, and the sliders of the foam at both ends.

## 6. Behaviour that must hold

The rules of 6.2 hold for the picture of all the pages. Names of files and uniforms there are those of WebGL. On WebGPU the same is counted by the twin of the shader; `uName` is there mostly `sea.name` or `cam.name`.

### 6.1. The page on WebGPU

- **What is seen is decided in one place** (`common/noticed.wgsl`, its numbers in `common/noticed.js`; for the processor `common/scene/sight.js`). A shader or a script that draws brings what there is, its light and its way through the water, and takes the answer. No other file has a threshold, a weight or a limit of sight of its own,
  and no copy of a formula of it.
  - A thing is drawn when it differs from what is behind it by more than the eye needs and by more than the water differs by itself (`judge`, `motley`): contrast² of the water = `(SPOT_RIPPLE²·R + SPOT_GLINT²·G²) / √D + SPOT_FOAM²·h·(1 − h)`, `R` the share of the mirror in the brightness of the place, `G` that of the path of the sun or the moon, `D` the
    size of the spot on the water in metres, `h` the share of the foam. The wind is not in it: it is in `R` and `G`. The numbers are fitted to frames without things, at winds of 3–100 m/s, by day, at night, over deep water and light sand: a change is compared with frames in the same way, never made by eye.
  - `scene/objsee.wgsl` takes the light and the water at the middle of what is seen of a thing, not at its top, or the red promises a tint that nobody sees; without the foot in the sand; and with the blur of the picture that the water looks into (`objMeet`): it is alike across and up, so a far rock a few pixels high is lost in it.
  - `thingSides` (`common/objects/solidset.js`, for both kinds) counts what is seen of a form from each side, the nearest triangles alone: by the areas of all the triangles a rock with its colonies fills its whole box.
  - The smallest detail is looked for only for what is drawn.
- **The floor in the picture for the water is made only when somebody needs it**: a node that notices it (`scene/floorseen.wgsl`) or a thing drawn through the water (`mainAsked`, `scene/objsee.wgsl`) sets `floorAsked`, and `mainBase` of `scene/floorsplit.wgsl` makes no triangles without it, except with the lens in the surface. Both have to run before
  `floorFind`. For an eye in the water the floor goes as far as it is noticed against the water (`sightGround`), or, while a lamp is near, to the end of the range of sight.
- **What hangs on the height of the water is counted on the card, after the waves of the frame.** `scene/camera.wgsl` finds the eye, the boat, the side of the surface and the mesh. In JavaScript the eye is known only without the waves. `told` (`webgpu/scene/frame.js`) comes some frames late: only what
  changes slowly may go by it, never the place of anything that is drawn.
- **Both sides of the surface are asked for, the card draws one.** `scene/camera.wgsl` writes the numbers of the indirect calls (`drawArgs`): 0 for the passes of the other side. JavaScript leaves out only what no wave could bring (`mayWet`, `mayDry`).
  - Both begin with one function, `surfaceHere` (`scene/watersurface.wgsl`): the point, its waves and ripples, the roughness, what the nodes know.
  - The water seen from the air leaves out the skew of the waves, λJxz (`WATER_SKEW`), where `slowT` does not have it ready: nobody sees that. The foam, the bubbles and the view from below keep it, for the foam lays its pattern by it.
- **While the water is not in the frame, nothing is counted for it.** Two estimates from above say so, and with the eye between the highest crest and the lowest trough both count the water as seen:
  - `surfaceMaySee` (`webgpu/scene/seen.js`), in JavaScript, before anything is asked for: the ripples and the mesh of the surface. There the eye is known without the waves, so the margin is wider, and on the boat the water always counts as seen. A new pass that only the water needs asks it.
  - `waterSeen` (`scene/camera.wgsl`), on the card: it writes 0 into the numbers of the passes that are indirect anyway (`drawArgs`).
  - The waves, the foam and the plumes go on: they gather with time. So does the spectrum of the ripples: it is made when the wind changes, seen or not (`rippleSpectrum`).
- **First what is seen, then its light.** `fsPlace` of the floor and of the things writes the depth, the light comes later with the test `equal`. Both have to leave out the same pixels: `fsPlace` calls `ownLook` for its `discard`, or holes stay where the light was not drawn.
- **The surface of the water is not the mesh of 6.2** (`scene/split.wgsl`, `splitRun` in `webgpu/scene/frame.js`): triangles with their corners on the lattice of the coarse cascade, halved every frame, two levels in a call, in a list of `TRIS_MOST`. The nodes by the screen (`scene/nodes.wgsl`, `scene/cells.wgsl`) are left
  for what changes slowly: the haze, the lamps, the floor and the things looked for in the water; a triangle knows its place among them (`node` of `TriReady`). They are not drawn, so they read the waves by the filter of the card.
  - What is the same for all the pixels of a triangle is counted once, by `mainStay`, into `waterReady` (`TriReady`, `common/header.wgsl`), and `fromMesh` (`scene/watermesh.wgsl`) only adds it up. The number of a triangle in `placeT` is that among those that stay, in the order of `waterSeen`. The weights of its corners are counted from the ray to its middle:
    by its sides, long and narrow as it is far away, 32 bits are too few. `TRIS_STAY` (`frame.js`) follows from the number of the first triangles, `SPLIT_AROUND`: change them together.
  - `worth` judges the middle of a side by its own place and length alone, never by the triangle that asks: both neighbours have to get the same answer. It has to fall with every halving: whatever is put into it is the most over the disc `SPLIT_DISC`, taken at the nearest point of it, or a hole opens beside a triangle that stopped a step earlier.
  - The place of a corner in the waves (`surfaceAt`) depends on its rest point and the camera, not on the size of the triangle. `SPLIT_STEPS` is one more than the halvings from `SPLIT_BASE` to the smallest triangle, or the smallest are not drawn and a hole opens at the lens.
  - A call (`mainSplit`) has a fixed size, `SPLIT_LANES`, 64 times the number of its groups in `splitRun`: change them together (for the floor `BITS_LANES` and `floorFind`). It halves a triangle twice, `SPLIT_DEEPER` (`divide`, `cut`); `SPLIT_STEPS` and `BITS_STEPS` are divided by it and must stay its multiples. It is a constant of the loop
    and not of `divide`: another depth needs another `divide`. Four halvings, with a list of what is left in each lane, made both meshes together 1.2 ms slower.
  - What is still to be divided goes to the end of the list, for the next call. A triangle that is done after the first of the two halvings goes to the end of the buffer, from the last place downwards (`count[5]`, for the floor `count[4]`): among the others the next call would divide it again. The two ends must not meet, `cut` keeps 4096 places between them.
  - `SPLIT_MISS` is an estimate from above, about ten times what is really missed; at twice its value the troughs flicker, seen from the boat. A crest that falls over is twice as exact (`SPLIT_CREST`), the ridge of a large wave one and a half times (`SPLIT_RIDGE`). When the list is nearly full, judged by twice the triangles that stayed, the mesh of the next frames gets less exact by itself (`count[4]`). A change is checked in numpy for holes and jumps on running waves, and in the wire mode.
- **The floor has a mesh of the same kind** (`scene/floorsplit.wgsl`, `floorFind` in `webgpu/scene/floor.js`; what both have in common is `common/halving.wgsl`), on a lattice of the world of 1/32 m, one for each of its two views. How strongly the ground bends, `floorField`, is made with the textures of the floor: whoever changes the relief
  or the way `floorGround` puts it together changes `mainField` and `worth` too, or the mesh misses what is new.
- **Four by four only for what is smooth** (`scene/slow.wgsl`): slopes of the first two cascades, gusts, water masses. Never the place of the water or the edge of the foam. It gives way to the count of the pixel itself where the waves become short on the screen (`SLOW_LONG`, `SLOW_SHORT`).
- **A triangle of the water goes to the simplest program that shows all of it** (`WATER_KINDS`): each program does all that the ones before it do. The marks of `scene/cells.wgsl` are estimates from above, and a triangle takes those of all the cells under it: marked too low, it shows its edge. The kind is written as a depth, and the programs draw with the test `equal`.
- **The frame holds linear brightness.** The tone curve stands only in the last pass (`scene/aa.wgsl`); nothing before it may write colours of the screen.
  - Its numbers have only 6, 6 and 5 bits for the fraction, steps of 1.6 % and 3 %. Whatever is drawn opaque into it ends with `frameStep(tone(…), pixel)` (`common/tone.wgsl`, `common/tone.glsl` for an engine): the colour is rounded to a step by chance, up or down, or the gradients get bands and the frame gets darker, for a card may cut the rest off.
- **The wire mode draws the triangles that this frame would show** (`wireDraw`, `webgpu/scene/frame.js`; `scene/wire.wgsl`): the same triangles, pieces and levels of detail, straight, without refraction; what lies in the water is taken for an eye in the air from the lists of the picture for the water. A material
  that moves its vertices is drawn by the same `cornerAt`. Its programs are made when it is first switched on (`gpuLater`).
- The host does not set `engine`. A thing that sways or has a skin brings `ownMove` and `ownLook` (`scene/objplain.wgsl`; in GLSL `scene/objplain.glsl`).
- A body that floats has its physics in WGSL (`bodies.wgsl`, `src/objects/buoy/physics.wgsl`) and for the pages on WebGL in JavaScript (`buoyphysics.js`), where its constants stand. The two do not have to agree to the millimetre.

### 6.2. The sea

- **The whole world is simulated, only the visible part is drawn.** Waves, foam, the spray field
  and the boat probe run on the full cascades. The water mesh is laid by the screen
  (`common/scene/radial.js`): `radFootprint` fits it to the view every frame. Do
  not add a world-fixed water mesh or draw water outside the footprint.
- **Shaders get local coordinates, the world stays in JavaScript.** `world` (`common/scene/world.js`) holds the place of the camera in double precision and an origin
  `ox, oz` that follows it by whole `L1`; the eye, the mesh and every world point in a shader are minus this origin. What closes over `L1` (cascades, Jacobian, foam, bubbles, breaking
  mask, plumes) takes the local point. What does not must take the origin back in, or it jumps when the origin moves: `p + uOrg` (floor, strands of the
  spray), `p − uDriftPos` (plankton, water masses; the drift is already minus the origin), the shifts `uGust`, `uPlkRow`, or an integer part computed in double (ripples, glints).
  A new pattern in world coordinates chooses one of these. The foam pattern alone takes `uPatPos`: its details are millimetres, so its zero moves to the camera
  beyond `PAT_FAR` = 2048 m, and the pattern changes in one frame. A direction that depends on the wind is summed at the camera (`worldShift`), not around zero.
- **Keys and the stick belong to the camera.** `moveWish` (`page/controls.js`) gives the velocity, `worldMove` smooths it. The arrows move the camera also when a slider has the
  focus: left to the slider, they seem broken after any touch of the settings. The readbacks (water above the camera, floor under it) are asked `PROBE_LEAD` ahead of the movement.
- **The mesh slides with the camera, so near-camera vertex fetches must be exact.** In
  `scene/nodes.frag`, where the mip level is below 1, displacement is read with `texelFetch` and
  weights computed in the shader, all cascades with a cubic B-spline: the code does not
  rely on the precision of hardware filter weights, and the shortest waves of the third cascade
  (about two texels long) do not pulse in place. From 1 m, 1 mm of surface movement is about one
  pixel. The spline smooths: `timePack` (`fft_first.frag`) divides the spectrum of the displacement by what it keeps of each wave, and it goes exactly through the texels. Whoever needs the exact
  height near the camera reads it with the same spline (`dispAt`, `common/waterheight.glsl`). The slopes and the Jacobian have no such correction.
- **Far away the displacement is smoothed more than the cells need.** `FAR_SOFT` (`nodes.frag`): by R² / h, h the height of the camera. Small crests in their full height would stand one before another and
  give hard edges 1–2 pixels high. The slopes keep the level of the cell. In a high sea the smoothing stops at 1/16 of the length of the main wave (`uFarWave`): the large waves keep their height, or the horizon of a storm is flat.
- **A node of a far row stands as high as the highest crest inside its row.** Such a row is hundreds of metres deep, and the crests between two rows would be lost. `farTop` (`nodes.frag`) takes the largest angle over samples 1/10 of the main wave apart, the last row up to 12 km. Only the
  height of the node changes, never its place or its rest point: the highest of heights that move smoothly moves smoothly too, but a node that went over to another crest would jump, and the texture with it. `farKeep` (`common/scene/frame.js`) brings this in at `Hs` of 2.5–6 m (by eye); for a camera
  under the water it is off. A change is checked by the topmost pixel of the water in each column (`uPlace`), frame by frame with the camera moving.
- **The underwater view is the same water seen from the other side.** `underFog` (`common/underwater.glsl`) uses the same
  attenuation (`waterCt`) and the same reflectance of the water (`waterRrs`) as the view of the floor from above
  (`scene/water.frag`), and in both the light of the body adds up with `c − Kd·d.y`; keep them equal, or the floor looks darker from below than from above.
- **Under water nothing is drawn beyond the range of sight.** `underRange` (`common/scene/sight.js`) sets the far plane where a thousandth of the light is left; the sky pass paints
  the body in place of what is cut, so `underBody` and `underFog` must agree there. The passes of `underwater.js` run only with the camera at or under the water.
- **The surface from below blurs by the scattering of the water** plus a term by eye for the clear seas: `sharp = imageKeep(b_p, dist, KEEP_PATTERN)·exp(−(dist/25)²)` of the picture is the full normal with the
  slopes hidden in the pixel (`varU`; one facet per pixel gives white dots far away), the rest the large waves with the lost
  slopes as roughness. `skyThrough` (`waterbelow.frag`, `waterbelow.wgsl`) reads the sky once, by the mean of the facets that let it through, and takes their share from a formula fitted to the integral over the slopes: eight facets, each with its own reading, gave twice the error. Its twins are changed together.
  Sky and sun take one mean slope and one variance (`nM`, `vM`): with a sharp
  normal of its own the sun strews the horizon with white pixels. `imageKeep` (`common/lighting.glsl`) is the contrast that a pattern of the given size keeps behind scattering water. It is for these waves and for the veins of light
  on what is seen from the air (`underLit`); the outlines of things are softened by passes of their own (below).
- **Solid things are never transparent.** The floor, corals, rocks and buoys are drawn as they are and only hazed by the water before them, by the law of all that is around them (`underFog`, `waterCt`). Never mix into them what is
  behind them: they turn into ghosts. The floor seen from the water passes from its pattern into its mean colour little by little, where the water has left 3 to 1 % of it
  (`even`, `scene/floor.frag`): a hard threshold draws a line across the ground. The light of the lamps on the floor is added after that and is counted to the end of the range.
- **What is far in the water loses its outlines, and only from the water** (`webgl/scene/soften.js`, `common/soft.glsl`). Four passes after all that is solid, before the spray and the particles, spread the light that was scattered forward around its place,
  by the way behind each pixel. Only what differs from the water itself is spread: so a far rock gets soft edges and stays solid, and a near one gives nothing to the far one beside it. What the water blurs is drawn coarser too, with fewer triangles (`softCoarse`)
  and from coarser textures (`soft.rate`, `webgl/api.js`). The surface from below has a blur of its own and takes no part. On WebGPU there are three passes: the share of the light that is spread is counted where it is laid (`scene/softlay.wgsl`).
  - The light of the water itself and its murk are found once for four pixels (`softBody`, `softMurk`, `scene/softsmall.frag`); for silt over a map of heights they ask only when the waves raise it somewhere (`uSiltOn`, `siltRises`, `webgl/scene/render.js`).
- **One rule of the eye decides what is seen in the water, in every sea, for the floor and for things alike.** A difference is noticed when it is 1 % of the luminance and changes the screen by 2/255, or when it is another tint:
  8 % of one colour and 2/255 of it (the numbers stand in `common/noticed.js` for all the pages; `leastOver`, `stepOver` and `tintOver` of `common/noticed.glsl`, `common/noticed.wgsl` and `common/scene/sight.js` are copies, change them together). Do not add a limit by depth, by the name of a sea or of a floor.
  - `common/scene/sight.js` counts by it on the processor how far the floor is seen in the mean water of the frame: its pattern, its even tone, its tint. A limit is `{ B, c, K, z }`: along a ray with the vertical part `y` it is
    seen until `s = B / (c + K·|y|)` metres, straight down to `z`.
  - `scene/nodes.frag` carries the limits to its place: the water there, the reflection, the haze, the spray, the light of the lamps. `oDown.z` says whether the floor is seen: 0 no, 1 yes, between them it fades away; −1 the node is seen from the
    water. `scene/water.frag` goes by it: at 0 the floor is not looked for.
  - `scene/objsee.frag` judges the things by the same rule, besides by their size in pixels. It is the twin of `scene/objsee.wgsl`, and `common/noticed.glsl` with `common/spots.glsl` are that of `common/noticed.wgsl`: change them together (6.1, `judge`, `motley`). It draws a point per thing, into the texel of its number, and leads the answer there from the last one. It also finds the smallest detail of each that is noticed there (`detailOf`; for an eye in the air `detailAir`, with the angle at which the ray meets the water and the waves shorter
    than the detail): by it the level of detail is chosen, and the finest one of all sets how coarse the textures are read (`throughCoarse`, `webgl/scene/objects.js`). Through the water the finest levels are not used at all. A thing near the threshold is drawn smaller, down to 0.4 of its size, and then not at all (`drawnAs`, `scene/objects.vert`).
  - **The card has the last word, in the same frame.** JavaScript gets the answers 1–3 frames late. By them it only makes the lists of the calls, with a margin: from `SEEN_LEAST` = 0.8 of the threshold on, and by a frame a quarter wider on each side (`inFrame`, `scene/objsee.frag`; 1.05 on WebGPU, where the lists are made on the card). Without the wider frame
    rocks come a frame late when the camera turns. What of the lists is drawn, and how large, `scene/objects.vert` takes from the answer of this frame. Only what an engine draws with its own materials has no such last word (`miss`).
  - `scene/objmarks.vert` lays a rectangle for each noticed thing into a small picture of the wider view, as much wider as the waves throw the rays aside, `scene/nodemarks.frag` takes from it for each node where along its two rays a thing may be met, and the water shader looks for reflections only there; a refracted ray looks into the picture wherever the
    floor or a thing is noticed. The step at the last row of nodes is tens of kilometres: it counts as half the distance at most, or the marks of near rocks reach the horizon and draw a dark strip there. So it is in `scene/objmarks.wgsl`.
  - The limits follow the law by which the picture is drawn. By another law a thing vanishes while it is still seen, or is counted for nothing.
  - The path of the sun or the moon hides what is under it only where it is dense, where a pixel covers more than 5–40 cm of water (`pathDense`): nearer the eye sees between the sparkles.
- **A thing is judged by the colours of its six sides, roughly on purpose.** `thingSides` (`common/objects/solidset.js`) finds the mean colour of each and how much of its box it fills, once per form; for an object with a material of three.js `SideCubes` (`webgl/three/cube.js`) draws it onto six pictures of 32².
  `sideLight` (`common/scene/frame.js`) gives the light of each side, `scene/objsee.frag` compares the sides that the eye sees with what is behind them.
- **What cannot be noticed is dropped before the graphics card is asked.** `objectNear` (`webgl/scene/objects.js`) asks of a box, of a whole cell of rocks first: is it within the end of the picture (`RAD_RMAX`, from the water the range of
  sight), in the frame of the wider camera, a pixel large at least, and, if it lies under the water, may it be noticed there at all. For an eye in the air a table of 14 distances (`sieve`) holds the depths, counted anew only when
  something in it has changed by 2 %. It is asked for every object in every frame: comparisons of squares only, no arrays, no roots but one.
  - The estimate is from above: the lightest thing in the clearest water at half the threshold (`SIGHT_SIEVE`), but `Kd` is that of the mean water, as in the picture. It must never drop what the card would find noticeable.
  - What the light of a lamp may reach stays. Of what glows and of the lens of a lamp (`keep`) only the camera is asked.
  - The floor as a whole is dropped by `floorLost` (`common/scene/sight.js`): then the passes of the frame look for no floor, as if there were none.
  - An object that the card has found below half the threshold is left out for 10–14 frames (`objectRests`), but not on pause and not when the camera jumps.
- **While no water is in the frame, nothing is counted that only the water shows** (`waterSeen`, `webgl/scene/render.js`; `F.sees`): the ripples, the nodes, the mesh and the foam of the frame, the reflections, the picture of the floor and the things. What gathers with time or
  is read elsewhere goes on: the waves, the foam and the spray of the sea. A new pass for the water asks `F.sees`. What is only read back late is asked for before: `SEES_AHEAD`; and an answer given without water says nothing of what is seen through it (`water` of `seeAsked`, `webgl/scene/objects.js`).
- **The floor and the things under the water stand in one picture for an eye in the air** (`webgl/scene/ground.js`). They are drawn as geometry, at places bent as by flat water (`oceanBend`, `common/bend.glsl`), by a camera with a wider view, into one texture with one depth: colour lit as in the air and 1 / distance.
  The water shader takes the point that its ray, turned by the waves, meets (`objMeet`, `watersurface.glsl`) and adds the rest by one law for the floor and for the things: the light left at that depth, the veins, the haze.
  - The floor comes after the things, so what they hide of it costs nothing. The foot of a rock goes 2 m into the sand and is hidden by it.
  - The sides are multiples of 128 pixels, 0.3 of the frame at a height of 1620 pixels and more, 0.5 at 800 and less (`pictureSize`). The waves tear the image more finely than a finer picture would show.
  - The distance that `objMeet` finds is sure only when it says so (`gHit` 0). At a ledge and beyond the edge of the picture it is a guess, at a low angle wrong by tens of metres: far sand then comes up to the surface and shines. There the way to the floor is taken from the nodes (`len`, `water.frag`).
  - The floor in it is drawn no farther than anything of it may be noticed (`groundMesh`), 400 m at most; beyond is its mean colour (`floorColorFar`), into which it passes from 150 m on. It is counted `lite`: with the finest relief it is a twelfth darker on the mean than the rest.
  - In the wire mode and from the water there is no such picture: there the floor and the things are seen straight.
- **The shafts are a ratio, not a colour.** `scene/undershaft.frag` writes beam light (R) and plankton along the ray to their means; floor, water, sky and particles
  multiply their own light by it (`underInit`), so they meet without seams. The mean must stay 1. The plankton stands there up to three distances (GBA, `MURK`: 6, 18, 45 m), and each thing takes that of its own distance (`murkTo`): one mean for the whole ray
  colours near rocks by a cloud far behind them, with an edge that moves with the camera. The blur of the outlines alone goes by the whole ray (`soft.glsl`). Their strength
  comes from the light (`uBeam`, `common/scene/env.js`: height, clouds), the slider only scales it.
- **Water in the light of a lamp glows, and nothing else does.** For a camera in the water `lampGlow` (`scene/undershaft.frag`) sums along the view ray the light of a lamp that the particles scatter to the eye, whether the lamp is in the
  water or over it; `scene/shaftcomp.frag` adds it to the frame, after the particles. Nothing is drawn around the lamp itself, nothing glows in the air, and a lamp in the water has no rays.
  - Rays are only what the waves gather of the light of a lamp over the water: by a map of the same kind as that of the sun (`waveFocus`, `scene/sunmap.frag`) around the eye, no wider than the range of sight. They only shift the light: over a flat
    sea, and with the slider of the shafts at −1, the even glow stays.
  - Light that was scattered is scattered again, and the sum counts it anew: so it is divided by `1 + LAMP_AGAIN·b·way`, fitted to a Monte Carlo.
  - Before a solid thing only the glow of the water before it counts, and none where the lamp is behind the thing (`lampBefore`, `scene/shaftcomp.frag`): else the lamp shines through it.
  - `raysOf` (`common/scene/lamps.js`) keeps only the lamps whose glow is noticed: in the brightest ray of the frame 1 % of the luminance of the darkest water at this depth and 2/255 on the screen (`addedTimes`, `common/scene/sight.js`). So a weak lamp costs nothing. The power of a lamp
    fades to 0 at that threshold, or its glow would jump. The range of the lamp (below) does not count here: it is that of a matte surface. `glowAlong`, `GLOW_LENS`, `GLOW_AGAIN` and `GLOW_STEPS` there are copies of `lampGlow` and its
    constants: change them together.
- **The water has a shader for each side it is seen from.** `scene/water.frag` is the view from the air, `scene/waterbelow.frag` the view from the water. What both need stands in `scene/watersurface.glsl`, prepended to both: the rest point,
  the normal and the roughness of a pixel (`restAt`, `wavesAt`, `roughAt`, called in this order), the glints, the lamps, the objects along a ray, the glow of the plankton. Do not put into it what one side alone counts. A change of it is looked at
  from both sides and with the lens half in the water.
  - With the lens in the surface (`nearSurf`) both draw, each the pixels whose rays start on its side. Both ask `pixelStartsUnder` (`common/waterline.glsl`): with a rule of its own in each a pixel of the line is drawn twice or not at all. The
    light pass of the mesh then leaves out the pixels of the other side (`PLACE_NEAR`, `scene/waterplace.frag`).
  - The view from the air goes over the screen in two programs, `progWater` and `progWaterGlow`, without and with the night glow of the plankton (`WATER_GLOW`): behind a uniform it holds its registers also while switched off. New optional code
    of that size goes behind the constant too. In the same way the search for reflected objects stands behind a constant (`WATER_OBJECTS`): a host without things does not have it, and with them only the cells where some reflection may be are drawn by the program that has it, all others by `progWaterBare`. The view from the water, `progWaterBelow`, goes by the triangles, one program for the day and the night: what is
    not needed is skipped by the uniforms.
  - `scene/waterwire.frag` colours the mesh in the wire mode.
  - Measure variants in one page on the same frames, by turns: separate runs differ by 0.3–0.5 ms. For a host with things each of the three programs has a second one with the light of the lamps (`waterLit`, section 5). From the water and
    with the lens in the surface it stands in place of the usual one while the light of a lamp may be seen; from the air both draw, each its own cells (the marks of the lamps, below). A change is looked at with a lamp shining too.
- **From above each pixel of the water is counted once.** `waterOnScreen` (`render.js`): `scene/waternodes.frag` puts the nodes into one texture, `scene/waterplace.frag` draws the mesh and
  writes column, row and triangle of the pixel, then `water.frag` goes over the screen (`fromMesh`, `scene/watermesh.glsl`). They are two whole numbers of 16 bits (`RG16UI`): the column takes 12 bits of the first, its other 4 are the flags, the row is the second, with the mark of the foam in bit 14 (`foamAt`, `waterplace.vert`: only marked cells look for foam). By triangles a card also counts the points of its quads of 2 × 2 outside each triangle. Over the screen the derivatives over the edge of a crest
  belong to another wave: the step of the rest point to the next pixel is computed in the triangle of the pixel (`gStep`), and `dFdx`, `dFdy` of the normal are replaced where the step does not agree (`gEx`, `gEy`). Do not take
  screen derivatives of anything else that changes from wave to wave.
- **The foam has a program of its own, and the water only mixes it in.** Before the water `scene/waterfoam.frag` goes over the screen and lays the foam as it is, without its light, into 32 bits a pixel (`R32UI`; the bits are listed in its head, `foamCover` and `foamMass` in `water.frag` read them: change them together).
  - A pixel without foam and without a breaking crest leaves there before the waves are counted: by a coarse level of the foam field and of the breaking mask first, then by the exact density. A test that comes after `wavesAt` makes the pass twice as dear in a storm.
  - The foam is drawn without the ripples (`wavesAt(…, false)`). The water shifts it by theirs, to another pixel (`foamStep`), and squeezes its density before it is decided where the foam is white (`foamCover`): the net of thin threads comes from that. Squeezed after the threshold, the foam loses it.
  - Under foam that hides more than 0.997 of the water (`hid`) nothing is counted but the waves and the ripples: no reflection of the sky, no floor, no sparkles, no bubbles.
  - The haze over the foam is read from the foam field itself, not from this texture. Do not put the white water into it: before the crests of a storm it gives a grey toothed band.
  - A change of the foam is compared from above, from the side and near by, at 12, 30, 50 and 100 m/s, and with the camera over the water.
- **The glow of the plankton follows shear, not foam.** `bioGlow` (`watersurface.glsl`): the spilling crest (breaking mask), a flash that fades in ~0.5 s and a dim trail of ~1.5 s, blurred by depth, and
  sparks in the skin of the water by the wind stress (`bioSparks`, `uBioS`). Flash and trail are powers of the foam and bubble fields (`uBioT`; `waterLook`, `common/scene/frame.js`) that cancel the foam decay: the cells spend their light at
  once, so the glow must not last as long as the foam. Do not tie it to the foam coverage; foam only hides half of it. The sparks have three layers, the rarer the brighter and the farther seen, and a faint shimmer beyond:
  one layer alone ends in a ring around the camera. Under water (`snow.vert`, `bioPoints`) the number of flashes follows the wind, their light falls with the distance; calm water is almost dark.
- **The night glow belongs to the sea.** `life.glow` and `life.sparks` of its scene: cells/ml of 6·10⁸ photons each and the share of the light in large sparks; right by the order of magnitude only, Pacific and Surin are estimates. The slider is
  logarithmic (`glowCells`, `glowPos`, `controls.js`). The number of large organisms sets how many sparks there are, not how bright one is. The brightness goes with the power 0.45, as the night of the page is compressed
  (`env.js`); the colour goes through the water of the sea (`bioC`, `bioD`).
- **Plankton adds to the properties of the water, not to its colour.** `planktonIOP` (`seas.js`) gives a, b_p, b_b at the mean density, `gPlk` is the density here to the mean
  (`plkField`, mean 1: `PLK_VAR` is the variance of the noise tile). For the view from the air it is counted at the nodes (`scene/waternodes.frag`) and
  interpolated: its clouds are far larger than a cell. The gusts (`gustK`) are not: from a height the difference is seen. The per-frame constants (`uKdT`, `uLsea`) are for the mean.
- **Water optics come from measured inherent optical properties, one model for every view.** The scene
  picks a Jerlov type (`water.type`; `JERLOV`, `common/ocean/seas.js`): absorption a and scattering b at 600/550/450 nm from
  Solonenko and Mobley 2015 (tables 4–6); b of type I is the scattering of sea water itself (b_w), the
  rest is particle scattering b_p; backscatter fraction 0.5 for water, 0.0183 for particles, particle
  mean cosine 0.924 (Petzold). `common/lighting.glsl` derives everything from these: image attenuation
  `waterCt = a + b_w + b_p·(1 − 0.924)`, `waterKd` by Lee et al. 2005/2013 (it already contains the sun
  angle: do not divide the path by the refracted sun direction again), below-surface reflectance
  `waterRrs = 0.089·u + 0.125·u²` (QAA), one radiance by view direction `waterRad`: down `r_rs·E`,
  toward the horizon more by the factor `h` (1.45 times for water itself, up to 4 times for particles; fitted to a Monte Carlo
  of the scattering in numpy, types I–III, within ~25 %), above the horizon up to `E/π` by `v.y^2.5` (fitted by eye). Do not mix
  `E/π` in below the horizon: steep slopes of clear water get a grey veil. The water seen from above is `waterLinf`:
  `waterRad` divided by n² = 1.7689 and by `1 − 1.7·r_rs` on the way out (`R_rs = 0.52·r_rs/(1 − 1.7·r_rs)`).
  Every radiance is in the same unit: water `waterRad`, floor `albedo·E/π`, both divided by n² when seen from above (measured albedos of
  Maritorena, Morel, Gentili 1994; mud and living coral are estimates). Image and in-scattered light
  mix as `L·exp(−c·d) + L_water·(1 − exp(−(c − Kd·d.y)·d))`, `d.y` the vertical part of the ray, for the floor path and
  `underFog`, so water turns opaque gradually with the path. The body is lit by the irradiance of a
  horizontal plane, not by the facet's `N·S`: `r_rs` is defined against horizontal irradiance, and `N·S`
  shades the water like a matte object. The slider «Прозрачность» is the Secchi depth (Lee et al. 2015,
  at 30° sun): pure water (absorption of Pope and Fry 1997, scattering b_w) stays fixed, and
  `clarityK` in `seas.js` scales only the impurities of the type (`a − a_w` and b_p) until the Secchi
  depth matches; do not scale the water itself, or the colour never changes. The Secchi depth is that of the water with the plankton of the scene in it (`life.chl`, `life.chalk`; `water.holds`, set by `sceneOf`): the impurities are what
  is left, or the plankton would count twice. Its default is `water.secchi` of the scene (measured or taken from the measured chlorophyll, see its `sources`), or, where that is 0, the
  value computed for the type. «Взвесь» multiplies the scattering of the impurities, not of the plankton and the silt. In the red `RED_MORE` = 0.09 1/m stands on top of the absorption at 600 nm: the eye sees red by 600–700 nm, where water
  absorbs more. «Муть от волн» (`siltWaves`, `siltAt`, `seas.js`, only with the floor on) adds particle scattering on top when linear waves
  move the water at the floor faster than 0.25 m/s (sand) or 0.12 m/s (mud); thresholds and amount are chosen by eye and stand with the floor (`silt` of its `look`). It goes by the depth of the ground: the constants of the frame hold that at the
  camera, and over a map of heights a pass that knows its ground takes that of its place (`gSilt`, set by `siltPlace`, a copy of `siltAt`: change them together). «Свет в толще» multiplies the
  sun light entering the water. Surface foam (Monahan coverage × albedo 0.5, `uSurfLoss`) reduces the
  light entering. A change to these numbers is checked against the cited tables, not by eye.
- **One light source, two quantities, each used everywhere it applies.** `uSun` is the direction of the light: the sun down to −5° of
  elevation, below that the moon (`skyState`, `common/scene/celestial.js`). The direct light of both is zero at the change; anything that depends on the
  direction must fade with `uSunW` or `uSunE`, or it jumps there. `uSunB` is the direct beam, the glint: dimmed by clouds
  (to 0 under overcast); the disc is dimmed by the
  clouds the same way (`uDiscQ.z`). `uSunE` (with the part clouds scatter) lights the water body, foam, floor and spray. The sun disc is removed
  from the sky reflection (`skySun` has no disc, `addSun` puts it on), or it would be counted twice. The water never calls `skySun`: it reads the
  sky map of the frame (`skyAt`, `scene/skymap.frag`; A is `cloudA`), whose mapping is linear in √y at the horizon — a plain one blurs the horizon gradient. WebGL2 promises 16 samplers: the water fragment shader over the screen has 11, 12 with the search for reflections, `scene/nodes.frag` 13. A new texture had better be a channel, a panel or a layer of another one. The moon disc and the stars are drawn only in `scene/sky.frag`.
- **The discs look as the eye sees them, not as measured.** `discShape` (`celestial.js`): 1.7 times the real 0.53° high in the sky, 1.5 times more at the
  horizon (the moon illusion, on purpose), flattened by refraction up to 1/7. `addSun` (`common/lighting.glsl`) adds the disc to the sky: drawn in place
  of the sky, a low sun comes out darker than the sky beside it and looks like an orange stuck on. So that it neither turns white nor drowns, the sky and the glow dim while the sun is low (`low`, `skyState`):
  after a change check that the disc is brighter than the sky beside it in every channel. Around it are the glare, a golden sky at sunset (`uWarmC`), and in clouds a wide bright patch; the moon has a
  glow and a corona in thin clouds. `lightTint` is the transmission of the air; clouds and haze take the colour of the reddened light.
- **The horizon is soft, and the haze colour has no sun disc.** Near the edge of the mesh `water.frag` passes into the colour the sky pass gives there, by the
  angle from the edge. The haze colour comes from `skySun`: with the disc in it a low sun draws a vertical stripe over the water. The edge takes the glow of the sun
  without the disc (`addSun` with `px` 0): the lower rim of a setting sun is smeared down the water as a dark leg. In a high sea the strip is four times narrower (`uSoftEdge`), or it hides the crests on the horizon.
- **Night is brighter than in nature.** The light falls ~60 times, not 10⁵–10⁶, as for a camera that adapts (`keyLog` keys in `celestial.js`, by
  eye). `sky.night` of the scene multiplies the night of the keys: the sky, the clouds, the spray haze and the light of the moon, in full from −12° down, not at all by day; the stars, the disc
  of the moon and the glow of the plankton keep theirs. Check a change of the keys over a whole day: the mean brightness must have no jumps. The sky gets ±half a level of noise
  against bands of the dark gradient.
- **Stars are generated in the pixel, on the equatorial frame.** `starSky` (`sky.frag`): two lattices on the faces of a cube, one star per
  cell away from its edge, a spot not smaller than a pixel (a finer one flickers as the sky turns); the Milky Way is a band of noise along the galactic
  equator (`mistNoise`). They cost ~0.3 ms at night and nothing by day. three.js r188 takes flat textures and arrays from outside (`ExternalTexture`), but none in space: it gets a copy of the noise as a `Data3DTexture` (`cubeOf`, `webgl/three/adapter.js`; `mist` of `webgl/api.js`).
- **A lamp lights as far as it is seen to light.** Lamps are the lights of a host besides the sun and the moon (`common/scene/lamps.js`; their fields stand at `prepare`,
  `webgl/api.js`): points that shine alike to all sides, no spots and no areas, at most `LAMPS_MAX` = 8 in a frame. The range is the distance at which a lamp adds 2/255 to the
  colour on the screen of a white matte surface, on top of the light of the frame: farther at night than by day, shorter in the water. `reach`, 0…1, is a share of it; at 0
  nothing is counted for the lamp. The sea mirrors a lamp and lets it through 15 (strong wind) to 100 times (3 m/s) brighter than a matte surface (`seaAnswer`), so its glint has
  a range of its own by the same rule: `range` is for all that is matte, `glint` for the surface of the sea. The window `(1 − (d/R)⁴)²` brings the light to 0 at the range without
  an edge. It is that of a `PointLight` of three.js with a distance: another one, and the objects would be lit otherwise than the sea around them. `toneJS` is a copy of
  `toneCurve` (`common/tone.glsl`): change them together. Without a lamp nothing of all this is counted.
- **Three sieves choose the lamps of a frame, the cheapest first** (`lampsOf`). Off, or without a range — out. Then by the camera alone (`lampMay`): the sphere of its range has to come into the frame, straight or
  mirrored in the water, and as near as this camera sees the sea, the edge of the mesh or under water the range of sight. So lamps behind the horizon or behind the eye cost nothing on the graphics card. To a camera in the water
  the water glows in the light of a lamp on any side of it: there only the distance counts (`glowMay`, an estimate from above of `raysOf`: change them together). Of what is left the 8 brightest at the eye, by a rough estimate
  (`lampBright`): the power over the square of the distance, less what the water takes on its part of the way. A lamp must not drop out while its light is still seen: a new way to light something from afar
  goes into `lampMay` too.
- **A flash does not switch things on and off.** `F.lamps` are the lamps that shine now, at the power of this moment: only they give light. `F.sources` are the same at full
  brightness (`peak`), those that are dark now too, and only for the question whether something is seen (`nodes.frag`, `objsee.frag`): its answer comes some frames late, and by
  the power of the moment the floor and the objects would blink. A lamp that flashes stays in the list of the host with the power 0 and its `peak`. Its `PointLight` stays visible
  with no intensity, so does that of a lamp out of the frame (`shineLamps`, `webgl/three/adapter.js`): the number of visible lights is built into the programs of the materials and must follow only how many lamps shine or
  flash at all. The targets of its glow are kept.
- **The light of a lamp goes through flat water, broken at it.** `lampRay` (`common/lamps.glsl`) gives its direction and irradiance at a point in all four cases, the lamp and the
  point each in the air or in the water. On one side the way is straight, through the surface it is broken (`bendAir`; `bendAirJS` is its copy, change them together), less what
  the surface mirrors. Whatever a lamp lights takes the light from there: no second formula. The surface of the sea answers to every light by one pair of formulas (`watersurface.glsl`):
  a light on the side of the eye is mirrored (`glintOf`), one on the other side shines through (`throughOf`). The materials of an engine know nothing of the water: `lampsReal`
  corrects the colour they give to an object in it (`scene/hostlit.frag`); the things of the sea take `lampRay` themselves (`scene/objects.frag`).
- **Only the cells where a lamp is seen are drawn by the program with lamps.** The price of a lamp is the heavier program itself: a branch that skips the lamps in the pixel saves
  a tenth of it. So both programs go over the whole screen (`waterParts`, `render.js`) and each leaves the cells of the other at once (`fromMesh`), at 0.02–0.06 ms against
  0.2–0.27 ms for the heavier one everywhere (960×453). `scene/lampmark.frag` marks the nodes where lamps change the colour by 2/255, `waterplace.vert` the cells at them and next
  to them; the mark goes in a free bit of `uPlace`, for the water has no free sampler. The mark is an estimate from above by the formulas of `lampsOn`, `glintOf`, `throughOf` and
  `lampRay`, change them together: a node left out where the light is seen shows the edge of its cell. A pixel in one quad of 2 × 2 with a pixel of the other program is counted
  by both up to the last derivative (`gMine`), or the edge of the marks shows.
- **Lamps and spray count in what is looked for through the water.** `nodes.frag` and `objsee.frag` tell whether the floor and the objects are looked for at all. The light of the
  lamps adds to that of the day there, or at night what they light would be cut off; the flying spray before the water takes from it (`sprayLeft`). `common/spray.glsl` holds the
  one law of the density of the spray, for its picture (`sprayfog.frag`) and for this question. Here the density is taken low (`SPRAY_LOW`): the strands leave gaps, and an
  estimate from above opens holes in what is seen through them.
- **One slope budget: Cox–Munk.** The total slope variance is `0.003 + 0.00512·U` with U capped at
  16 m/s (`RIP_CM`, `common/scene/frame.js`; the measurements end there). FFT waves carry their share; the ripple carries the rest
  (`uRipR`, `rippleRest`), but never less than the ripples have by themselves (`ripSum + ripFine`): in a storm the FFT waves alone exceed the total. What neither shows stays in the roughness. The ripple
  slope is added to the FFT slopes in rest coordinates and goes through the same Jacobian (below). What the
  pixel does not resolve — FFT waves shorter than the pixel (`lostVarTab`, `spectrum.js`), ripples
  faded by footprint, and the in-pixel normal spread `(|∂N/∂x|² + |∂N/∂y|²)/12` — is `varU`: it is the
  roughness α² of the glint and the rough-surface sky reflection (Bruneton et al. 2010: mean Fresnel of their
  eq. 26 with σ = √(varU/2), sky averaged over four facet directions at ±√2·σ). The ripples fade by
  both sides of the pixel footprint (`ripKeep`), not by the long one alone: that turns the water matte from 30–50 m on. One normal
  serves glint and sky: a separate weak normal for the sky leaves sparkles only in the sun path and the
  rest of the water satin-matte. A reflected ray below the horizon hits the water again (sky by Fresnel
  plus the water body, `reflSky`); clamping it to the horizon lays a bright veil over the water. Do not
  flatten the normal toward vertical with distance: the roughness does that job.
- **Sun glints are counted, with the smooth mean kept.** The lobe of the sun and the moon has a Gaussian distribution of slopes, that of a lamp is GGX (`glintOf`, `sun`): the long tails of GGX make ripples turned far from the sun shine grey.
  The lobe is multiplied by `1 − s + s·count/λ` (`glintCount`, Poisson count, Deliot and Belcour 2023): the mean equals the smooth
  lobe at every point, so the sun path never darkens. λ is the Kac–Rice density of specular points of
  the waves just below the pixel, `2.4·p(ζ)·σ²` with a Gaussian slope density p. Use one lobe for the smooth part and the counted part: where they
  differ, the path gets dark rings that follow the wave slopes. The share s is `min(1.8 / nOct, 1)`, nOct the octaves of unresolved
  waves, times the slider «Искры на воде», zero under full cloud; 1.8 is by eye. Counts live on cells
  about a pixel wide in water coordinates, interpolated between cells and over time (~6 changes per second); two cell sizes are mixed only in the middle third between them, so
  a glint is a soft spot of 1–2 pixels. The count runs only for λ in [10⁻³, 50): below it scattered single sparkles
  appear far from the sun path; there the smooth lobe with the same mean is drawn.
- **Crest light is a heuristic.** The view ray is not traced through the crest to the sky behind it: that
  search (~22 m, 13 steps) does not change the picture and costs ~5 ms per frame.
  The glow (`uGlow`, `scene/water.frag`) follows the scheme of «Atlas» (GDC 2019): it grows with the height of the point, with
  the view toward the sun (`(−V·S)³`) and with the tilt of the normal away from the sun, a thin edge glows more, the colour is
  `exp(−μ·path)` with `waterMuD`. The gains are fitted: it is a heuristic, not a scattering integral. It depends on the view: with
  the sun behind the camera there is none. Do not ask for `N·S < 0`: with the sun at 30° that holds for ≤ 0.15 % of the
  pixels. Sliders: «Свечение гребней» (strength) and «Высота свечения» (how far down the wave: 0 off, about 0.4 mean level, 1 the whole
  wave, default 0.7; `frameParams` turns it into the height the glow starts from, 1.5…−4 halves of Hs).
- **Bubbles lie under the water.** The foam pass writes them into channel G of the foam texture: born where foam is born, carried
  by the same current, they outlive the foam 1.5–4 times, longer in higher waves (`uBubK`). `scene/waterbubbles.frag` counts what they
  add to the water body as scattering (`waterBubbles`, fitted to the same Monte Carlo), a point for 4 × 4 pixels in a strip over the foam of the frame, and `water.frag` takes it from the four points around the pixel, by their distance (`bubblesHere`). They lie in two layers, 0.5 m and 1.2–3 m deep, each looked up where the refracted ray
  reaches it, with the light attenuated on the way down and back. The amount follows the wave height and the foam slider (`uBub`,
  `bubbles`, `common/scene/frame.js`). Keep them blurred and sparse: no even blue spots and no sharp streaks on the surface.
- **A slider at zero switches its effect off completely.** This holds for swell, foam, spray (also its
  checkbox), foam texture, foam breakup, sun glints,
  breaking, light in water, silt from waves, particles, plankton, its patches, bloom and night glow, crest glow, cloud cover and water mist. The slider «Лучи света» goes from −1 (none) through 0 (by the light) to 1. The transparency slider (Secchi depth) starts
  at 1 m, not 0: zero visibility has no meaning. The foam decay slider stops at 0.2, not 0: at 0 foam would
  never decay. The clear-air haze has no slider and is always on: `uHaze`, by Koschmieder
  `3.91 / (1000 · air.visibility)` per metre, `1.7e-4` at the 23 km of the seas of the page (MODTRAN Rural-VIS-23km). `applyHaze` (`common/lighting.glsl`) and its copies in `scene/nodes.frag` and
  `scene/objsee.frag` read it.
- **A scene is a description in physical units, and the core knows none by name but the root.** `sceneOf` (`common/ocean/scenes.js`) completes it: the parents first, then its own
  fields, the list `objects` replaced as a whole; the root, `sea`, names every part and every field. `frameParams` (`common/ocean/settings.js`) makes the parameters of a frame of it.
  A host may give a description of its own in place of a name (`scene`, `webgl/api.js`). What is special about a sea goes into its file, not into a condition on its name.
- **`null` in a scene is not 0.** `null` in place of a part or a field: the scene has none of it. The core gets the values that switch it off (`none` in `scene.schema.json`,
  `SCENE_NONE`), so no pass has to know of `null`, and the panel hides its lines, with them a group that is left empty, and does not read them (`sceneLacks`; `absent`,
  `showLines` in `page/controls.js`). 0: it is there and stands at zero, its slider can raise it. A child takes the absence from its parent; a part or a field that it names
  comes back, a part with the values of the root.
- **The sea selector loads a scene.** Each sea is a typical summer day, the Caribbean and Surin a day of their best season: the water type, the floor, the clarity, the chlorophyll, the night glow, the latitude and
  the day of the local summer, wind, fetch, swell, waves, foam, clouds, the own current (the floor is on for the Caribbean and
  Surin). `applySea` (`page/controls.js`) sets the panel by it, what the scene does not name comes from its parents, and turns the camera 25° aside
  from the sun, or from the moon at night. Nothing of the sea before is kept, neither the time and the moon nor the view, and the foam is cleared (`restart`, `webgl/api.js`): every sea opens as if the page had just been opened with it, only the language stays. Wind speed and direction
  are ERA5 means for 2020–2024 at one point of each sea, clouds are lowered from it by eye; for the rest `sources` of the scene says what is measured and what is an estimate.
- **The objects of a scene are modules, and the stage knows none by name.** `SeaStage` (`common/objects/stage.js`) makes them by the list `objects`, puts them into the water and tells
  them of every frame. What is special about an object goes into its module and its `params`, not into the stage, the page or the panel. An object lives as long as a scene names
  it, with the same id, module and params. With the first frame of a scene that does not, it leaves the water and the memory, and it is made anew when its scene comes back:
  nothing in it outlasts the scene. Without what its module `needs` (the floor) it is switched off.
- **The ocean of each kind draws the floor, the reefs and the buoys itself**, also inside an engine: `things` of its API, the same on both (`webgl/scene/things.js`, `webgpu/scene/objects.js`): forms with their levels, things with a matrix, materials. Whoever changes it on one kind changes it on the other. three.js only holds the geometry and counts the matrices
  (`common/objects/sea.js`). On WebGL a call draws all the copies of a form at a level (`webgl/scene/things.js`): what the light needs of a thing stands in a texture by its number.
  - An object with a material of three.js stands in the water by `addObject` (`webgl/three/adapter.js`): it takes numbers of its own among the things (`ownNumbers`), and it is not drawn in the wire mode. What an engine has to give and what it gets: `docs/rendering.md` §9; a change of `webgl/api.js` goes there too.
- **The reefs are a module like any other** (`src/objects/corals`; it has a set, `SolidSet` in `common/objects/solidset.js`, not a tree). Nine rocks, three sizes of three stands, are made once per sea with their colonies, 39 kinds, in seven levels of detail; every tile of the floor, 128 m, has its own places for them by its number, so
  nothing repeats, and only what is around the camera is kept. A rock stands where the ground is above `deep`; the ground is asked for by `medium.floor`: on WebGL the answer is there at once.
  - A level is changed by fading through points of the picture (`shareSeen`, `scene/objects.frag`; 0.4 s, `THING_FADE`), never by transparency.
  - The patterns of the skin are one texture with their slopes stored: found on the screen, a slope is one for every 2 × 2 pixels and shows as a net. A place on the skin says which pattern; `onFlesh` gives large folds with a fine skin of their own (`fleshy`, `build.js`).
  - What is soft goes with the water by the same count as the particles and the camera: the motion falls with the depth by the length of the waves (`orbitShare`, `common/ocean/spectrum.js`; `SWAY_MAIN` is its copy, change them together).
- **Under water by day the eye gets used to the light and to its colour** (`eyes`, `common/scene/env.js`): the light is up to 2.5 times brighter, and near things are not as blue as for a camera; in the air and at night neither. All the light of the sky is multiplied there, once. What is far stays blue. The last pass keeps the hue of bright places (`keepHue`, `scene/aa.frag`).
- **The lantern of a buoy does not look at the daylight.** It has three positions, `off`, `flash` and `steady` (`Lantern`, `src/objects/buoy/lantern.js`), and flashes by day too:
  the light of the day only shortens the range of its lamp. With `sunk` the buoy lies in the sand without an anchor and a rope (`SunkenBuoy`), and its lamp shines in the water;
  the Caribbean has both on its home bank, and each of the other banks two floating ones without lines in the panel.
- **Time is kept in `clock`, not in the slider.** `clock.hour` is the local solar time, `clock.day` counts days for the moon and the stars
  (`controls.js`); a frame adds less than a step of the slider, which only shows the rounded value. «Ускорение времени» 1 is real time.
- **On pause the world stands and the GPU rests.** `paused` (`page/controls.js`): the world gets `dt = 0` and its `time` stands still (`t0` moves with
  the clock), the camera goes on by `dtCam`. `stillStep` (`page/main.js`) draws a frame only when the settings, the camera or the window changed, and `SETTLE` = 10
  frames after that for the readbacks (longer after a movement, until the boat has settled on its wave); the simulation runs only for 3 frames after a change of a setting (`still`, `ocean.update`). A new input that changes the
  picture goes into the key of `stillStep`, or it has no effect on pause. New motion takes `dt` or `time`, never the real clock.
- **The wire mode and the debug view show what the picture uses.** Nothing is counted, looked for or kept for their sake: the same sieve drops the same objects, and a debug picture of what this frame has not counted is not shown. The checkbox
  `wire` off leaves the picture unchanged: the wire mode only adds its own branches.
- **Waves travel with the wind.** The time step (`timePack` in `simulation/fft_first.frag`) uses
  `exp(-iωt)` for `h0(K)`. The opposite sign sends every wave against the wind. The directional
  spreading has no energy beyond ±90° of the wind (`init.frag` and `spectrum.js` must match).
- **The tiles of the cascades must not line up.** Three tiles (`TILES`, `common/config.js`): 1000 m along the axes, 447 m and 79.8 m turned by 26.6° and −28.6°.
  Tile coordinates come only from `tile2` and `tile3` (`common/header.glsl`), never from `p / size`; the textures hold vectors in world axes. A tile is a pair of integers, so
  that it closes over 1000 m: the Jacobian, the foam and the breaking mask live on that period. In light wind nearly all the waves are below 25 m; in one 100 m tile along the
  axes they show as rows up to the horizon.
- **The ripples are waves of their own FFT, for the light only.** `common/scene/ripples.js`: three tiles of 256² (`RIP_TILE`: 60, 14 and 1.9 m) with waves of 3.2–0.62 m, 62–14 cm and 14–1.9 cm (`RIP_CUT`), a layer each; the fourth layer holds the phase of the waves of 3.5–9 cm
  for `capillaries`. They change the normal, not the shape of the water. The waves of 0.8–3.2 m are in the third cascade too: its slopes for the light give way to the ripples between 3.2 and 2 m. This share stands twice, `shortShare` (`spectrum.js`) and `lt`
  (`fft_first.frag`): change them together. The displacement and the Jacobian of the cascade stay whole, or the shape of the waves and the foam change.
  - The waves stand in a wide fan downwind (`ripinit.frag`), and each is carried along the wind at its own speed and not across its crest (`ripfirst.frag`): waves that run across the wind show as lines running sideways. Each also falls out of step in a rhythm of its own, or one
    pattern travels along whole. Both must be the same for K and −K, or the sum is not real.
  - A new `RIP_TILE` or `RIP_CUT` needs the constants of the bands in `rippleG` (`s`, `q`): `8·s` is the wave number of the middle of the band, `q` is 0.208 of the wave numbers at a quarter and three quarters of it (in ln k). The shortest wave of a tile takes at least 2.5 texels, the longest
    fits at least 13 times into the side, or the repeats show.
  - The strength is the table `RIP_V` by the wind (`research/models/light_wind.py`, `spec_papers.py`), what is shown of it `ripSeen`; from 11 m/s on the waves below 14 cm are shown weaker (`ripStorm`, by eye), but rock the foam in full (`uRipB[b].w`), or its net of threads goes pale. The table and `ripSeen` are set by measurements and photographs: check a change by `research/tools/photos/light.py`, not by eye. It takes frames of the page from the place of the platform camera: 11 m over the water, 70.2° high, 2456 × 2058, heading 82°; tilt, hour and wind of each photograph are in `research/tools/stereo/scene_of.py`.
  - The crests are sharpened by a shift of the water (`rippleSharp`), with an rms compression of at most 0.32. Above that, or on a map of 256² or with a bilinear fetch, a crest jumps from texel to texel and flickers (`research/models/ripple_grid.py`): `ripmap.frag` lays the
    picture on 512² by a cubic spline. It reads the fields by the linear filter, a layer per tile (`ripField`), four fetches for a spline: in an atlas the filter would mix the edges of two tiles.
  - `gustK` multiplies the ripple variance, shown and unresolved alike, and its mean must stay 1. So must that of the factor by the large waves (`RIP_MOD`, `wavesAt`) and that of the patches of a few metres (`RIP_PATCH`). Under foam the variance falls to a sixth.
  - The map is read with the anisotropic filter, near the camera with a B-spline. `uRipGrain` amplifies fading ripples, 0.2 up to 11 m/s and nothing from 20 m/s on (by eye); what is shown (`ripVar`) and what goes into the roughness must add up to `uRipR`.
- **The swell is a separate narrow spectrum in the first cascade.** `swellOf` (`spectrum.js`) sets its gain from the sum over the grid, so its height is
  exactly the slider (`swell`, m; 0 — none); `swellJS` and `swell` in `init.frag` must match. Its phases are random, its amplitudes are not: a few waves
  carry all the energy. Period and direction come from the scene (`waves.swellT`, `waves.swellDir`; `swellPeriod` lengthens the period of a high swell). `hs` is the whole
  sea (floor depth, layers, heights), `hsWind` the wind waves only (size of the breakers, bubbles).
- **One surface current carries waves, ripples and foam.** `currentAt` (`common/ocean/medium.js`): the drift by the wind, `0.03·U` along it, and the own current
  of the sea (`water.current`, `water.currentDir` of the scene), one velocity for the whole sea. At the surface everything takes their sum: the
  waves through the Doppler factor `exp(-i·K·u·t)` in `timePack`, the ripples (`rippleFrame`, a shift of the tiles) on top of
  their capillary-gravity phase speed, the foam density by semi-Lagrangian advection in the foam
  pass, the foam pattern through `pT`. The foam pattern and the ripples use the accumulated
  integral in `common/ocean/simulate.js` `D = ∫ u dt` (metres), with
  `pT = rest − D` (in the shader `rest − uPatPos`; `rest` is the pixel's rest point, below; less the ripple orbit `ripOff`); update it
  with the same `dt`, wind and current as the foam pass, or the pattern slides over the density field when
  the wind changes. If one of them misses
  the current, the others slide over it (the water then seems to run backwards). Never offset the
  foam density lookup in `waterfoam.frag` by the drift: it detaches foam from the crests; only the small
  `wp1` contour warp follows `pT` with the material. The one other shift is the ripple orbit: foam
  rides the ripples like a Gerstner wave, so the water takes the foam of the pixel that lies `ripOff` away (`foamStep`, `water.frag`;
  centimetres, oscillating around zero, from `rippleG`), and the density is divided by the
  ripple compression `ripJ` (0.5–2). It fades with the ripples by pixel footprint.
- **Under the surface the two parts of the current go apart.** The drift by the wind falls to a tenth in the upper metres (`driftShare`, `common/ocean/medium.js`; `plkCarry`,
  `common/plankton.glsl`, is its copy: change them together), the own current of the sea is nearly the same down to the floor. So `common/ocean/simulate.js` sums the path of the own current
  also by itself (`ownDrift`, `ocean.js`): the clouds of plankton are carried by it as a whole and torn only by the drift of the wind (`planktonStep`), and their rows are counted
  from the water that it carries (`worldShift`).
- **Breaking leans the whole front, from smooth fields in world coordinates.** The shift of a water point is
  `lam·n` (`common/breakfield.glsl`): `lam = brk·(0.25·uHsW + 0.2)·BRK_GAIN·m·φ(q)` (`uHsW` — Hs of the wind waves, without the swell), `φ(q) = q²/(1 + q²/2.25)`;
  `m` — the breaking mask (4th channel of `simulation/jac.frag`, the soft `uJT` ramp on the smoothed Jacobian, with mips)
  at level `BRK_LOD` = 2.6 divided by `BRK_NORM` = 0.35; `n` — the wind direction projected on the
  eigenvector of the Jacobian components with the largest eigenvalue (compression direction), of length ≤ 1, passing to the
  wind where the two eigenvalues are close (`breakDir`). Do not use a unit eigenvector turned toward the wind: at crest ends it
  flips its sign from point to point and tears the surface by up to 8 m at 100 m/s; `q` from the large-wave height `breakH` (coarse cascade
  plus the second one at `LODJ`); the top drops by `0.25·lam·q`. Everything depends on the water point and time only:
  never compute or limit the shift per vertex or by the mesh step — the mesh slides with the camera, and per-vertex
  limits against unlimited neighbours give teeth, sheets and self-intersecting profiles. With the exact height the short
  waves on the front fold single triangles. The constants were checked in numpy on profiles at 0.25 m (40 and
  100 m/s): no self-intersection, the shift changes along a crest by ≤ 0.17 m per metre. The shift moves the surface,
  not the foam on it: vertices within a cell shift unevenly, so the rest point `vRest` interpolated over a triangle is
  piecewise linear on the water, and textures would stretch with the triangles and break at their edges. `restAt` (`watersurface.glsl`)
  solves the pixel's exact rest point `rest` from `lam = lam(qL − n·lam)` (`lipAtRest`, secants along `n` from the
  interpolated shift), and every rest-frame lookup takes `rest`. The nodes (`nodes.frag`), that solve, the waterline
  and the probe (`waterheight.glsl`) read the same fields.
- **The normal goes through the full Jacobian of the drawn surface.** Slopes of the FFT waves, of the ripples and of
  the breaking shift are in rest coordinates: `N ∝ (−adj(H')ᵀ·∇z, det H')`, `H' = I − [[a, c], [c, b]] + n·∇lamᵀ`, with
  the drop of the top in `∇z` and `∇lam` from the smooth fields (`breakPhiD`, large-wave slope). Do not mix in the
  triangle's geometric normal: it is one per triangle, and over the wide breaking field the mesh shows in the glitter. The water seen from the air goes without `c` on all the pages (`WATER_SKEW`), on WebGPU except where it is ready (6.1): nobody sees that. The foam, the bubbles and the view from below keep it.
- **The top of a crest has no hard limits.** The triangles stand out over the real wave there, and its normal turns away from the camera. `water.frag` bends it back smoothly over a range that follows the view (`nvL`), and does not take
  the change of the normal to the next pixel into the roughness there (`rim`): that pixel is behind the crest. A hard limit draws bright lines torn by the triangles, the change of the normal draws dark dashes; both show in calm water without ripples, with the camera low.
- **The foam pattern keeps the surface scale.** The waves stretch the surface against rest coordinates (back slope,
  trough up to 1.5–3×), compress it on crests, and a steep front adds height. The pattern (fibres, clumps, lace, bubbles,
  white-water tongues) is evaluated in up to four copies (`foamCopies`): a copy is `pT` shrunk `2^L` times along a fixed
  axis `e`, `q = pT + (2^−L − 1)·e·(e·pT)`, with the axes at −35°, 0 and +35° from the wind and `L` = 0…3, so where a crest
  compresses the surface finer detail appears in place. The surface sets only the weights of the copies, through its metric
  `G = H'ᵀH' + ∇z∇zᵀ` (the same `H'` and height slope as the normal): `R = log2` of the ratio of the stretches, the axis
  of the strongest compression, `L = R·cos 2δ` for an axis at the angle `δ` to it; two neighbouring axes and two
  neighbouring levels are blended with `smoothstep(0.3, 0.7)`. Only the ratio is corrected, not an equal stretch in both
  directions. In numpy the length-to-width ratio of the pattern on foam (95th percentile, nearest copy without blending)
  is 1.43 / 1.53 / 2.00 at 20 / 60 / 100 m/s. The coverage (density) stays in rest coordinates. The axes and levels must stay the same over
  the whole sea: a scale that varies in space or time around a cell centre makes the pattern slide
  over the water at 0.15–0.5 m/s. Do not fix stretching by shifting the pattern coordinates with a weight that varies in
  space or by a per-vertex quantity: where the weight changes the coordinate jumps by metres (stripes), and on the
  sliding mesh it flickers.
- **Which side of the water a ray starts on is decided per pixel near the surface.** A ray starts on
  the near plane (`CAM_NEAR` in `main.js`). `scene/waterline.frag` writes, once per frame, the height
  of the near-plane points above the drawn water on a grid that follows the window (`wlTex`, foam format; 64 × 64 at 2880×1620, at least `WL_LEAST` = 48 a side);
  `rayStartsUnder` (`common/waterline.glsl`) reads it with float bilinear weights in the water, sky,
  floor and spray fog passes, so a camera crossing the surface splits the frame along one waterline
  in all of them. Hardware filter weights (about 1/256 of a texel) make the line step. The water height
  (`waterHeightAt`, `common/waterheight.glsl`) is the vertex formula: rest point by three fixed-point
  steps over displacement and the breaking shift, minus the drop of the leaning top. The per-pixel
  mode (`uNearSurf`) is on while `|eye.y − camSurfY| < nearY + WL_MARGIN(Hs)`: `camSurfY` is the
  probe's height above the camera (`boat/probe.frag`, pixel 2, the same `waterHeightAt`), read 1–3
  frames late; `WL_MARGIN = 0.3 + 0.25·Hs` is twice the measured drift (≤ 0.07·Hs over 3 frames at
  30 fps, a jump of 0.14·Hs on a breaking crest at 100 m/s). A moving camera adds 0.02 s of its speed. Outside it the lagging probe flag `uUnder`
  decides. In the per-pixel mode the mesh covers the union of the normal and the mirrored footprint,
  the floor is drawn as its own pass, and the spray fog runs.
- **Slopes are read without bilinear kinks where magnified.** `watersurface.glsl` reads the slope maps and
  the Jacobian terms of all cascades with a cubic B-spline (`bsplineAt`) where a texel is larger
  than a pixel. Bilinear kinks stand still in the world and moving waves make them visible as
  stationary lines across the wind.
- **Foam is born on crests and dies behind them.** `simulation/foam.frag` adds foam where the
  smoothed Jacobian is below the threshold, more for a sharper crest, and lets it decay
  (slider `foamDecay`). Birth is limited to the crest top (`crest`: the Jacobian is not higher than
  2 m ahead and behind along the wave) and stops once the crest is spent (`spent`: fresh foam
  already lies `uCrest · tA` behind it). Without these, foam covers whole slopes and solid trails
  tens of metres long. The white water in `scene/waterfoam.frag` is a band of at most 1.8 m below the
  crest; do not widen it to the slope. No foam appears where the accumulated density is zero: in `foamLook`
  (`scene/waterfoam.frag`) the texture term is scaled by the density.
- **Foam, spray, breaking and white water share one threshold.** The foam pass injects spray where foam is
  born (`act` in `foam.frag`: crest mask and `spent` included). The breaking mask (4th channel of `simulation/jac.frag`)
  and the white water (`breakAt` in `scene/waterfoam.frag`) use the same threshold `uJT` (`jFoam`) on the
  smoothed Jacobian with a soft ramp; the white water reads it with a B-spline where a `jacTex` texel is larger
  than a pixel. They do not use the crest mask or `spent`: those switch per 1 m texel and per frame, and the
  white-water edge then jumps. The white water lies on the front slope of the large wave (`front` from
  the coarse cascade plus the second one at `LODJ`), not of the full normal: ripples and short waves
  would cut it into flickering patches. Its front edge is torn into tongues running down the slope by
  gradient noise in the copies of the foam pattern (`foamCopies`), swirl-warped (`foamWarp`) and stretched 1.5× along the wave
  (4× without the warp lines the tongues up into an even comb at the surface scale); the tongues only cut white water and never
  widen the band. The three `breakAt` samples run only where `front > 0` and breaking is on: elsewhere
  the white water is zero whatever they return.
- **Foam, breaking and spray follow wave crests, not ripples.** They read the Jacobian of the second
  cascade at mip level `LODJ` (14 m; the third takes no part) (`FOAM_LOD` in `common/config.js`), through `jacTex`: its three
  components, written once per frame by `simulation/jac.frag`. Store components, not the Jacobian
  itself: interpolating the Jacobian puts its minima on the 3.9 m texel grid, and the crest mask
  then births foam on a regular grid. The thresholds in
  `common/ocean/simulate.js` are computed for that smoothed field; change both together.
- **The foam slider is linear in visible foam.** The slider is a gain on the displayed foam
  density (`foamAmt` in `common/ocean/simulate.js`, `uFoamAmt` in `scene/waterfoam.frag`); foam birth does
  not depend on it. `foamGain` inverts a table measured on renders: `FOAM_R` is the visible foam
  `V(k) / V(1)` at gain `FOAM_K` (top view from ~200 m, 200 frames, mean foam coverage `foam` of
  `water.frag`, winds 12, 20, 30 and 45 m/s; the ratio hardly depends on wind). A change to foam
  birth, decay or appearance invalidates the table: measure again and update it.
- **The foam slider runs from 0 to 0.03** (`src/page/index.html`). `value / 0.015` is the visible foam
  relative to the default 0.015: 0 is no foam, 0.03 twice the default. Change the range in the input
  and in `scene.schema.json` (`foam.amount`) together. The foam birth threshold `jFoam` comes from the wind: the area fraction `c` of
  `coverOf(0.15 · min(2·W, 0.45))`, where `coverOf` inverts `V = 1.35 · c^1.36`, measured on
  screenshots; it does not count the crest-top birth and the spent-crest limit. The visible foam at the default
  is below `0.15 · min(2·W, 0.45)`: measured 0.017 against 0.032 at 20 m/s, 0.024 against 0.068 at
  45 m/s. Spray does not depend on the foam slider: it is injected where foam is born.
- **Sea spray haze follows the water.** Its layer `ρ₀·exp(−y/4 m)` (`mistDepth`, `common/lighting.glsl`,
  `ρ₀ = 0.005·uMist` per metre: visibility ~4 km at the default 0.2) counts `y` from the water: along the ray it goes
  linearly from the camera's height above the water under it (`uCamAbove = eye.y − camSurfY`) to 0 at the water point.
  Counted from the mean level, troughs sit in the densest haze and crests above it (whitish troughs, dark blue crests);
  counted from the water point alone, a wave above the camera gets surface density along the whole ray and turns white.
- **No camera goes under the floor.** `floorUnder` (`webgl/scene/floortex.js`) finds the highest point of the drawn floor around the camera from the heights on the processor, and `page/main.js` applies it to every camera; on WebGPU `groundUnder` does it on the card (`scene/camera.wgsl`).
  The depth of the sea is not the height of the floor: the relief is ~2 m higher on the mean, and a map of heights adds its own.
- **The core knows no floor by name or number.** A floor answers one question: height, slope and look of the ground at any point. Shaders ask by `floorHc`, `floorAt`, `floorColor`, `floorColorFar`,
  `floorAlbMean`, JavaScript by `medium.floor` and `floorLimit`; how the answer is made is known only to `webgl/scene/floortex.js`, where the contract is written, `floorfield.js`, `floormesh.js` and `common/scene.glsl`; on WebGPU to `webgpu/scene/floor.js`, `scene/floorsplit.wgsl` and `common/scene.wgsl`.
  What is special about a floor goes into its `look` (`P.floor.look`; in shaders `uFloorLook`, `uFloorGround`), not into a condition on its name. The mean colour is counted only in JavaScript (`floorMean`,
  `common/scene/env.js`); `ALB_GREEN` there is a copy of that of `common/lighting.glsl`: change them together.
- **The floor is one periodic tile, drawn once.** `scene/floortex.frag`, or the shader of the floor's own, writes relief, slope (`RGB10_A2`) and albedo
  fields (`RGBA8`) for a 128 m period on 512² cells when the floor is switched on or becomes another one; with the floor
  off the tile is freed. A camera move costs the floor nothing: do not use a cache that follows the camera
  (refilling it on a fast move freezes the frame). Every noise lattice of the tile closes over the period (`vnoiseP`,
  `fbmP`), and ridge wave vectors lie on the period lattice. The tile is read at ×1, ×8 and ×1/8 with rotations
  (`floorRelief`, `common/scene.glsl`).
- **A map of heights is a second layer of the ground, laid once in the world.** `floorMapDraw` (`webgl/scene/floortex.js`) writes it into layer 1 of the texture of the tile, 512² cells over the whole map, with the slopes
  (up to 45°), when such a floor appears: from a shader of the floor or, through a cubic B-spline, from the points of a PNG. `floorGround` (`common/scene.glsl`) adds it to the tile, and `floorHc`, `floorAt` and
  `scene/floor.vert` take the ground only from there. All that a map needs stands behind one branch, `uFloorMapH.w`: a floor without one reads no texture more and has the numbers it had. The texture repeats and the
  map does not, so its edges are held back by a cell of the level read. A height or a slope of 0 has to be one of the 1024 steps of `RGB10_A2`: the slopes are written as `(512 + 511·s) / 1023`, not as those of the tile, and `low` and `high`
  are chosen for the heights. `floorUni` gives the uniforms, and every pass that sets `uFloorLook` takes them from it.
- **With a map the floor has no single height.** Where only an estimate is needed, the ground lies between two levels, by `low` and `high`: `floorSpan` (`common/scene/floor.js`) for the reach of the mesh and the marks of the
  lamps, `floorDeep` (`common/scene.glsl`) for the longest way of a ray down. The end of the shafts, the body of the water and the mirror of the surface from below take the ground under the camera (`uFloorHere`,
  `floorHere`, `webgl/scene/floortex.js`): with the lowest place of the map the water over a bank turns dark. So does the silt of the frame (`common/scene/env.js`). What needs a mean, the light from below, keeps the depth of the sea.
- **The floor mesh stands still in the world.** On the pages on WebGL the processor halves its triangles by the rule of `scene/floorsplit.wgsl` (6.1; `webgl/scene/floormesh.js`, `floorFind`): change the two together, their triangles are the same. A mesh
  that slides with the camera makes far ridges jump up and down: do not use one for the floor.
  - The heights are read back once, when a floor appears (`groundRead`, `webgl/scene/floorfield.js`), with how strongly the ground bends. `groundAt` is a copy of `floorHc`, at a fixed footprint of 0.3 m: change them together. By it every question of JavaScript about the ground is answered at once (`floorProbe`, `floorUnder`).
  - The ground does not move, so the triangles are kept as a tree with their heights, and a frame only walks over it. The limit of the ground under high waves moves and is laid on in the frame.
  - `scene/floor.vert` gets ready vertices, a list for the floor itself and one for the picture that the water looks into; in the wire mode from the air the second is drawn.
- **The waves and the drawn floor share one depth.** `floorDepthAt` (`spectrum.js`) is the depth of the sea, lowered at high waves to
  `1.3·Hs + 9` m so that troughs do not reach the sand; it goes both into the dispersion and into `uFloorDrop`. Waves computed for the
  8 m of the Caribbean at Hs 16 m are too short and steep, and the surface folds. The waves do not know a map of heights: under them its ground bends smoothly, over 2 m, to the limit `−(1.3·Hs + 2)` m
  (`floorTopAt`), Hs as in `floorDepthAt`. The limit moves with the wind and the swell, and a probe of the floor answers for the waves of its question.
- **The canvas has no multisampling: edges are smoothed by one pass.** The scene is drawn into its own target (`frameFB`,
  `render.js`), and `scene/aa.frag` writes it to the canvas: only where the second difference of `1 − depth` shows an edge of
  the geometry the step is followed along the edge, up to `EDGE_FAR` pixels to each side, and the pixel is mixed with its neighbour by the line between the ends. In wire mode it is FXAA everywhere.
  Do not smooth by contrast alone: sun glitter, ripples and foam texture would blur. No pass
  of the scene may draw to the canvas directly.
- **The foam pattern reads its noise from a tile.** `scene/noisetile.frag` writes gradient noise and its gradient once at load:
  64 × 64 cells, 8 texels per cell, closed over the period. `fnoise` (`common/plankton.glsl`) takes the size of a pixel in cells
  and reads the mip level by it, `fnoiseL` and `fnoiseDL` take the level; without mips the view from above is 2 ms slower. The ripples have tiles of their own.
- **The water mesh is laid by the screen.** A column is `RAD_CELL` = 18 pixels wide, a row stands for every 9 pixels of the height (`radGrid`, `common/scene/radial.js`; `common/fan.glsl`): 160 × 180 at 2880×1620. A small window keeps
  at least `RAD_LEAST`: 96 columns along its longer side and 110 rows, or the crests tremble and turn angular. The rows are turns around the axis across the view: around the vertical all the lines gather under the camera in the view straight down. The margin for the waves is more columns of the same step and
  a longer way for the rows: wide cells at the edges come into the frame and tear. The margin is at most `RAD_AROUND` on each side, a share of the columns along the longer side of the window.
- **What goes by the window is made anew only with its mesh.** `radGrid` takes a new number of columns or rows when it is 4 % (`RAD_KEEP`) away from the one that stands. `radNow` is then another object, and by it the meshes of the old window are
  freed (`radMeshOf`) and the textures of the nodes (`nodeSize`), the map of the water (`waterMapSize`), the waterline, the clouds and the sky (`frameMaps`, `render.js`) are made anew. The clouds and the sky show directions: they go by the height of the window
  and are never smaller than 256². What is measured in metres of the sea (the cascades, foam, spray, ripples, the tile of the floor) does not follow the window, or the sea would be another one.
- **The rows stand by the distance along the water and even on the screen looking down.** `fanTh` (`common/fan.glsl`) mixes the two laws by the tilt, the far rows last. Rows that move along the crests, and rows that are too sparse at
  15–120 m, make the crests tremble; rows thinner than two pixels are wasted. The number of rows goes by the window and never by the view, or all of them jump; the near edge does not follow the tilt below `STEADY`, nor the wave
  under the camera. `FAN_K` stands twice, here and in `radial.js`. A new law is checked in numpy first: the wave stands, the camera moves, how far the drawn crest shifts in pixels.
- **The nodes of the mesh stand evenly.** Their places never depend on the wave under each node: uneven nodes make teeth on the crests in a storm. `fanRest` (`common/fanrest.glsl`),
  the same for the nodes (`nodes.frag`) and the map of the water (`watermap.frag`), takes back the shift of the water at the camera, the lean of the crest included, or holes open over a breaking crest. The shift is one for the frame and the angle one for a row: `scene/fanrows.vert` counts them at the vertices
  (`rowsMesh`, `webgl/scene/nodes.js`), do not move them into the texels. The mip level of the waves follows the real step
  between the nodes. A change is checked for empty pixels of the place pass, the edge of the mesh in the frame, nodes in reversed order and teeth along the rows: wind 10–100 m/s, camera 1.5–300 m, all tilts,
  at the surface and under it.
- **Each cell is cut along the higher diagonal.** `cellNode` (`common/meshcell.glsl`): four vertices of its own per cell, the shader picks the diagonal by the heights of the corners. It lies along the crest; with one diagonal for all, crests across it get a tooth
  per cell. Where the choice changes both diagonals give the same surface, so nothing jumps. `waterplace.frag` writes the cut and the triangle, `fromMesh` (`scene/watermesh.glsl`) reads them: change them together.
- **Passes outside the usual view are warmed up.** In the first frame the waterline pass and the floor pass
  (one pixel) are drawn once (`render.js`), so their GPU pipelines are built at load and not when the camera first
  comes near or under the water.
- **Spray is a volumetric fog, with no particles and no droplets.** No point
  sprites, noise tufts or motion streaks. The spray field (foam pass) feeds a plume field
  (`simulation/plume.frag`) that is advected downwind, widens and thins with age; it is raymarched
  at half resolution, `SPRAY_STEPS` = 10 steps, in a slab above the water (`scene/sprayfog.frag`) and composited over water
  and sky (`scene/fogcomp.frag`), only in the part of the frame where a plume may stand (`sprayRect`, `webgl/ocean/sprayseek.js`: the cells of the sea with spray are read back 1–3 frames late). Plumes must disperse strongly in flight: dense at the crest, a
  veil after 10–20 m, gone by 25–30 m.
- **Foam is a matte scatterer.** Colour = albedo by age (fresh ≈ 0.92, aged ≈ 0.62) × diffuse
  sun and sky light; no specular sparkles, no iridescence, no time-animated bubbles or morphing
  noise. Only tiny glints on the near bubble raft are allowed.
- **Foam covers the water by its whiteness.** `foamCover` (`scene/water.frag`) finds the weight of the foam against the water at the point, 1/4–4 times, by the whiteness of
  the pattern (`white`: fibres and clumps, without light) against `WHITE_MID`; in the last remnants (`thin`, by density) steeper and 1/8–8 times. Opacities 0 and 1 stay in place.
  `WHITE_MID` = 0.9 keeps the brightness: on frames at 18 m/s the mean differs from mixing by opacity alone by ≤ 0.6 of 255. Not used: mixing by opacity alone (a grey film that
  sinks into the water), one weight for all the foam (too bright), a narrower edge with lighter old foam, bubble walls in `white` (a net of rings).
  The choice fades at a footprint of 0.4–1 m, where the fibres are gone.
- **Foam detail follows distance.** The footprint of the pattern is `fpS`: distance × pixel angle (`uPixAng`) over the
  cosine of the view to the large wave; the wave slope gives way to the mean plane as the footprint grows from 0.15 to
  1 m. It uses no screen derivatives: with `fwidth` the texture switches by triangles and by a turn of the camera. On
  slopes seen nearly edge-on it understates the footprint. Every scale fades by itself, the 19 m and 7 m patches last,
  at 1–3 m; one common threshold (0.3–0.6 m) switches the whole texture on in a narrow ring. The edge of a lace hole is wide and torn by fine noise, each hole has its own depth: with an even edge of 10–15 cm holes of a metre look like grey patches. The lace fades together
  with its noise, or it turns into one even hole. Far (≳ 3 m):
  coverage from the foam mip only. Middle:
  torn edges, clumps, lace holes from a static, nearly isotropic noise. Near (≲ 3 mm): bubble
  raft in fresh foam, burst-bubble gaps in decaying foam. The pattern is static relative to the
  water (`pT`); `foamWarp` stretches 1.15 along the wind (1.5 makes comb-like teeth). The texture
  slider `uTex` at 0 switches `foamWarp`, `foamLook` and the `wp1` contour warp off completely: the
  look is then the coverage-only far mode at every distance; a short ramp (0–0.1) keeps the default
  look unchanged and avoids a jump at `uTex` just above zero.
- **Fresh foam is nearly even white; texture belongs to decaying foam.** Clumps, bluish hollows,
  lace and bubble gaps (`bubbles`: F1 distance to a jittered point, soft edge, random size and
  depth, not cell borders) grow with foam age; the slider `foamBreakup` sets how fast (0: no
  breakup, 0.5: the default look, 1: shreds right behind the crest).
- **A crest-moving breaking memory does not work.** A field advected at one crest speed cannot
  limit each crest to one breaking episode: crests of other speeds leave it and break again, which gives
  barcode stripes. Trail length is limited by `spent` and the decay rate.
- **Foam has no regular pattern.** Each of these produces one and is not used: Voronoi cell
  borders (a net), ridged value noise (round blobs and holes), value noise on a lattice (evenly
  spaced spots), `|noise|` creases (thin dark lines), a hard threshold on density (two-tone foam).

## 7. Verification

Text review does not show whether the picture is right. Render the page and look at it.

- Headless Chrome renders on the real GPU with
  `--headless=new --enable-gpu --ignore-gpu-blocklist --use-angle=vulkan --enable-features=Vulkan`,
  a `file://` URL, `--screenshot=<png>` and a dedicated `--user-data-dir`.
- `--virtual-time-budget` alone renders about three frames in ten seconds. Foam and spray have
  memory, so such a frame shows neither. Work on a temporary copy of the page, outside the project, unpacked with `unpack`
  (`build.py`), with code injected into its script: set the inputs, disable `window.requestAnimationFrame`, call
  `frame(now)` synchronously for a hundred or more timestamps 1000/30 ms apart.
- **Judge the overall picture, not pixels.** The water moves, so what matters is that the picture
  is right as a whole: no errors in `#err`, water, foam on crests with trails behind them,
  breaking, spray, sky and floor look as intended, nothing broken, no regular patterns. Do not
  count differing pixels or demand pixel-identical output, also after a refactoring; the operator
  asked for this explicitly.
- To see whether a change altered the character of the picture, render a copy of the previous
  the page next to the new one with the same inputs and the same synchronous timestamps, so both show the same scene, and look
  at both.
- Correctness of a formula is checked on the formula, not on the picture: port it to numpy and
  compare with a reference (an FFT with `numpy.fft.ifft2`, an analytic gradient with finite
  differences).
- A test copy of `ocean-three-webgpu.html` is packed again (section 2). Its frame loop is `page/main-webgpu.js`; the canvas is empty after the frame has been shown, so a picture is taken right after a frame is drawn. A shader that does not compile and a wrong call are shown in `#err`. A change of what is common is looked at on a page of each kind.
- To debug a field, output it as a colour instead of the final colour in the temporary copy.
- Leave no browser running: the page animates and keeps the GPU busy. Stop a leftover process by
  PID. `pkill -f` with the profile path as the pattern also kills the calling shell.
- Report what was rendered and what was not. A still frame says nothing about motion.

## 8. Language and documents

- The interface is bilingual: English (the default) and Russian, switched by the flag buttons at the
  bottom of the panel; the choice is kept in `localStorage`. Every visible string lives in both languages
  in the dictionary `I18N` of `page/i18n.js`. The markup is written in English and carries the key in
  `data-i18n` (text), `data-i18n-title` (tooltip) or `data-i18n-aria` (`aria-label`); text built in code, including the `fail`
  messages at load, uses `L(en, ru)`. `i18n.js` is the first script for that reason. A new interface
  string gets both languages.
- The names of scenes and objects stand with them, not in `i18n.js`: `title` of a scene in its file; `title` and `tip` of an object in `module.json` and, where a scene has two
  objects of one module, in its `objects`, in place of those of the module, all as `{ "en": …, "ru": … }`. The lines an object has of its own in the panel are the `rows` its
  module gives back, with `title` and `tip` as `[en, ru]`; a slider whose positions have names (`names`, a pair `[en, ru]` for every position) shows the name instead of the
  number. `controls.js` and `objectspanel.js` put all of them into `I18N` themselves.
- Code comments are in English. Write new ones in English.
- The page starts with the panel hidden behind the button «Настройки» (`panelFab`) and with the bar of the start. On a wide screen the panel opens short, «Больше» and «Меньше» show and hide the other groups, ✕ hides it; on a phone it opens in
  full, and «Свернуть» hides it (`syncPanel`, `page/controls.js`).
- A setting of the panel is one line: name, slider, value (`src/page/style.css`, `.row`). Names fit 140 px in both languages, the rest goes into the tooltip: a name
  that wraps would push its slider off the line. A setting stands in the group of its subject; a group is never split between columns. Values have
  no more than two decimals (`valueText`, `page/controls.js`): a longer one gives the panel a horizontal scroll. Where two decimals are too coarse, change the unit shown (foam). The name of a position fits 56 px in both languages (`.row.named`).
- Each document has one question to answer, and each stands in English and, with `.ru.md`, in Russian with the same text and a link to the other. A change goes into both:
  - `README.md` — what the pages show and how to use them, the approaches and the models in plain words, how sure they are, the sources. No names of shaders, functions, passes, formats or registers.
  - `docs/model.md` — what is computed: formulas, constants, what they are fitted to, all the limits of the model.
  - `docs/rendering.md` — the frame of each kind of pages, the meshes, the self-test, what keeps a frame cheap, what the ocean asks of an engine.
  - The sources are listed in `README.md` alone; `[n]` in `docs/` is their number. A new source goes to the end of the list, or the numbers in all the files change.
- This file is in English.
- No author, tool or model names in any file.
