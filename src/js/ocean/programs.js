/* Simulation programs (ocean layer): spectrum, FFT, Jacobian, foam, plumes, surface probe. */
const progInit  = program('init',    FS_VS, INIT_FS);
const progFFTFirst = program('fft-first', FS_VS, FFT_FIRST_FS);   /* first pass along X with the time shift */
const progFFT   = program('fft',     FS_VS, FFT_FS);
const progFFTLast  = program('fft-last',  FS_VS, FFT_LAST_FS);    /* last pass along Z with the assembly */
const progJac   = program('jac',     FS_VS, JAC_FS);   /* components of the smoothed Jacobian */
const progBreakMask = program('breakmask', FS_VS, BREAKMASK_FS);   /* breaking mask: the smooth breaking field by mip levels */
const progFoam  = program('foam',    FS_VS, FOAM_FS);
const progProbe = program('boat-probe',   FS_VS, PROBE_FS);
const progPlume = program('plume',   FS_VS, PLUME_FS);                /* sea spray plumes */
