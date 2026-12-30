/* The numbers of the sea floor for the shaders of every kind. What a floor is: webgl/scene/floortex.js */
const FT_PLACES = 8;   /* maps of a floor at most, the same in common/scene.glsl and common/scene.wgsl; most of more in src/floors/floor.schema.json is one less */
/* Of P.floor, besides its depth and its colours: look — strength of the dunes, of the ripples, meadows; map — middle of its map, 1 / its sides; mapH — its lowest height, the way to the highest, the limit at the top, 1 — there is a map; at — the middles of its places */
function floorForm({ look, map }){
  return { look: [look.dunes, look.ripples, look.meadows], map: map ? [...map.at, 1 / map.side[0], 1 / map.side[1]] : [0, 0, 0, 0], mapH: map ? [map.low, map.high - map.low, map.top, 1] : [0, 0, 0, 0],
           at: map ? [map.at, ...map.more.map(q => q.at)] : [] };
}
/* Between which heights the ground lies, [low, high], m, for the environment of a frame (sceneEnv): where an estimate will do. The relief of the tile is ~2 m high on the mean; without a map both are its level */
function floorSpan({ floor: { map }, floorDepth, floorDrop }){
  const y = 2 - floorDepth - floorDrop;
  return map ? [map.low, map.high].map(h => y + Math.min(h, map.top)) : [y, y];
}
/* The tile of coral sand is laid twice: cosine and sine of both layings, shares of the tile in a metre, the same in common/sand.glsl and common/sand.wgsl; sandAt — where the origin of the local coordinates stands in each */
const SAND_TURNS = [[0.8021, 0.5972, 1 / SAND_SIDE], [0.6216, -0.7833, 0.59 / SAND_SIDE]];
function sandAt(){
  const { ox, oz } = world, part = v => v - Math.floor(v);
  return SAND_TURNS.flatMap(([c, s, k]) => [part((c * ox - s * oz) * k), part((s * ox + c * oz) * k)]);
}
