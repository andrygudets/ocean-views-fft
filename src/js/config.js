/* Model constants: sizes of the FFT grids, cascade bounds, water mesh, particles. */
const N = 256, G = 9.81;
const L1 = 1000, L2 = 100;                 /* sizes of the two cascades, m */
const KCUT = 2 * Math.PI / L2 * 4;         /* wave number boundary between the cascades */
const KMAX2 = Math.PI * N / L2 * 0.95;     /* upper bound of the second cascade */
/* Water and floor mesh: radial, in camera coordinates (azimuth and angle below the horizon). */
const RAD_COLS = 192;                      /* cells along the azimuth */
const RAD_ROWS = 240;                      /* cells along the angle below the horizon */
const RAD_RMAX = 3500;                     /* far radius of the mesh, m */

/* Jacobian smoothing for foam, breaking and spray: mip level of the fine cascade.
   Level 5 = 32 cells = 12.5 m: wave crests longer than ~25 m decide, ripples do not count. */
const FOAM_LOD = 5;
/* Scene shader output: 1 — tone mapping and gamma in the shader (tone(), the page's RGBA8 frame); 0 — linear
   HDR brightness with no curve: the host engine (three.js, Babylon.js) takes over tone mapping and colour space. */
const TONE_OUT = 1;
/* Floor tile (scene/floortex.js, scene/floortex.frag): FT_N x FT_N cells per period of FT_T m (cell 25 cm),
   repeats across the world and is read at three scales (common/scene.glsl). FT_N is a power of two. */
const FT_N = 512, FT_T = 128;
