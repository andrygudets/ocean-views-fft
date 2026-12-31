/* Scene programs: water, floor, sky, waterline at the lens, spray fog and its compositing. */
/* The water by the side it is seen from, on one description of its surface (scene/watersurface.glsl). progWater, progWaterGlow — from the air, without and with the night glow of the plankton: over the screen, each pixel once. The mesh is
   drawn before them by a light pass (progWaterPlace), which writes the cell and the triangle of the pixel: drawn by triangles, the long shader counted 1.3–1.4 times more points than are seen (numpy), for a card counts
   them by 2 × 2 and throws away what is outside a triangle. progWaterBelow — from the water, by triangles. With the lens in the surface both draw, each the pixels whose rays start on its side (pixelStartsUnder,
   common/waterline.glsl); the light pass then leaves out the other side (progWaterPlaceNear). progWaterWire — the mesh in the wire mode */
const WATER_GLOW = 'const bool WATER_GLOW = true;';
if (!WATER_FS.includes(WATER_GLOW)) fail('water.frag: WATER_GLOW');
/* A page without things has no objects in the water: the search for them is left out of its programs. It takes the most registers of all, and a card reserves them for every pixel */
const WATER_OBJECTS = 'const bool WATER_OBJECTS = true;';
if (!WATER_FS.includes(WATER_OBJECTS)) fail('watersurface.glsl: WATER_OBJECTS');
const WATER_SKEW = 'const bool WATER_SKEW = true;', skewless = fs => fs.replace(WATER_SKEW, WATER_SKEW.replace('true', 'false'));   /* the water seen from the air leaves the skew of the waves out (scene/watersurface.glsl) */
if (!WATER_FS.includes(WATER_SKEW)) fail('watersurface.glsl: WATER_SKEW');
const NOISE_LAYER = '#define NOISE_LAYER 0';
if (!WATER_FS.includes(NOISE_LAYER)) fail('noise.glsl: NOISE_LAYER');
const waterBare = fs => fs.replace(WATER_OBJECTS, WATER_OBJECTS.replace('true', 'false')), waterText = fs => THINGS ? fs : waterBare(fs);
const progWater = program('water', SKY_VS, skewless(waterText(WATER_FS)).replace(NOISE_LAYER, NOISE_LAYER.replace('0', '1')).replace(WATER_GLOW, WATER_GLOW.replace('true', 'false')));
yield;   /* a step of the start: here a page may show how far it is (createOceanSteps, build.py) */
/* With a host too most of the water is drawn without the search: only the cells that may show an object (scene/nodemarks.frag) are left to the program that has it, and while there is none, not even those: both take 80 registers, but the search makes the code longer and its fetches wait */
const progWaterBare = THINGS ? program('water, bare', SKY_VS, waterBare(progWater.src.fs)) : null;
yield;
const progWaterGlow = program('water, glow', SKY_VS, skewless(waterText(WATER_FS)).replace(NOISE_LAYER, NOISE_LAYER.replace('0', '1')));
yield;
const progWaterGlowBare = THINGS ? program('water, glow, bare', SKY_VS, waterBare(progWaterGlow.src.fs)) : null;
yield;
const progWaterPlace = program('water: place', WATERPLACE_VS, WATERPLACE_FS), progWaterNodes = program('water: nodes', FS_VS, WATERNODES_FS);
const PLACE_NEAR = '#define PLACE_NEAR 0';
if (!WATERPLACE_FS.includes(PLACE_NEAR)) fail('waterplace.frag: PLACE_NEAR');
const progWaterPlaceNear = program('water: place, near', WATERPLACE_VS, WATERPLACE_FS.replace(PLACE_NEAR, PLACE_NEAR.replace('0', '1') + '\nuniform float uUnder;\n' + WATERLINE));
/* The foam, before the water. The water only mixes it in */
const progWaterFoam = program('water: foam', FS_VS, waterText(WATERFOAM_FS));
yield;
const progWaterBubbles = program('water: bubbles', FS_VS, waterText(WATERBUBBLES_FS));   /* under it, a point for 4 × 4 pixels */
const progWaterBelow = program('water, below', WATER_VS, waterText(WATERBELOW_FS)), progWaterWire = program('water, wire', WATER_VS, WATERWIRE_FS), progWaterBelowBare = THINGS ? program('water, below, bare', WATER_VS, waterBare(WATERBELOW_FS)) : null;
yield;
/* The same three with the light of the lamps of a host (common/lamps.glsl), by the usual program, which knows nothing of lamps. Over the screen both draw while a lamp shines, each its own cells of the mesh: the heavier
   one those where the light may be seen, by the marks at the nodes (progLampMark). By the triangles it stands in place of the usual one. A host without things has none.
   What stands in the water is in the same map: the floor and the objects of the host (below) and the particles (webgl/scene/underwater.js) */
