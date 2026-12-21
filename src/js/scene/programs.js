/* Программы сцены: вода, дно, небо, линия воды на объективе, туман брызг и его наложение. */
const progWater = program('water',   WATER_VS, WATER_FS);
const progFloor = program('floor',   FLOOR_VS, FLOOR_FS);
const progSky   = program('sky',     SKY_VS, SKY_FS);
const progWaterline = program('waterline', FS_VS, WATERLINE_FS);   /* линия воды на ближней плоскости */
const progFog   = program('sprayfog', SKY_VS, SPRAYFOG_FS);           /* туман брызг, половинное разрешение */
const progFogComp = program('fogcomp', SKY_VS, FOGCOMP_FS);           /* наложение тумана брызг */
