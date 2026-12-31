/* What every shader of the ocean may use: the numbers of common/config.js, the numbers of the frame (webgpu/engine/numbers.js), the textures and the samplers. A program keeps only what it reads (webgpu/engine/programs.js), so all of them stand here.
   In the frames and in the maps the row 0 is the lowest one of the picture, as the shaders count from the bottom to the top; the last pass turns the frame over (scene/aa.wgsl) */
const LODJ: f32 = ${FOAM_LOD.toFixed(1)};   /* level of the second cascade that foam, breaking and spray read */
const TILE1_M: f32 = ${L1.toFixed(1)};
const TILE2_M: f32 = ${TILE_M[1].toFixed(6)};
const TILE3_M: f32 = ${TILE_M[2].toFixed(6)};
/* A point of the water in the tiles of the second and of the third cascade, turned against each other */
fn tile2(p: vec2f) -> vec2f { return vec2f(dot(p, vec2f(${TILES[1][0].toFixed(1)}, ${TILES[1][1].toFixed(1)})), dot(p, vec2f(${(-TILES[1][1]).toFixed(1)}, ${TILES[1][0].toFixed(1)}))) / TILE1_M; }
fn tile3(p: vec2f) -> vec2f { return vec2f(dot(p, vec2f(${TILES[2][0].toFixed(1)}, ${TILES[2][1].toFixed(1)})), dot(p, vec2f(${(-TILES[2][1]).toFixed(1)}, ${TILES[2][0].toFixed(1)}))) / TILE1_M; }
const TEX_N: f32 = ${N.toFixed(1)};         /* side of the textures of the waves */
const TONE_OUT: f32 = 0.0;                  /* the frame holds linear brightness, the curve comes in the last pass (scene/aa.wgsl) */
const FT_N: f32 = ${FT_N.toFixed(1)};
const FT_T: f32 = ${FT_T.toFixed(1)};
const SAND_N: f32 = ${SAND_N.toFixed(1)};     /* the tile of coral sand: side in texels and in metres */
const SAND_SIDE: f32 = ${SAND_SIDE.toFixed(3)};
/* The rest of a division that is never negative; % of WGSL takes the sign of a */
fn mod1(a: f32, b: f32) -> f32 { return a - b * floor(a / b); }
fn mod2(a: vec2f, b: vec2f) -> vec2f { return a - b * floor(a / b); }
fn mod3(a: vec3f, b: vec3f) -> vec3f { return a - b * floor(a / b); }

override LAMPS: bool = false;   /* true — the program with the light of the lamps: it is another one beside the usual (gpuRenderBoth, webgpu/engine/numbers.js) */
var<private> pixel: vec4f;   /* middle of the pixel or of the texel that is counted; each entry sets it */
/* The same middle, counted anew. A compiler that sees the same sum at the start and at the end of a shader counts it once and keeps it all the way, with whatever is made of it: in the water that was seven registers. So a 0 is added that it cannot foresee:
   a height of the waves is never below 0 */
fn pixelAnew() -> vec2f { return vec2f(vec2i(pixel.xy) + select(0, 1, sea.hs < -5.0)) + 0.5; }

@group(0) @binding(AUTO) var<uniform> sea: Sea;
@group(0) @binding(AUTO) var<uniform> cam: Cam;
/* The way along the axis of the view to what stands at the depth z of the frame, m */
fn depthWay(z: f32) -> f32 { return cam.nearZ * cam.farZ / (cam.farZ - z * (cam.farZ - cam.nearZ)); }
/* Single numbers in a uniform buffer stand by fours */
fn lostVar(i: i32) -> f32 { return sea.lostVar[i >> 2][i & 3]; }
fn ripE(i: i32) -> f32 { return sea.ripE[i >> 2][i & 3]; }

@group(0) @binding(AUTO) var wrapS: sampler;     /* the texture repeats */
@group(0) @binding(AUTO) var clampS: sampler;    /* its edge goes on */
@group(0) @binding(AUTO) var grazeS: sampler;    /* repeats, anisotropic */

