/* The sea floor: the contract. A floor answers one question: the height, the slope and the look of the ground at any point of the world.
   Who asks. Shaders — by floorHc, floorAt (common/scene.glsl), floorColor, floorColorFar and floorAlbMean (common/lighting.glsl); JavaScript — by medium.floor, a probe, and floorLimit
   (js/api.js). How the answer is made is known only here, in floormesh.js and in common/scene.glsl.
   What a floor gives, by src/floors/<name>/floor.json (FLOORS; a new floor is a new folder, nothing else changes):
     look — numbers that say what lies there, each with its unit in src/floors/floor.schema.json. A frame has them in P.floor = { kind — the name, look, depth — of the sea, m, map — below, or null };
     tile — who fills the two textures of the tile: a fragment shader of the floor's own or, without one, the common scene/floortex.frag, which reads look;
     map — optional: heights of a place, once in the world, on which the tile lies: from a picture (points, data) or a shader of the floor's own (shader).
   A shader of a tile writes FT_N x FT_N cells of a period of FT_T m; the cell centre is p = gl_FragCoord.xy * FT_T / FT_N, m, x to the east, z to the south. The header (common/header.glsl)
   stands before it already; FT_H0, FT_HR, FT_SR below are in the chunk SCENE. Everything it writes closes over the period, or the seams show. Its outputs:
     layout(location = 0) out vec4 — the relief h, m: r — (h − FT_H0) / FT_HR, from −1 to 3 m; gb — its slope dh/dx, dh/dz as 0.5 + 0.5 · slope / FT_SR, from −1 to 1; a — not read;
     layout(location = 1) out vec4 — fields of the look, 0…1: r — tone of the ground, darker to lighter; g — seagrass: none up to 0.38, a full meadow from 0.55 (the scale ×8 shifts it by
       0.3 · (g − 0.49)), read only with meadows in the look; b — which colony grows on a coral head, a — roughness of the colonies, read only with heads in the look.
   A shader of a map defines float mapHeight(vec2 u): u — 0…1 from the north-west corner of the map to the east and to the south, the result — 0…1 from low to high. Before it stands the header, after it scene/floormap.frag,
   which writes the heights and their slopes into FT_N x FT_N cells.
   The drawn floor is more than the tile: floorRelief reads it at three scales, floorGround adds the map, floorHc the coral heads. What only estimates where the floor lies takes it 2 m above the depth of the sea,
   which holds for a tile with a mean relief of about FT_HM = 0.6 m; with a map — between its low and its high above that (floorSpan here, uFloorMapH in the shaders).
   The waves do not know the map: they are computed for the depth of the sea. So that their troughs do not lay the ground bare, it bends under a limit there, P.floor.map.top, m over the depth of the waves
   (floorTopAt, js/ocean/spectrum.js). It follows the waves: whoever keeps a height of the floor keeps it for the waves of that frame.

   Floor tile: one repeating FT_N x FT_N texture per FT_T m period (js/config.js).
   Drawn once — when the floor is enabled and when it becomes another floor, then mip levels; moving the camera costs it nothing.
   With the floor off, the textures are freed. Memory: FT_N² · 5 bytes · 4/3 (mip) — 1.7 MB at 512²; a map is one layer more in the texture of the relief, 1.4 MB, every place of it (more). */
if ((FT_N & (FT_N - 1)) !== 0) fail(L('FT_N must be a power of 2: ', 'FT_N должно быть степенью двойки: ') + FT_N);
const progFloorTex = program('floortex', FS_VS, FLOORTEX_FS);
const ftNone = [gpuTexArray(1, 1, false), gpuTex('rgba8', { size: 1 })];   /* floor off: substituted for the tile, shaders do not read it */
let ftFB = null;   /* target of the tile: relief and slope (RGB10_A2, layer 0 of an array; layer 1 — the map), albedo fields (packed) */
let ftKind = '';   /* name of the floor for which the tile is drawn */

