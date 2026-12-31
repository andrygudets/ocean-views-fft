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
/* Water mesh: laid by the screen (common/scene/radial.js). */
/* A cell of the water mesh is RAD_CELL pixels of the frame wide, a row stands for every half of that: near the camera, in the view along the water, the cells come out as squares. So the mesh follows the window (radGrid,
   common/scene/radial.js). RAD_LEAST — columns along the longer side and rows that a small window has at least: with fewer the crests tremble and turn angular. RAD_AROUND — the margin on each side, at most, a share of the columns along the longer side: the waves move the water as far
   in a narrow window as in a wide one */
const RAD_CELL = 18, RAD_LEAST = [96, 110], RAD_AROUND = 0.295;
const RAD_RMAX = 3500;                     /* far radius of the mesh, m */

/* Jacobian smoothing for foam, breaking and spray: mip level of the middle cascade.
   Level 3 = 8 cells = 14 m: wave crests longer than ~25 m decide, ripples do not count. The fine cascade (below 7 m) does not take part. */
const FOAM_LOD = 3;
/* Scene shader output: 1 — tone mapping and gamma in the shader (tone(), the page's RGBA8 frame); 0 — linear
   HDR brightness with no curve: the host engine (three.js, Babylon.js) takes over tone mapping and colour space. */
const TONE_OUT = host.engine ? 0 : 1;
/* 1 — things may stand in the water, and with them lamps: host.things, or a host with an engine. A page without them has none of their programs */
const THINGS = !!(host.engine || host.things);
/* Reflected rays of the nodes of the water mesh (webgl/scene/nodes.js): only things are looked for along them. host.reflected: false switches them off, then nothing but the sky is mirrored */
const REFLECTED = THINGS && host.reflected !== false ? 1 : 0;
const NODE_SLOPES = THINGS ? 1 : 0;   /* the nodes keep their normals too: by them it is known which waves may show an object (scene/nodemarks.frag) */
/* Floor tile (webgl/scene/floortex.js, scene/floortex.frag): FT_N x FT_N cells per period of FT_T m (cell 25 cm),
   repeats across the world and is read at three scales (common/scene.glsl). FT_N is a power of two. */
const FT_N = 512, FT_T = 128;
const SAND_N = 1024, SAND_SIDE = 1.5;   /* the tile of the coral sand near by (scene/rubble.frag): texels along a side, a power of two; its side, m */
