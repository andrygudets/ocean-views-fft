/* Scene programs: water, floor, sky, waterline at the lens, spray fog and its compositing. */
/* Water in two programs: progWater — the usual view from above, without plankton; progWaterF — everything: a camera at or under the water, plankton */
const WATER_FULL = 'const bool WATER_FULL = true;';
if (!WATER_FS.includes(WATER_FULL)) fail('water.frag: WATER_FULL');
const progWater = program('water', WATER_VS, WATER_FS.replace(WATER_FULL, WATER_FULL.replace('true', 'false')));
const progWaterF = program('water, full', WATER_VS, WATER_FS);
const progWaterMap = program('watermap', FS_VS, WATERMAP_FS);   /* map of the water in the frame */
const progNodes = program('nodes', FS_VS, NODES_FS);   /* map of the nodes of the water mesh */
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
const progObjTile = host.engine ? program('objtile', SKY_VS, OBJTILE_FS) : null;
const progObjPack = host.engine ? program('objpack', SKY_VS, OBJPACK_FS) : null, progObjects = host.engine ? program('objects', SKY_VS, OBJECTS_FS) : null;
/* Noise tile of the foam pattern (scene/noisetile.frag): RGB10_A2 512² with mip levels, 1.4 MB, drawn once here */
const noiseTex = gpuTexTile('rgb10a2', 512);
gpuPass({ prog: program('noisetile', FS_VS, NOISETILE_FS), target: gpuTarget([noiseTex], 512, 512) });
gpuMips(noiseTex);