/* What the shaders get of a floor, P.floor, besides its depth and its colours: uFloorLook, uFloorMap, uFloorMapH, uFloorAt, uFloorPlaces (common/scene.glsl) */
const FT_PLACES = 8;   /* maps of a floor at most, the same in common/scene.glsl; most of more in src/floors/floor.schema.json is one less */
function ftPlaces(map){
  const at = new Float32Array(2 * FT_PLACES);
  if (map) [map.at, ...map.more.map(q => q.at)].forEach((q, i) => at.set(q, 2 * i));
  return at;
}
function floorUni({ look, map }){
  return { uFloorLook: [look.dunes, look.ripples, look.meadows, look.heads ? 1 : 0],
           uFloorMap: map ? [...map.at, 1 / map.side[0], 1 / map.side[1]] : [0, 0, 0, 0], uFloorMapH: map ? [map.low, map.high - map.low, map.top, 1] : [0, 0, 0, 0], uFloorAt: GPU.v2a(ftPlaces(map)), uFloorPlaces: GPU.i(map ? 1 + map.more.length : 0) };
}
/* Between which heights the ground lies, [low, high], m, for the environment of a frame (sceneEnv): where an estimate will do. The relief of the tile is ~2 m high on the mean; without a map both are its level */
function floorSpan({ floor: { map }, floorDepth, floorDrop }){
  const y = 2 - floorDepth - floorDrop;
  return map ? [map.low, map.high].map(h => y + Math.min(h, map.top)) : [y, y];
}
/* Program of the tile of the floor kind: its own one is built when such a floor is first switched on */
const ftProgs = {};
function floorTexProg(kind){
  const own = FLOORS[kind].tile;
  return own ? ftProgs[kind] || (ftProgs[kind] = program('floortex, ' + kind, FS_VS, HDR + own)) : progFloorTex;
}
/* Program of the map of the floor kind: its own shader or the points of a picture, in either case with scene/floormap.frag. Built when such a floor first appears */
const ftMapProgs = {};
function floorMapProg(kind){
  return ftMapProgs[kind] || (ftMapProgs[kind] = program('floormap, ' + kind, FS_VS, HDR + 'uniform int uMapForm;\n' + (FLOORS[kind].map.shader || MAPPOINTS) + FLOORMAP_FS));
}
/* The maps of the floor kind into the layers of the array from 1 on, one a place: the first, then those of more, each of its own form (uMapForm). The points of a picture are on the graphics card only for this pass */
function floorMapDraw(kind, array){
  const { points, data, side, low, high, more } = FLOORS[kind].map;
  let nums = null;
  if (data){
    const s = atob(data), b = new Uint8Array(s.length);
    for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i);
    nums = gpuWords(...points, new Uint16Array(b.buffer));
  }
  [0, ...more.map(q => q.form)].forEach((form, i) => {
    const target = gpuTarget([gpuLayer(array, 1 + i)], FT_N, FT_N);
    gpuPass({ prog: floorMapProg(kind), target, tex: nums ? { uMapT: nums } : {}, uni: { uMapK: [...side, high - low], uMapForm: GPU.i(form) } });
    gpuFree({ fb: target.fb, tex: [] });   /* the array stays */
  });
  if (nums) gpuDrop('Texture', nums);
}
/* Tile, and the map if there is one, for a floor of a frame (P.floor): drawn only if it is absent or the floor has become another one. Result — textures [relief, albedo]. */
function floorTexUpdate(floor){
  const { kind, map } = floor, layers = map ? 2 + map.more.length : 1;
  if (ftFB && ftFB.tex[0].layers !== layers) floorTexDrop();
  if (kind !== ftKind){
    const relief = ftFB ? ftFB.tex[0] : gpuTexArray(FT_N, layers, true, false), fields = gpuTexPlanes('rgba8', FT_N, 1, true);
    if (ftFB) gpuFree({ fb: ftFB.fb, tex: [ftFB.tex[1]] });
    ftFB = gpuTarget([gpuLayer(relief, 0), gpuLayer(fields, 0)], FT_N, FT_N);
    gpuPass({ prog: floorTexProg(kind), target: ftFB, uni: floorUni(floor) });
    if (map) floorMapDraw(kind, ftFB.tex[0]);
    gpuMips(ftFB.tex[0]);
    gpuMips(fields);
    ftFB.tex[1] = gpuPack(fields, FT_N, 'bc7', { flat: true });   /* the relief stays as it is: a ray is stopped by it */
    ftKind = kind;
  }
  return ftFB.tex;
}
/* The coral sand near by, for a floor with rubble in its look: the tile of scene/rubble.frag, 5 MB packed, made when such a floor appears. What the floor pass gets of it: { tex, uni } (common/sand.glsl) */
const SAND_TURNS = [[0.8021, 0.5972, 1 / SAND_SIDE], [0.6216, -0.7833, 0.59 / SAND_SIDE]];   /* cosine and sine of both layings, shares of the tile in a metre */
let progRubble = null, sandTex = null;
function floorSand(look){
  const much = look && look.rubble || 0;
  if (!(much > 0)){ if (sandTex) gpuDrop('Texture', sandTex); sandTex = null; return { tex: { uSandT: ftNone[0] }, uni: { uRubble: 0, uSandO: [0, 0, 0, 0] } }; }
  if (!sandTex){
    progRubble = progRubble || program('rubble', FS_VS, RUBBLE_FS);
    sandTex = gpuTexPlanes('rg8', SAND_N, 4, true, true);
    const t = gpuTarget([0, 1, 2, 3].map(l => gpuLayer(sandTex, l)), SAND_N, SAND_N);
    gpuPass({ prog: progRubble, target: t, uni: {} });
    gpuFree({ fb: t.fb, tex: [] });
    gpuMips(sandTex);
    sandTex = gpuPack(sandTex, SAND_N, 'bc5', { grazing: GPU_ANISO });   /* seen near by, under water: the gentle one */
  }
  const { ox, oz } = world, part = v => v - Math.floor(v);
  return { tex: { uSandT: sandTex }, uni: { uRubble: much, uSandO: SAND_TURNS.flatMap(([c, s, k]) => [part((c * ox - s * oz) * k), part((s * ox + c * oz) * k)]) } };
}
/* Floor off: the tile is freed; when enabled it will be drawn again. Result — stubs for binding. */
function floorTexDrop(){
  if (ftFB){ gpuFree(ftFB); ftFB = null; }
  ftKind = '';
  return ftNone;
}
/* Height of the floor under the camera, m above the depth of the sea: its highest point within 0.9 m of the camera. Called every frame while the floor
   is on. The answer comes 1–3 frames later (gpuReadback), the camera moves by centimetres in that time; when the floor has just appeared or become
   another one, it is read at once. */
