**English** | [Русский](rendering.ru.md)

# Rendering: the frame, the meshes, the speed

How a frame is put together on WebGL2 (§1–6) and on WebGPU (§7), what keeps it cheap (§8), and what the ocean asks of an engine (§9). What is computed and by which formulas is in [model.md](model.md), an overview in [README.md](../README.md).

Numbers in square brackets are the sources listed in [README.md](../README.md#sources). Paths of scripts are given relative to `src/`, those of shaders relative to `src/webgl/shaders/`, in §7 relative to `src/webgpu/shaders/`.

## 1. The frame of the pages on WebGL

The frame of the page on WebGPU is in §7.

1. Initial spectrum (`simulation/init.frag`): only when the wind, the fetch, the swell or the floor changes.
2. Wave simulation: 7 passes for all three cascades and one more per cascade. They lie side by side in one 768×256 texture,
   and each pass computes them together. The inverse FFT is a radix-4 Stockham scheme, that is, two
   radix-2 stages per pass: at N = 256 this is 4 passes along X and 4 along Z.
   - The first pass along X (`simulation/fft_first.frag`) itself advances the phases in time (`timePack`) and makes up in the displacement for the smoothing of the B-spline (section 2).
   - The middle passes are `simulation/fft.frag`, the shared butterfly code is `common/fft.glsl`.
   - The last pass along Z (`simulation/fft_last.frag`) directly assembles the displacement, slopes and Jacobian
     into 3 targets, a run per cascade. The slopes and the Jacobian of the three cascades are layers of one texture array, the height and the mixed derivative, repeated in 16 bits, layers of another: the water and the spray fog filter them cheaply, and two samplers serve all.
   - A cascade has no waves outside its band of lengths, so the passes along X compute only the rows that hold waves, about half of them (`simRows`, `webgl/ocean/targets.js`).

   Eight fields (height, two displacements, two slopes, three derivatives for the Jacobian) are packed into
   four complex numbers and go through one FFT into two textures. The initial spectrum takes 16 bits: each wave is 0.02 % higher or lower by that, the same in every frame. Displacements are in 32 bits (in 16 the surface near the
   camera would jitter by 3–13 mm), slopes and the Jacobian are in 16 bits (error at most 4·10⁻⁴ and 6·10⁻⁴, numpy). The passes are merged so that there are fewer render
   target switches between small passes. N must be a power of four;
   the page checks this at load.
3. Mip levels of displacement and slopes.
4. Components of the smoothed Jacobian (`simulation/jac.frag`) and their mip levels ([model.md](model.md) §2.2); the fourth
   channel is the breaking mask ([model.md](model.md) §1.5).
5. Foam and the spray field (`simulation/foam.frag`, two outputs in one pass), the plume field
   (`simulation/plume.frag`) and the cells of the sea where there is any spray (`simulation/sprayseek.frag`): the fog of the spray is drawn only in that part of the frame.
6. Probe below the boat and above the camera (`boat/probe.frag`).
7. Waterline on the lens (`scene/waterline.frag`): only when the lens can touch the water
   ([model.md](model.md) §4.4).
8. Before the scene: the cloud field (`scene/clouds.frag`, 8-bit, 256² or more, only under cloud cover, [model.md](model.md) §4.3) and, once when the
   floor is switched on or becomes another one, the floor tile (`scene/floortex.frag`, [model.md](model.md) §4.2) and, if it has one, its map of heights (`scene/floormap.frag`). Then the map of the water in the frame,
   its turbidity and foam (`scene/watermap.frag`), only when the floor, an object or a lamp needs it, and the nodes of the mesh (`scene/nodes.frag`, section 2). Then the objects: which of them are seen and how finely (`scene/objsee.frag`), and where the waves may show them (`scene/objmarks.vert`, `scene/nodemarks.frag`), [model.md](model.md) §4.7. With the camera at or under the water:
   the focusing of the light by the waves (`scene/sunmap.frag`) and the shafts and plankton along the rays (`scene/undershaft.frag`), [model.md](model.md) §4.4.
9. Scene: floor, solid objects, water, sky, spray fog, particles in the water ([model.md](model.md) §4.4). Under water, right at the
   water surface and in wireframe mode the floor and the objects are drawn straight into the frame; for an eye in the air they are drawn before into a picture of their own, and the water shader takes from it what its refracted ray meets ([model.md](model.md) §4.2). The sky is drawn after
   the water, at the far depth: the early depth test discards it where there is already water.
   From above the water is drawn in two steps. The mesh is drawn first by a light shader (`scene/waterplace.frag`), which
   writes the cell and the triangle of each pixel, 4 bytes; at the end the water shader goes over the screen once per pixel and finds the
   place on the triangle by the ray of the pixel. So it does not count the extra points at the edges of the triangles: a card
   counts points by 2×2. The view from below has a shader of its own (`scene/waterbelow.frag`) and is drawn by triangles;
   with the camera at the surface both shaders draw, each its side of the waterline. What the two sides share is in `scene/watersurface.glsl`. The shader of the view from above is compiled
   in two variants (`webgl/scene/programs.js`): without the night glow of the plankton and with it. Between the light shader and the water shader the foam is drawn, by a program of its own over the screen (`scene/waterfoam.frag`, 4 bytes per pixel): the light shader marks the cells that may have foam or a breaking crest, and all other pixels leave
   before anything of the waves is counted. After it come the bubbles under the water, one point per 4×4 pixels (`scene/waterbubbles.frag`). The water shader only mixes them in, and under solid foam it looks for neither the reflection nor the floor and counts no sparkles. Wireframe mode has a small shader of its own (`scene/waterwire.frag`).
   The water seen from the air leaves the mixed derivative of the displacement out of its normal (`WATER_SKEW`): the eye does not see the difference. The foam, the bubbles and the view from below keep it.
   For the lamps there is a second one of each, except the wireframe (below).
   Under water four more passes soften the outlines of what is far ([model.md](model.md) §4.4).
10. Edge smoothing (`scene/aa.frag`). The scene is drawn into its own `RGBA8` texture with a 24-bit depth, and this pass writes
    it to the canvas. It works only where the depth has an edge: a crest against the water behind it
    or the sky. A crest is nearly horizontal and rises by a pixel in 10–20, so the pass follows the step along the edge up to 16 pixels to each side and mixes the colours by the line between its ends:
    morphological antialiasing [51], but by the depth. Sun glitter, ripples and foam texture stay sharp. In wireframe mode all lines are smoothed, by FXAA [37].

While a lamp shines ([model.md](model.md) §4.6), the frame changes in three places:

- The water from above is drawn by two programs. Before the light shader of the mesh the pass `scene/lampmark.frag` marks the nodes where the light of the lamps is seen, and `scene/waterplace.frag`
  writes the mark with the cell. Then both programs go over the screen: the one with the light of the lamps draws the marked cells, the usual one all the others. So the longer
  shader counts only the pixels where its light may be seen.
- With the camera at or under the water the pass of the shafts (`scene/undershaft.frag`) also counts how the water glows in the light of the lamps, with the shafts that the waves make of it, by a second map of the
  focusing of the light. This light is added to the frame after the spray fog and the particles (`scene/shaftcomp.frag`), [model.md](model.md) §4.4.
- The water from below, all the water with the camera at the surface, the floor, the objects and the particles are drawn by programs with the light of the lamps if a lamp is near enough to be seen there.

When no water is in the frame, as in a look at the sky or, from under the water, at the floor, all that only the water shows is not computed: the ripples, the nodes and the mesh, the foam on the screen, the reflections, the picture of the floor and the
objects (`waterSeen`, `webgl/scene/render.js`). The waves, the foam and the spray of the sea go on.

The floor and the objects go by the approaches of WebGPU (§7). WebGL2 has no compute shaders and no calls whose size the card gives, so the processor does a part of the work:

- **The mesh of the floor.** When a floor appears, its heights are read back from the card once, and how strongly the ground bends is found from them (`webgl/scene/floorfield.js`). By the rule of `scene/floorsplit.wgsl` the processor halves the triangles (`webgl/scene/floormesh.js`) and gives the card ready vertices. The ground stands still, so the triangles are kept
  as a tree with their heights, and a frame only walks over it. From the same heights JavaScript answers at once how high the ground is at any point.
- **The objects** are drawn by the ocean itself (`webgl/scene/things.js`, `scene/objects.vert`, `scene/objects.frag`), with the light and the materials of WebGPU. The numbers of each stand in a texture, and one call draws all the copies of a form at one level of detail.
- **What is seen** the card finds for each object in every frame, but its answer reaches JavaScript one to three frames late. So JavaScript makes the lists of the calls by the last answers, with a margin, and the last word stays with the card: the vertex shader reads the answer of this very frame and leaves the object out or draws it smaller.
- **A change of the level of detail** goes over 0.4 s, point by point of the picture.
- **The physics of a floating buoy** is counted in JavaScript (`src/objects/buoy/buoyphysics.js`), by the heights of the water that are read back.

Quantities common to the whole frame (light of the sun or the moon, colours of the sky, irradiance that entered the water, the body of average water)
are computed once per frame in JavaScript (`common/scene/celestial.js`, `common/scene/env.js`) and passed to the shaders.

In the first frame the waterline pass and the floor pass are also drawn once (the floor into one pixel): their GPU
pipelines are built at load, not at the moment the camera first approaches the water or goes under it.

## 2. The water mesh

The waves are computed over the whole field, and the mesh draws only the visible water. The mesh is laid by the screen and
follows the size of the window (`radGrid`, `common/scene/radial.js`): a column for every 18 pixels of the width (`RAD_CELL`) and a row for every 9 pixels of the height, from the lower edge of the frame to the upper one or to the horizon. At 2880×1620 this is
160 × 180, at 1920×1080 108 × 120, at 3840×2160 212 × 240. A small window has at least 96 columns along its longer side and 110 rows (`RAD_LEAST`): with fewer the crests tremble. While a window is stretched, the mesh is rebuilt when a number has changed by 4 %. A row is a turn around the axis across
the view, not around the vertical, so the rows are horizontal lines of the screen at any tilt of the camera, and the point under the camera is a place like any other (`common/fan.glsl`). The columns
spread from the camera as a fan. At 2880×1620 this is 58–91 thousand triangles, at 1920×1080 26–41 thousand, one draw call. The mesh ends at 3500 m (`RAD_RMAX`). In wireframe mode the rows and the columns are visible.

The places of the rows follow one of two laws, and between them the mesh changes over smoothly with the tilt, the far rows last (`fanTh`, `common/fan.glsl`):

- looking down, the cells are squares on the screen;
- along the water, the step between the rows grows as the distance to the camera, and beyond about 9 heights of the camera as its square. A row then takes about two pixels of the screen, and at the horizon,
  where the waves are smoothed, more. With rows even on the screen few of them would be left at 15–120 m, and the triangles would cut the running crests: the crests tremble. Up to a tilt of 14° the rows
  do not move at all.

The number of the rows depends on the window alone and does not change with the camera: otherwise all of them would jump along the crests at every change.

Each cell is cut into two triangles along the diagonal that lies higher, that is, along the crest (`common/meshcell.glsl`). With one diagonal for all, every cell would cut the crests that run across it into a tooth.

Every frame the function `radFootprint` (`common/scene/radial.js`) fits the mesh to the view:

- the waves move the water aside and lift it, so the mesh is wider than the frame: more columns of the same step at the sides, up to 0.295 of those along the longer side of the window on each (`RAD_AROUND`; 254 in all at 2880×1620), and a longer way for the rows. When the columns are not
  enough, right at the water in a storm, the near rows become wider;
- the nodes stand evenly and do not depend on the wave under each of them: an uneven mesh makes teeth on the crests;
- the waves and the lean of a breaking crest move the water at the camera aside; this shift is taken back, one for all the nodes, and fades with
  the distance (`fanRest`, `common/fanrest.glsl`). The shift and the angle of a row are counted at the vertices of the pass (`scene/fanrows.vert`), a rectangle per row, and not at every node;
- when the lens can touch the water ([model.md](model.md) §4.4), the mesh covers both the view down and the view up:
  the union of the normal fit and the fit for the camera mirrored in the water plane.

The nodes are computed once per frame into textures, a texel per node (`scene/nodes.frag`): the place, the rest point, the
refracted ray. The mesh (`scene/water.vert`) and the search for objects in the water read them.

The pass of the nodes reads the displacement from the FFT textures at a mip level matched to the
cell size, and far away coarser than that, by the angle of the view to the water (`FAR_SOFT`): every small crest in its full height would stand before the next one and give a sharp edge of its own, 1–2 pixels high.
In a high sea this smoothing stops at a sixteenth of the length of the main wave, so the large waves keep their height up to the horizon. Far away a row of the mesh is deeper than a wave is long, and the crests between two rows would be lost.
So a node of a far row is lifted to the highest crest inside its row, as the camera sees it (`farTop`); the last row looks for crests up to 12 km, with the curvature of the Earth. The horizon in a storm is therefore bumpy. All this comes in
gradually as `Hs` grows from 2.5 to 6 m (`farKeep` in `common/scene/frame.js`, by eye).

A millimetre of displacement from a distance of 1 m is about one pixel, so near the camera (level below 1)
the read is more exact:

- all three cascades are read with a cubic B-spline [9]. The shortest waves span two to four
  texels, and with bilinear filtering they pulse in place instead of travelling. The spline itself smooths the waves; the spectrum of the displacement is divided by what
  it keeps of each wave (`simulation/fft_first.frag`), so the spline goes exactly through the texels. The height at a node then differs from the full sum of the waves by about 1 mm (numpy, wind 67 m/s).
  Fine detail remains in the normals of the fragment shader;
- all cascades are read per texel (`texelFetch`), and the blend weights are computed in the shader. The mesh travels
  with the camera, and the code does not depend on the precision of the hardware filter weights;
- the displacement of the first two cascades is stored in 32-bit textures if the extension `OES_texture_float_linear` is
  available. In 16-bit ones the rounding step at a displacement of several metres is 2–4 mm. The third cascade (displacements
  of centimetres) is stored in 16 bits: the step is at most 0.5 mm.

For breaking a node reads the direction and the strength, the breaking mask ([model.md](model.md) §1.5), from the ready texture `jacTex`.

The water fragment shaders (`scene/watersurface.glsl`) also read the slopes and the Jacobian of all cascades with a cubic
B-spline where a texel is larger than a pixel (`bsplineAt`). With bilinear filtering the slope breaks at texel
borders; the kinks stand still in the world, and the waves running through them make them visible as
stationary lines across the wind, dozens on screen near the camera. Far away ordinary filtering remains.

## 3. Detail by pixels

Each noise level checks how many pixels its detail covers and fades when the detail is smaller than
three pixels. The "metres per pixel" number comes from the derivative `fwidth`; for ripples and the glint it is the major axis of
the pixel footprint on the water, `max(|∂q/∂x|, |∂q/∂y|)`: `fwidth` adds the absolute values along the screen axes and overestimates
the footprint by a factor of 1.4–2. For the foam pattern the pixel size `fpS` is computed without derivatives, from the
distance, the angle of one pixel and the angle of the view to the large wave: derivatives jump at the edges of the mesh
triangles and change when the camera turns, and the foam texture switched on and off with them. Near the camera fine
details appear, far away there are no ripples and no shimmer, and unneeded levels are not computed. Foam, the bubbles in it,
ripples and sand work this way.

## 4. Camera on a boat

On the pages on WebGL the shader `boat/probe.frag` renders into a 3×1 pixel texture the displacement and slopes of the water below the boat (at
its rest point, which moves with the boat, §5) and the water height above the camera. The CPU reads them through a buffer without stalling the GPU
(PBO and fence). Below the boat the second cascade is read from mip level 3, that is, averaged over 14 m, and the third is not read:
the hull does not feel waves shorter than itself.

The inertia of the hull is replaced by a critically damped spring for each quantity:

```
a = w²·(target − x) − 2·w·u,   u += a·dt,   x += u·dt
```

`w` = 4 1/s for the height, 2.5 1/s for the horizontal shift and the roll. The spring turns a jump of the target
into a smooth acceleration, whereas first-order smoothing would pass a kink of the velocity into the camera. The horizon
tilts with the roll. The eyes are at a height from 2 to 12 m above the water (wheel or two-finger
pinch), 3 m by default. The boat goes where the camera looks, up to 8 m/s, and gains and loses speed slowly; it leaves no wake.

A measurement does not arrive every frame and describes the moment of the request, one to three frames before the read. The target velocity
is computed from the request times, and between measurements the target keeps moving at this velocity, no
more than 0.15 s ahead. Without this the camera would move in steps, and the velocity from the read times would be
noisy. On WebGPU the graphics card counts the same springs itself, on the waves of the same frame, and nothing is late (§7).

## 5. Moving over the sea

The camera travels over the sea (`common/scene/world.js`), and the mouse turns it on the spot. Forward is where the camera looks; the speed is 0.6 of the camera's distance per second,
from 3 to 150 m/s, and on the stick it grows with the square of the tilt. The camera moves on pause as well.

Nothing is loaded ahead or dropped behind. The waves, the foam patches, the bubbles and the spray are computed for a whole tile of 1000 m, which repeats without a
seam, so the foam ahead and behind already has its history. The floor, the plankton and the gusts do not follow that period: they are taken at the true point of the
world, and the camera passes them by.

A 32-bit float has steps of ~1 mm at 10 km from zero, and from 1 m above the water a millimetre is about a pixel. So the place of the camera is kept in JavaScript in
double precision, and the shaders get coordinates from an origin that follows the camera by whole kilometres: the tile does not notice the jump. The pattern of the
foam has details of millimetres and a zero of its own, moved to the camera when it is more than 2 km away; the pattern then changes in one frame, the patches stay. The
floor and the plankton are coarser: float steps do not show there up to ~30 km (estimate). When the wind turns, the rows of plankton and the gusts turn around the
camera: around the start, one degree would carry them by 175 m at 10 km.

The water height above the camera and the floor height under it arrive one to three frames late, so they are asked for the place the camera reaches in 0.05 s.

## 6. GPU self-test and fallback paths

This section is about the pages on WebGL.

The WebGL extension strings do not prove that the operations work: on some mobile drivers
`EXT_color_buffer_float` is enabled by force, yet filtering, writing or mip levels of certain
formats are still corrupted. So at load (`webgl/engine/probe.js`) the page tests each
operation it uses and reads the result back:

- FBO completeness, writing and reading of known values per channel for `RGBA32F`, `RGBA16F`, `RG16F`,
  `R16F`, `RGBA8`, `R8`;
- linear filtering: at the border of halves 0 and 1 a sample must give 0.5;
- `generateMipmap` and sampling of mip levels on a 256×256 texture with a linear gradient per channel:
  explicit `textureLod` of levels 1, 3, 5, 6 and 8 and implicit `texture()` with strong minification and `REPEAT`
  over negative coordinates, including after writing through MRT (`RGBA32F`/`RGBA16F`,
  `R16F`/`R8` and `RG16F`/`R8`);
- anisotropy, strictly: a sine with a period of 16 texels along y and different channel phases at a slope of
  16 texels per pixel; both `aniso = 1` and `aniso = 8` must give a mean of 0.5 in each channel,
  including on MRT textures;
- the integer hash (compared against JS) and `exp`/`sqrt`; the `highp` precision is written into the report.

Formats and paths are chosen by the result: displacement is `RGBA32F` only if the format passes
filtering and mip levels, otherwise `RGBA16F`; normals and the Jacobian `RGBA16F` or `RGBA32F`; foam with bubbles
`RG16F` or `RGBA16F`/`RGBA32F`; the spray field `R8` or `RGBA8`; plumes `RG16F`, `RGBA16F`,
`RGBA32F` or an encoded `RGBA8` (density/4 and age/10, with explicit subtraction of the density step
on decay). If a format is not linearly filterable,
manual bilinear sampling with four `texelFetch` is switched on in the plume shader; if mip levels
do not work, they are not created and `genMips` skips them, and the smoothed Jacobian (`simulation/jac.frag`)
takes only the coarse cascade (`uJacNrm`, `uJacDisp`), because the second one cannot be averaged without mip level 3;
anisotropy is switched on only for a format that passed the strict test. Before writing to `RGBA8`,
`tone()` and the spray fog shader discard `NaN` and `Inf`, which the driver otherwise turns into coloured
garbage per channel.

A short list of the chosen formats and options is shown in grey at the bottom of the expanded panel, after the
description of the controls (`#gpuinfo`).

## 7. The page on WebGPU

`bin/ocean-three-webgpu.html` draws the same sea. The spectrum, the scenes, the optics of the water, the light and the rule of the eye are the same code (`src/common/`). The difference is that the graphics card itself decides what has to be drawn, in the very frame it is drawn in.

- **The simulation is counted by compute shaders.** The inverse FFT of the three cascades takes two passes in place of ten: one along X, only over the lines that hold waves (`simulation/wavesx.wgsl`), one along Z, which also assembles the displacement, the slopes and the Jacobian
  (`simulation/wavesz.wgsl`). The smoothed Jacobian, the foam, the plumes, the ripples and the mip levels are compute shaders too.
- **The camera is counted after the waves** (`scene/camera.wgsl`): the boat with its springs, the height of the water above the eye, the ground under it, the even grid of the frame at whose nodes the haze, the lamps and what is seen in the water are found. So the camera stands on the water of this very frame, where the pages on WebGL read the water one to three frames
  late (§4, [model.md](model.md) §4.4). The same shader writes how much the later passes have to draw: those for an eye in the air draw nothing while the eye is in the water, and the other way round. While the surface cannot be in the frame, nothing of it is counted: its ripples and its triangles are not even asked for (`surfaceMaySee`, `webgpu/scene/seen.js`), and its other passes get the size 0 from the card. The waves, the foam and the spray go on. Read back is only what changes slowly: the depth of the eye, by which it gets used to the light, the ground under the camera and its direction for the marks of the reefs.
- **The surface of the water is made of triangles that stand in the sea** (`scene/split.wgsl`). The first ones have their corners at the nodes of the coarse grid of the FFT, 125 m apart. Every frame the card halves them by the longest side, two levels in one step, down to 6 cm, where the waves
  would leave a straight side by too many pixels; where a crest falls over it is twice as exact, on the ridge of a large wave one and a half times, on calm slopes the triangles stay large. Only what is in the frame is divided, with a margin for the waves. How strongly the waves bend is held for the three cascades in a table with the largest value of
  every square of 1, 2, 4… cells; a middle of a side is judged by the largest value around it, so the triangles on both sides of it agree and no hole opens. A new corner grows out of the middle of its side: nothing jumps. The mesh of §2 stands by the screen; this one does not slide over the waves when the camera moves.
- **The floor is divided in the same way** (`scene/floorsplit.wgsl`), dense on slopes, edges and ridges, sparse on even sand, down to 25 cm, the cell of the tile. The ridges of the sand are laid out by the mesh only near by, to about 15 m; farther off they are seen by their light alone, which every pixel counts from the relief. The ground stands still, so how strongly it bends is found once, when the floor appears. The first triangles stand 128 m apart, at the corners of the tile. The mesh is made
  twice: for an eye in the water, and for the picture that the water shows to an eye in the air; that one has larger pixels and gets a coarser mesh.
- **What is seen is found by the card**: where the floor is seen in the water (`scene/floorseen.wgsl`), which objects are seen and how fine they are drawn (`scene/objsee.wgsl`), all by the rule of [model.md](model.md) §4.7. The floor under the water gets no triangle in a frame in which nobody notices it, as in a storm that has raised the silt; for an eye in the water it goes only as far as it differs from the water. The answers hold for the frame they are asked in.
- **The physics of a floating buoy**, with its rope and its anchor, is a compute shader (`src/objects/buoy/physics.wgsl`). The buoy and its lamp take their places from it, nothing of them is read back.
- **First what is seen, then its light.** The first pass writes for each pixel which triangle of the water stands there; the objects and, for an eye in the water, the floor write only their depth. After that each pixel of an object or of the floor is lit once: what is hidden costs no light.
- **What the pixels of a triangle of the water share is counted once for it** (`mainStay`, `scene/split.wgsl`): the weights of its three corners and their steps across the screen. A pixel only adds them up to find its place in the sea.
- **What changes slowly is counted once for 4×4 pixels** (`scene/slow.wgsl`): the slopes of the two long cascades, the gusts and the patches of the water. The water, its foam and its bubbles share it. Far away, where the waves are short on the screen, and at the edges of crests every pixel counts for itself.
- **The water from above is drawn by five programs**: plain water, with foam, with a look into the water, with reflected objects, with the light of the lamps. Each triangle is given to the simplest one that shows all that may be there (`scene/cells.wgsl`, `scene/kinds.wgsl`). They leave the mixed derivative of the displacement out of the normal, except where it is ready for 4×4 pixels: the eye does not see the difference.
- **The noise of the flying spray, of the plankton in the rays under water and of the Milky Way** comes from a small volume texture that repeats after 64 cells (`mistNoise`, `common/noise.wgsl`), as on the pages on WebGL.
- **The frame holds linear brightness** in `RG11B10F`, 4 bytes a pixel, or in `RGBA16F` where the card cannot draw into it, and the tone curve comes in the last pass, together with the smoothing of the edges (`scene/aa.wgsl`): the glow of a lamp adds up without being cut off at white. Such numbers have steps of 1.6 % in red and green and of 3 % in blue, so the shaders round the colour themselves, up or down by chance (`frameStep`, `common/tone.wgsl`): the gradients of the sky keep no bands.
- **The objects are drawn by the ocean itself**, in the light of the sun, the sky, the water and the lamps of the frame (`scene/objects.wgsl`); of three.js only the geometry and the matrices are used, its core alone is in the page.

The page asks for no self-test (§6): WebGPU itself says what the card can do. Where the card cannot write the small formats or filter 32-bit textures, larger or 16-bit ones stand in their place, and without the compression BC the textures stay as they were drawn. All programs are built while the bar of the start is shown.

## 8. What keeps a frame cheap

The same ideas serve both kinds of the ocean:

- **Nothing is counted that nobody sees.** The floor and the objects are asked for only where the eye would notice them ([model.md](model.md) §4.7), the water only while it may be in the frame, the reflections only where a ray may meet an object, the smallest detail only as large as a pixel shows it (§3).
- **What is common is counted once**: for the frame in JavaScript, for a node of the mesh, on WebGPU for a triangle and for 4×4 pixels, under water for the four pixels whose blur is found together (`scene/softsmall.frag`).
- **The water pixel goes to the simplest program that is right for it.** A graphics card reserves registers for the fullest place of a shader, also for a branch that is never taken, and the fewer it needs, the more pixels it works on at once. So the glow of the plankton, the search for reflections and the lamps
  are separate programs, the foam is drawn before the water by a program of its own, and what has to wait inside a shader is packed or counted again from a smaller number (`again`, `scene/watermesh.glsl`; `pixelAnew` on WebGPU). On a Radeon 680M the water takes 80 registers on WebGL, 96 with lamps, and 64 to 96 on WebGPU.
- **Noise in space is read, not computed.** The spray and the plankton take 10 to 16 steps for each ray; a texture of 64³ bytes stands in place of eight hashes at every step, and the Milky Way reads it too.

On WebGPU the processor may hold the card up as well. Every call has to pass the checks of the browser, and a compute call whose size the card itself gives (`dispatchWorkgroupsIndirect`) is dear: Chrome checks each one by a small compute call of its own, about 0.08 ms of the processor (Chrome 159). Hence two rules:

- **The meshes of the water and the floor are divided by calls of a fixed size.** A call has 16,384 lanes for the water and 4,096 for the floor. Each lane takes its share of the list, however long it is, and leaves at once when there is none; a triangle is halved twice in one call, so there are half as many calls.
  With four halvings in one call the two meshes took 1.2 ms more.
- **Whether the water may be in the frame is decided in JavaScript**, with a margin for the waves, before the ripples and the mesh are asked for.

At the start view, 2880×1620 on an integrated Radeon 680M, `bin/ocean-three-webgpu.html` runs at about 68 frames per second (Chrome 159, December 2026).

## 9. What the ocean asks of an engine

The ocean on WebGL2 can stand in the frame of an engine. It draws the water, the sky, the spray, the floor, the reefs and the buoys itself; the engine gives it a context, a frame, a camera and lamps. The functions are described in `webgl/api.js`, and `webgl/three/adapter.js` joins them to three.js: `bin/ocean-three-webgl.html` is drawn so.
The ocean on WebGPU draws a whole frame by itself and has no such parts for an engine.

The engine gives:

- **A WebGL2 context** with `EXT_color_buffer_float`: `createOcean(gl, { fail, L, engine: true })`. The passes of the ocean change the state of the context, so after them the engine sets its own anew (`resetState` in three.js).
- **The camera**: its matrices of projection and of view, in metres, with y up. They stand in local coordinates, the world minus `origin`, which moves by whole kilometres; far from the start 32 bits would not hold the world.
- **The target of the frame**: colour in linear brightness, with highlights far above 1, and a depth. 11, 11 and 10 bits are enough (`R11F_G11F_B10F`), for the shaders of the ocean round to their steps; 16-bit floats serve as well. The ocean takes it while it is bound: `bound(w, h)`.
- **The lamps** besides the sun and the moon: points with a place, a colour and a power, at most 8 of them in a frame.
- **The last pass**: the smoothing of the edges (`edges`) and a tone curve, for the frame is linear.

A frame goes in this order:

1. `update` — a step of the sea.
2. `prepare` — the frame `F` for the camera and the lamps.
3. `planSolids` — which of the reefs and the buoys are seen, and which of the objects that the engine draws itself.
4. `drawPictures` — the pictures that the water looks into.
5. `drawSolids` — the floor and the objects, into the target of the engine.
6. The scene of the engine, and in it `parts`: the water, the sky, the spray, each with its shader, its textures and its numbers.
7. While the camera is in the water, the passes of `soft`, which soften the outlines of what is far, and after them the parts named in `soft.late`.
8. The last pass.

The ocean gives back:

- the light on the objects of the engine (`light`) and the lamps that light something in this frame, with their range (`F.lamps`);
- the heights of the water and of the floor at any points, the current and the wind (`medium`), and the lowest place of a camera over the floor (`floorLimit`).

**An object with a material of the engine** can stand in the water too. The engine tells its box and the colours of its six sides, draws it into the pictures for the water, with its vertices moved by `oceanBend` (`bend`), and the ocean does the rest: the haze, the refraction, the reflection. In three.js that is `addObject`. In wireframe mode such objects are not drawn.

The reefs and the buoys take their geometry and matrices from the core of three.js on all the pages (`common/objects/sea.js`), so an engine that shows them needs that core beside it.
