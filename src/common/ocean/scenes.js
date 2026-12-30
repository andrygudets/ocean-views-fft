/* Scenes: descriptions of a place in the world with its air, water, waves, floor and objects, in physical units. Each is a file of its own, src/scenes/<name>.json; what a
   description consists of, with the unit, the meaning and the limits of every field, says src/scenes/scene.schema.json. A scene takes from its parent (from) all that
   it does not name itself; the root, sea, names every part and every field, and so do the seas of the page. The build checks the files and puts them here as SCENES (the entry "@scenes" of the manifest). The core gets
   a complete description (sceneOf) and knows no scene by its name.
   null in place of a part or a field: the scene has none of it. No pass has to know of null: in the complete description stand the numbers that switch the thing off (SCENE_NONE, from the
   keyword none of the schema), and lacks says what the scene has not. 0 is another thing: it is there and stands at zero now. */

/* What such a file says about the scene itself; all the rest are the parts of its world */
const SCENE_HEAD = ['$schema', 'format', 'from', 'title', 'order', 'about', 'sources'];
/* The scene D has none of at, a part or a part.field: its values are switched off, the other fields of a part are those of the root */
function sceneDrop(D, at){
  if (!Object.hasOwn(SCENE_NONE, at)) fail(L('A scene cannot be without it: ', 'Без этого сцены не бывает: ') + at);
  const [part, k] = at.split('.');
  if (k) D[part][k] = SCENE_NONE[at];
  else D[part] = { ...structuredClone(SCENES.sea[part]), ...SCENE_NONE[at] };
  D.lacks = D.lacks.filter(q => q !== at && !q.startsWith(at + '.')).concat(at);
}
/* The parents of description d first, then its own fields, part by part; the list of objects is replaced as a whole. What the parents lack comes back when d names it, a part — with the values of the root */
function sceneJoin(d){
  const up = d.from ?? 'sea';
  if (!Object.hasOwn(SCENES, up)) fail(L('Unknown scene: ', 'Неизвестная сцена: ') + up);
  const D = up === 'sea' ? { ...structuredClone(SCENES.sea), lacks: [] } : sceneJoin(SCENES[up]);
  for (const k of SCENE_HEAD) delete D[k];   /* the root may have a title too */
  for (const part in d){
    if (SCENE_HEAD.includes(part) || part === 'lacks') continue;
    if (!Object.hasOwn(D, part)) fail(L('Unknown part of a scene: ', 'Неизвестная часть сцены: ') + part);
    if (d[part] === null){ sceneDrop(D, part); continue; }
    if (part === 'objects'){ D.objects = structuredClone(d.objects); continue; }
    if (D.lacks.includes(part)) D[part] = structuredClone(SCENES.sea[part]);
    D.lacks = D.lacks.filter(q => q !== part);
    for (const k in d[part]){
      if (!Object.hasOwn(D[part], k) && part + '.' + k !== 'water.holds') fail(L('Unknown field of a scene: ', 'Неизвестное поле сцены: ') + part + '.' + k);
      if (d[part][k] === null){ sceneDrop(D, part + '.' + k); continue; }
      D[part][k] = structuredClone(d[part][k]);   /* a colour is a list: the caller may edit his own */
      D.lacks = D.lacks.filter(q => q !== part + '.' + k);
    }
  }
  for (const at of d.lacks ?? []) sceneDrop(D, at);   /* d is a complete description itself: it has numbers in place of what it lacks */
  return D;
}
/* What src/floors/<kind>/floor.json says of the floor kind: { look, tile, map } (webgl/scene/floortex.js). In the page are the floors that its scenes name (FLOORS, the entry "@floors" of the manifest) */
function floorOf(kind){
  if (!Object.hasOwn(FLOORS, kind)) fail(L('Unknown floor: ', 'Неизвестное дно: ') + kind);
  return FLOORS[kind];
}
/* The named places on the maps of the floor of a description D, the first one where its map stands: [{ at — middle, [x, z] in the world, m, title — [en, ru] }], [] — none */
function placesOf({ floor }){
  const { map } = floorOf(floor.kind);
  return map && floor.on ? [map, ...map.more].filter(q => q.title).map(({ at, title }) => ({ at, title: [title.en, title.ru] })) : [];
}
/* Complete description of a scene, a new one that the caller may edit: the parts of its world, without title and order. d — name of a scene or a description of the host's own:
   { from: 'carib', air: { wind: 20 }, floor: null }, without from — on top of the root; it may be the whole content of a file as those of src/scenes. lacks — what the scene has not,
   ['floor', 'waves.swell'], a part or a part.field; a scene that has everything is without lacks. water.holds — [chlorophyll, chalk], the plankton of the scene, in which its Secchi depth is
   measured (clarityK, common/ocean/seas.js): whoever edits life of the description changes the water, the Secchi depth goes on meaning the former plankton. Neither is a field of a file */
function sceneOf(d){
  const D = sceneJoin(typeof d === 'string' ? { from: d } : d);
  if (!D.lacks.length) delete D.lacks;
  floorOf(D.floor.kind);   /* an unknown one stops here */
  if (!D.water.secchi) D.water.secchi = Math.round(secchiOf(D.water.type) * 2) / 2;
  D.water.holds ??= [D.life.chl, D.life.chalk];   /* a description that has been here already keeps its own */
  return D;
}
/* Whether the complete description D lacks the field, by itself or with its whole part */
function sceneLacks(D, part, field){ return !!D.lacks && (D.lacks.includes(part) || D.lacks.includes(part + '.' + field)); }
/* The scenes to choose from, those with a title: [{ name, title: [en, ru] }] by order, equal ones by name; without an order — at the end */
function sceneList(){
  const at = n => SCENES[n].order ?? Number.MAX_VALUE;
  return Object.keys(SCENES).filter(n => SCENES[n].title).sort((a, b) => at(a) - at(b) || (a < b ? -1 : 1)).map(name => ({ name, title: [SCENES[name].title.en, SCENES[name].title.ru] }));
}