const FLOOR_CLEAR = 1;   /* the camera is never nearer to the floor than this, m */
const progFloorProbe = program('floorprobe', FS_VS, FLOORPROBE_FS);
const floorProbeFB = gpuTarget([gpuTex('rgba32f', { filter: 'nearest', size: 1 })], 1, 1), floorProbeRead = gpuReadback(floorProbeFB, 1, 1);
const floorProbeOut = new Float32Array(4);
/* How deep the ground lies about the camera, m, for what meets it out of sight of the mesh: the end of the shafts and of the body of the water, the mirror of the surface from below, the silt (js/scene/env.js). Over a slope of a map it is the ground
   under the camera by the last answer of floorUnder, never less than the depth of the waves; without a map that depth itself. The lowest place of the map would darken the water over a bank */
function floorHere({ floor: { map }, floorDepth, floorDrop }){ return floorDepth + floorDrop + (map ? Math.max(-floorH, 0) : 0); }
let floorH = 0, floorAsked = '';   /* the height; name of the floor of the request on its way */
function floorUnder(x, z, floor){
  const { kind } = floor, fresh = kind !== ftKind, busy = floorProbeRead.pending();
  if (busy && floorProbeRead.poll(floorProbeOut) && floorAsked === kind && !fresh) floorH = floorProbeOut[0];
  if (!fresh && floorProbeRead.pending()) return floorH;
  const [a, b] = floorTexUpdate(floor);
  gpuPass({ prog: progFloorProbe, target: floorProbeFB, tex: { uFloorA: a, uFloorB: b },
    uni: { uCamP: [x, z], uOrg: [world.ox, world.oz], ...floorUni(floor), uFloorDepth: 0, uFloorDrop: 0 } });
  if (fresh){
    gpuReadNow(floorProbeFB, 1, 1, floorProbeOut);
    floorH = floorProbeOut[0];
    floorAsked = '';   /* an answer still on its way belongs to the former floor */
  } else {
    floorProbeRead.request();
    floorAsked = kind;
  }
  return floorH;
}