const WATER_LAMPS = '#define WATER_LAMPS 0';
if (!WATER_FS.includes(WATER_LAMPS)) fail('watersurface.glsl: WATER_LAMPS');
const waterLit = THINGS ? new Map([progWater, progWaterGlow, progWaterBelow].map(p =>
  [p, program(p.label + ', lamps', p.src.vs, p.src.fs.replace(WATER_LAMPS, WATER_LAMPS.replace('0', '1') + LAMPS_COMMON))]))  : null;
if (waterLit){ waterLit.set(progWaterBare, waterLit.get(progWater)); waterLit.set(progWaterGlowBare, waterLit.get(progWaterGlow)); waterLit.set(progWaterBelowBare, waterLit.get(progWaterBelow)); }

yield;
const progWaterMap = program('watermap', FANROWS_VS, WATERMAP_FS);   /* map of the water in the frame */
const NODES_LAMPS = '#define NODES_LAMPS 0';
if (!NODES_FS.includes(NODES_LAMPS)) fail('nodes.frag: NODES_LAMPS');
const progNodes = program('nodes', FANROWS_VS, waterLit ? NODES_FS.replace(NODES_LAMPS, NODES_LAMPS.replace('0', '1') + '\n' + BEND + LAMPS_COMMON) : NODES_FS);   /* map of the nodes of the water mesh; what lamps light there too */
const LAMPMARK_LAMPS = '#define LAMPMARK_LAMPS';
if (!LAMPMARK_FS.includes(LAMPMARK_LAMPS)) fail('lampmark.frag: LAMPMARK_LAMPS');
const progLampMark = waterLit ? program('lampmark', FS_VS, LAMPMARK_FS.replace(LAMPMARK_LAMPS, BEND + LAMPS_COMMON)) : null;   /* at which of them the light of lamps is seen */
const progFloor = program('floor',   FLOOR_VS, FLOOR_FS);
/* The same floor for the picture that the water looks into (webgl/scene/ground.js) */
const FLOOR_PICTURE = '#define FLOOR_PICTURE 0';
if (!FLOOR_FS.includes(FLOOR_PICTURE) || !FLOOR_VS.includes(FLOOR_PICTURE)) fail('floor: FLOOR_PICTURE');
const pictured = (s, more = '') => s.replace(FLOOR_PICTURE, FLOOR_PICTURE.replace('0', '1') + '\n' + more), progGround = program('ground', pictured(FLOOR_VS, BEND), pictured(FLOOR_FS));
const FLOOR_LAMPS = '#define FLOOR_LAMPS 0';
if (!FLOOR_FS.includes(FLOOR_LAMPS)) fail('floor.frag: FLOOR_LAMPS');
if (waterLit) waterLit.set(progGround, program('ground, lamps', progGround.src.vs, progGround.src.fs.replace(FLOOR_LAMPS, FLOOR_LAMPS.replace('0', '1') + '\n' + BEND + LAMPS_COMMON)));
if (waterLit) waterLit.set(progFloor, program('floor, lamps', FLOOR_VS, FLOOR_FS.replace(FLOOR_LAMPS, FLOOR_LAMPS.replace('0', '1') + '\n' + BEND + LAMPS_COMMON)));
yield;
const progSky   = program('sky',     SKY_VS, SKY_FS);
const progWaterline = program('waterline', FS_VS, WATERLINE_FS);   /* waterline at the near plane */
const progFog   = program('sprayfog', SKY_VS, SPRAYFOG_FS);           /* spray fog, half resolution */
const progFogComp = program('fogcomp', SKY_VS, FOGCOMP_FS);           /* compositing the spray fog */
const progAA    = program('aa', FS_VS, AA_FS);                        /* edge smoothing of the finished frame */
/* Shafts under water with the glow of the water around the lamps of a host, and what lays the light of this glow over the frame (webgl/scene/underwater.js) */
const SHAFT_LAMPS = '#define SHAFT_LAMPS 0';
if (!UNDERSHAFT_FS.includes(SHAFT_LAMPS)) fail('undershaft.frag: SHAFT_LAMPS');
const progShaftLit = waterLit ? program('undershaft, lamps', SKY_VS, UNDERSHAFT_FS.replace(SHAFT_LAMPS, SHAFT_LAMPS.replace('0', '1') + '\n' + BEND + LAMPS_COMMON)) : null;
const progShaftComp = waterLit ? program('shaftcomp', SKY_VS, SHAFTCOMP_FS) : null;
/* Things in the water (webgl/scene/things.js, objects.js) */
/* It counts a pixel per object, so the light of the lamps stands in its one program */
yield;
const OBJSEE_LAMPS = '#define OBJSEE_LAMPS';
if (!OBJSEE_FS.includes(OBJSEE_LAMPS)) fail('objsee.frag: OBJSEE_LAMPS');
const progObjSee = THINGS ? program('objsee', OBJSEE_VS, OBJSEE_FS.replace(OBJSEE_LAMPS, BEND + LAMPS_COMMON)) : null;
const progObjMarks = THINGS ? program('objmarks', OBJMARKS_VS, OBJMARKS_FS) : null, progNodeMarks = THINGS ? program('nodemarks', FS_VS, NODEMARKS_FS) : null;
const progObjPack = program('objpack', SKY_VS, OBJPACK_FS);
/* What the engine of a host has drawn itself: over the frame, and with the light of the lamps in the pictures of the water (webgl/three/adapter.js) */
const HOST_LAMPS = '#define OBJECT_LAMPS 0', HOSTLIT_LAMPS = '#define HOSTLIT_LAMPS';
if (!HOSTOBJECTS_FS.includes(HOST_LAMPS)) fail('hostobjects.frag: OBJECT_LAMPS');
if (!HOSTLIT_FS.includes(HOSTLIT_LAMPS)) fail('hostlit.frag: HOSTLIT_LAMPS');
const progHostObjects = host.engine ? program('objects of the host', SKY_VS, HOSTOBJECTS_FS) : null, progHostLit = host.engine ? program('objects of the host: lamps', FS_VS, HOSTLIT_FS.replace(HOSTLIT_LAMPS, BEND + LAMPS_COMMON)) : null;
if (progHostObjects) waterLit.set(progHostObjects, program('objects of the host, lamps', SKY_VS, HOSTOBJECTS_FS.replace(HOST_LAMPS, HOST_LAMPS.replace('0', '1') + '\n' + BEND + LAMPS_COMMON)));
/* Noise tile of the foam pattern (scene/noisetile.frag): RGB10_A2 512² with mip levels, 1.4 MB, drawn once here */
const noiseTex = gpuTexTile('rgb10a2', 512);
const progNoise = program('noisetile', FS_VS, NOISETILE_FS);
gpuPass({ prog: progNoise, target: gpuTarget([noiseTex], 512, 512) });
gpuMips(noiseTex);
/* The values of a noise in space at the corners of its cells, 64 to a side, then they repeat, 256 KB: the flying spray, the plankton along the rays and the Milky Way read them (mistNoise, common/noise.glsl) */
const MIST_N = 64, mistCells = (() => {
  const cells = new Uint8Array(MIST_N ** 3), k1 = 1597334673, k2 = 3812015801, k3 = 2798796415;
  for (let z = 0, i = 0; z < MIST_N; z++) for (let y = 0; y < MIST_N; y++) for (let x = 0; x < MIST_N; x++) cells[i++] = Math.imul(Math.imul(x, k1) ^ Math.imul(y, k2) ^ Math.imul(z, k3), k1) >>> 24;
  return cells;
})(), mistTex = gpuTexCube(MIST_N, mistCells);
