/* Model constants: sizes of the FFT grids, cascade bounds, water mesh, particles. */
const N = 256, G = 9.81;
/* Three cascades. The coarse tile is a square of L1 metres along the axes; the other two are smaller squares turned against it and against each other,
   so that their repeats do not line up in rows. A tile is given by a pair of integers (a, b): tile coordinates of the point p are
   (a·x + b·z, −b·x + a·z) / L1, its side is L1/√(a² + b²), its turn atan(b/a). With integers every tile closes over the period L1, which the
   foam, the Jacobian and the breaking mask live on. Light winds put nearly all their waves below 25 m: when these lived in one 100 m tile along the axes,
   its 35 repeats up to the horizon showed as rows. */
const L1 = 1000;
const TILES = [[1, 0], [2, 1], [11, -6]];              /* sides 1000 m, 447 m, 79.8 m; turns 0, 26.6°, −28.6° */
const TILE_M = TILES.map(t => L1 / Math.hypot(t[0], t[1]));
const KCUT = [2 * Math.PI / 25, 2 * Math.PI / 7];      /* wave number boundaries: longer than 25 m, 25–7 m, shorter than 7 m */
const KMAX3 = 2 * Math.PI / 0.82;                      /* the shortest wave: 0.82 m, the ripples go on from there */
/* Water mesh: radial, in camera coordinates (azimuth and angle below the horizon). */
const RAD_COLS = 96;                       /* cells along the azimuth; twice as many when the mesh is wider than ±1.5 rad
                                              (camera looking down): js/scene/radial.js */
const RAD_ROWS = 240;                      /* cells along the angle below the horizon */
const RAD_RMAX = 3500;                     /* far radius of the mesh, m */

/* Jacobian smoothing for foam, breaking and spray: mip level of the middle cascade.
   Level 3 = 8 cells = 14 m: wave crests longer than ~25 m decide, ripples do not count. The fine cascade (below 7 m) does not take part. */
const FOAM_LOD = 3;
/* Scene shader output: 1 — tone mapping and gamma in the shader (tone(), the page's RGBA8 frame); 0 — linear
   HDR brightness with no curve: the host engine (three.js, Babylon.js) takes over tone mapping and colour space. */
const TONE_OUT = host.engine ? 0 : 1;
/* Reflected rays of the nodes of the water mesh (js/scene/nodes.js): only objects of a host are looked for along them. host.reflected switches them on or off; without it they are on
   for a host with an engine. Off — no reflection of objects */
const REFLECTED = (host.reflected === undefined ? host.engine : host.reflected) ? 1 : 0;
const NODE_SLOPES = host.engine ? 1 : 0;   /* the nodes keep their normals too: by them it is known which waves may show an object (scene/mirror.frag) */
/* Floor tile (scene/floortex.js, scene/floortex.frag): FT_N x FT_N cells per period of FT_T m (cell 25 cm),
   repeats across the world and is read at three scales (common/scene.glsl). FT_N is a power of two. */
const FT_N = 512, FT_T = 128;
