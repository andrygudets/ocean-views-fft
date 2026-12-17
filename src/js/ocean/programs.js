/* Все программы демо: симуляция, сцена, брызги, зонд лодки. */
const progInit  = program('init',    FS_VS, INIT_FS);
const progTime  = program('time',    FS_VS, TIME_FS);
const progFFT   = program('fft',     FS_VS, FFT_FS);
const progComb  = program('combine', FS_VS, COMB_FS);
const progFoam  = program('foam',    FS_VS, FOAM_FS);
const progWater = program('water',   WATER_VS, WATER_FS);
const progFloor = program('floor',   FLOOR_VS, FLOOR_FS);
const progSky   = program('sky',     SKY_VS, SKY_FS);
const progTF    = program('spray-update', PART_TF_VS, PART_TF_FS, ['vPos', 'vVel']);
const progPart  = program('spray-draw',   PART_VS, PART_FS);
const progProbe = program('boat-probe',   FS_VS, PROBE_FS);
