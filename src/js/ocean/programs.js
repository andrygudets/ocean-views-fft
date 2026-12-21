/* Программы симуляции (слой ocean): спектр, FFT, якобиан, пена, шлейфы, зонд поверхности. */
const progInit  = program('init',    FS_VS, INIT_FS);
const progFFTFirst = program('fft-first', FS_VS, FFT_FIRST_FS);   /* первый проход по X со сдвигом по времени */
const progFFT   = program('fft',     FS_VS, FFT_FS);
const progFFTLast  = program('fft-last',  FS_VS, FFT_LAST_FS);    /* последний проход по Z со сборкой */
const progJac   = program('jac',     FS_VS, JAC_FS);   /* составляющие сглаженного якобиана */
const progFoam  = program('foam',    FS_VS, FOAM_FS);
const progProbe = program('boat-probe',   FS_VS, PROBE_FS);
const progPlume = program('plume',   FS_VS, PLUME_FS);                /* шлейфы водяной пыли */
