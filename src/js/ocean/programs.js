/* Все программы демо: симуляция, сцена, брызги, зонд лодки. */
const progInit  = program('init',    FS_VS, INIT_FS);
const progFFTFirst = program('fft-first', FS_VS, FFT_FIRST_FS);   /* первый проход по X со сдвигом по времени */
const progFFT   = program('fft',     FS_VS, FFT_FS);
const progFFTLast  = program('fft-last',  FS_VS, FFT_LAST_FS);    /* последний проход по Z со сборкой */
const progJac   = program('jac',     FS_VS, JAC_FS);   /* составляющие сглаженного якобиана */
const progFoam  = program('foam',    FS_VS, FOAM_FS);
const progWater = program('water',   WATER_VS, WATER_FS);
const progFloor = program('floor',   FLOOR_VS, FLOOR_FS);
const progSky   = program('sky',     SKY_VS, SKY_FS);
const progWaterline = program('waterline', FS_VS, WATERLINE_FS);   /* линия воды на ближней плоскости */
const progProbe = program('boat-probe',   FS_VS, PROBE_FS);
const progPlume = program('plume',   FS_VS, PLUME_FS);                /* шлейфы водяной пыли */
const progFog   = program('sprayfog', SKY_VS, SPRAYFOG_FS);           /* туман брызг, половинное разрешение */
const progFogComp = program('fogcomp', SKY_VS, FOGCOMP_FS);           /* наложение тумана брызг */
