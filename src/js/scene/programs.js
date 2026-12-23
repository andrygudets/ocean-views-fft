/* Scene programs: water, floor, sky, waterline at the lens, spray fog and its compositing. */
/* Water in three programs of one text. progWater, progWaterP — the usual view from above, without and with the plankton: over the screen, each pixel once. The mesh is drawn before them by a light pass
   (progWaterPlace), which writes the cell and the triangle of the pixel: drawn by triangles, the long shader counted 1.3–1.4 times more points than are seen (numpy), for a card counts them by 2 × 2 and throws away
   what is outside a triangle. progWaterF — by triangles, everything: a camera at or under the water, wire mode */
const WATER_FULL = 'const bool WATER_FULL = true;';
if (!WATER_FS.includes(WATER_FULL)) fail('water.frag: WATER_FULL');
const WATER_SCREEN = '#define WATER_SCREEN 0';
if (!WATER_FS.includes(WATER_SCREEN)) fail('water.frag: WATER_SCREEN');
const WATER_SCREEN_FS = WATER_FS.replace(WATER_SCREEN, WATER_SCREEN.replace('0', '1'));
const progWater = program('water', SKY_VS, WATER_SCREEN_FS.replace(WATER_FULL, WATER_FULL.replace('true', 'false')));
const progWaterP = program('water, plankton', SKY_VS, WATER_SCREEN_FS);
const progWaterPlace = program('water: place', WATERPLACE_VS, WATERPLACE_FS), progWaterNodes = program('water: nodes', FS_VS, WATERNODES_FS);
const progWaterF = program('water, full', WATER_VS, WATER_FS);

const progWaterMap = program('watermap', FANROWS_VS, WATERMAP_FS);   /* map of the water in the frame */
const progNodes = program('nodes', FANROWS_VS, NODES_FS);   /* map of the nodes of the water mesh */
const progFloor = program('floor',   FLOOR_VS, FLOOR_FS);
const progSky   = program('sky',     SKY_VS, SKY_FS);
const progWaterline = program('waterline', FS_VS, WATERLINE_FS);   /* waterline at the near plane */
const progFog   = program('sprayfog', SKY_VS, SPRAYFOG_FS);           /* spray fog, half resolution */
const progFogComp = program('fogcomp', SKY_VS, FOGCOMP_FS);           /* compositing the spray fog */
const progAA    = program('aa', FS_VS, AA_FS);                        /* edge smoothing of the finished frame */
/* Objects of a host with an engine (objectParts, js/scene/render.js) */
const progObjSee = host.engine ? program('objsee', FS_VS, OBJSEE_FS) : null;
const progMarker = host.engine ? program('marker', MARKER_VS, MARKER_FS) : null;
const progMirror = host.engine ? program('mirror', FS_VS, MIRROR_FS) : null;
const progObjPack = host.engine ? program('objpack', SKY_VS, OBJPACK_FS) : null, progObjects = host.engine ? program('objects', SKY_VS, OBJECTS_FS) : null;
/* Noise tile of the foam pattern (scene/noisetile.frag): RGB10_A2 512² with mip levels, 1.4 MB, drawn once here */
const noiseTex = gpuTexTile('rgb10a2', 512);
gpuPass({ prog: program('noisetile', FS_VS, NOISETILE_FS), target: gpuTarget([noiseTex], 512, 512) });
gpuMips(noiseTex);