/* The waves: displacement of the cascades, xyz, m, and λJxz; slopes, λJxx, λJzz, a layer per cascade; λJxz and the height again; the Jacobian smoothed, with the mask of breaking */
@group(0) @binding(AUTO) var disp1T: texture_2d<f32>;
@group(0) @binding(AUTO) var disp2T: texture_2d<f32>;
@group(0) @binding(AUTO) var disp3T: texture_2d<f32>;
@group(0) @binding(AUTO) var wavesT: texture_2d_array<f32>;
@group(0) @binding(AUTO) var heightsT: texture_2d_array<f32>;
@group(0) @binding(AUTO) var jacT: texture_2d<f32>;
@group(0) @binding(AUTO) var foamT: texture_2d<f32>;      /* R — foam, G — bubbles */
@group(0) @binding(AUTO) var sprayT: texture_2d<f32>;     /* where spray is torn off */
@group(0) @binding(AUTO) var plumeT: texture_2d<f32>;     /* plumes: R — density, G — age, s */
@group(0) @binding(AUTO) var ripMT: texture_2d_array<f32>;   /* the ripples of the frame, a layer per tile, and their capillaries */
@group(0) @binding(AUTO) var noiseT: texture_2d<f32>;
@group(0) @binding(AUTO) var mistT: texture_3d<f32>;      /* noise in space laid ready, a texel per cell (mistNoise, common/noise.wgsl) */
@group(0) @binding(AUTO) var cloudT: texture_2d<f32>;
@group(0) @binding(AUTO) var skyMapT: texture_2d<f32>;
@group(0) @binding(AUTO) var floorAT: texture_2d_array<f32>;
@group(0) @binding(AUTO) var floorBT: texture_2d<f32>;
@group(0) @binding(AUTO) var sandT: texture_2d_array<f32>;
@group(0) @binding(AUTO) var waterlineT: texture_2d<f32>;
@group(0) @binding(AUTO) var shaftT: texture_2d<f32>;     /* R — the shafts, GBA — the plankton along the rays (common/underwater.wgsl) */
@group(0) @binding(AUTO) var picAT: texture_2d<f32>;
@group(0) @binding(AUTO) var picBT: texture_2d<f32>;
@group(0) @binding(AUTO) var placeT: texture_2d<u32>;     /* cell and triangle of the mesh of the water at the pixel (scene/place.wgsl) */
@group(0) @binding(AUTO) var foamDrawnT: texture_2d<u32>;
@group(0) @binding(AUTO) var slowT: texture_2d_array<f32>;   /* what is counted once for 4 × 4 pixels of the water (scene/slow.wgsl) */
@group(0) @binding(AUTO) var frameT: texture_2d<f32>;
@group(0) @binding(AUTO) var depthT: texture_2d<f32>;
@group(0) @binding(AUTO) var sunT: texture_2d<f32>;       /* how the waves gather the light of the sun under them, at four depths (scene/sunmap.wgsl) */
@group(0) @binding(AUTO) var fogT: texture_2d<f32>;       /* the flying spray of the frame */
@group(0) @binding(AUTO) var smallT: texture_2d<f32>;     /* the light that the water has scattered (common/soft.wgsl); the same spread */
@group(0) @binding(AUTO) var wideT: texture_2d<f32>;
@group(0) @binding(AUTO) var wmUT: texture_2d<f32>;       /* the water in the frame (scene/watermap.wgsl) */
@group(0) @binding(AUTO) var wmDT: texture_2d<f32>;
@group(0) @binding(AUTO) var wmKT: texture_2d<f32>;
@group(0) @binding(AUTO) var wmLT: texture_2d<f32>;
/* The nodes of the mesh, four for each (scene/nodes.wgsl), and what is known of its cells (scene/cells.wgsl) */
@group(0) @binding(AUTO) var<storage, read> nodes: array<vec4f>;
@group(0) @binding(AUTO) var<storage, read> nodesLook: array<vec4u>;   /* what every pixel of the water takes from a node, close together (mainPack, scene/cells.wgsl) */

@group(0) @binding(AUTO) var<storage, read> cells: array<u32>;
/* The surface of the water (scene/split.wgsl). A triangle: its three corners, m, with the shift of the lip there, two halves, c — across from the longest side; at — where c stands and the way from it to the middle of that side, both on the lattice of
   the coarse cascade, 128 units a cell */
struct Tri { a: vec4f, b: vec4f, c: vec4f, at: vec4i }
/* What is the same for all the pixels of a triangle that stays, counted once (mainStay, scene/split.wgsl). at, way — the rest point of c and the way from it to the middle of the longest side, m; k — the weights of a, b, c at the pixel mid (two halves of 16 bits)
   and their steps to the next pixel, across and up: they change evenly over the screen, and their sum is 1 / the depth; node — the places of the corners in the even mesh of the screen; lip — the shift of the lip at the corners, two halves; marks — what is known
   of the cells of the screen under it (scene/cells.wgsl) */
struct TriReady { at: vec2f, way: vec2f, k: array<f32, 9>, mid: u32, node: array<u32, 3>, lip: array<u32, 3>, marks: u32 }
@group(0) @binding(AUTO) var<storage, read> waterReady: array<TriReady>;   /* in the order of waterSeen */
const SPLIT_UNIT: f32 = TILE1_M / 32768.0;
@group(0) @binding(AUTO) var<storage, read> waterTris: array<Tri>;
@group(0) @binding(AUTO) var<storage, read> waterSeen: array<u32>;   /* which of them stay */
fn restOf(p: vec2i) -> vec2f { return (vec2f(p) + 64.0) * SPLIT_UNIT; }   /* the values of the cascade stand in the middles of its cells */
/* The rest points of the corners */
fn restsOf(at: vec4i) -> array<vec2f, 3> { let m = at.xy + at.zw; let e = vec2i(-at.w, at.z); return array<vec2f, 3>(restOf(m + e), restOf(m - e), restOf(at.xy)); }
fn triOf(g: vec2u) -> u32 { return (g.r & 0x7FFFu) | ((g.g & 0x3FFFu) << 15u); }   /* number of the triangle by placeT, in waterReady */
@group(0) @binding(AUTO) var<storage, read> lampMarks: array<u32>;   /* at which nodes the light of lamps may be seen (scene/lampmark.wgsl) */
