/* Scene programs: water, floor, sky, waterline at the lens, spray fog and its compositing. */
const progWater = program('water',   WATER_VS, WATER_FS);
const progFloor = program('floor',   FLOOR_VS, FLOOR_FS);
const progSky   = program('sky',     SKY_VS, SKY_FS);
const progWaterline = program('waterline', FS_VS, WATERLINE_FS);   /* waterline at the near plane */
const progFog   = program('sprayfog', SKY_VS, SPRAYFOG_FS);           /* spray fog, half resolution */
const progFogComp = program('fogcomp', SKY_VS, FOGCOMP_FS);           /* compositing the spray fog */
const progAA    = program('aa', FS_VS, AA_FS);                        /* edge smoothing of the finished frame */
/* Noise tile of the foam pattern (scene/noisetile.frag): RGB10_A2 512² with mip levels, 1.4 MB, drawn once here */
const noiseTex = gpuTexTile('rgb10a2', 512);
gpuPass({ prog: program('noisetile', FS_VS, NOISETILE_FS), target: gpuTarget([noiseTex], 512, 512) });
gpuMips(noiseTex);
