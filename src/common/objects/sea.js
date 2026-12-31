/* The sea for the objects of a scene: what SeaStage (stage.js) needs to put them into the water. three.js only holds the trees and counts matrices; what is drawn goes to
   the ocean as forms and things (webgpu/scene/objects.js, webgl/scene/things.js). A SeaObject without parts of its own is one thing; all its meshes are joined into one form, but a mesh whose vertices move (userData.moves) is given anew when they have changed */
const BENT_FILL = 0.8;   /* of a thing that bends along poses, as a rope, its form at rest says nothing: such a share of its box it fills on each side */
function seaForObjects(THREE, core){
  SolidSet.core = core;
  const trees = [], sets = [], P3 = new THREE.Vector3(), { things } = core, base = things.base(), leaves = new Map(), whole = new THREE.Box3(), B = new THREE.Box3();
  /* The form of a leaf, made when it is first seen */
  function formOf(o){
    const back = o.object.matrixWorld.clone().invert(), meshes = [];
    o.object.traverse(m => { if (m.isMesh) meshes.push(m); });
    const count = meshes.reduce((n, m) => n + m.geometry.attributes.position.count, 0), words = new Uint32Array(THING_CORNER * count), index = [];
    let from = 0, glass = null;
    for (const m of meshes){
      const { geometry: g, material: q } = m, i = g.index ? g.index.array : Array.from({ length: g.attributes.position.count }, (_, k) => k);
      if (q.emissive && q.emissive.r + q.emissive.g + q.emissive.b > 0) glass = q;
      thingWords(THREE, g, { matrix: back.clone().multiply(m.matrixWorld), colour: q.color.toArray(), rough: q.roughness, glows: q === glass ? 1 : 0, into: words, from });
      for (const k of i) index.push(k + from);
      from += g.attributes.position.count;
    }
    const moves = meshes.length === 1 && meshes[0].userData.moves ? meshes[0] : null, tri = Uint32Array.from(index), bends = o.pose && o.pose.bones > 1, shape = things.shape({ levels: [{ words, index: tri }], errors: [0], sides: bends ? Array(6).fill([...meshes[0].material.color.toArray(), BENT_FILL]) : thingSides(words, tri) });
    return { shape, thing: things.thing(shape, base), glass, moves, words, version: moves ? moves.geometry.attributes.position.version : 0 };
  }
  function boxOf(root){
    whole.makeEmpty();
    root.updateWorldMatrix(true, true);
    root.traverseVisible(o => { if (!o.isMesh) return; const g = o.geometry; if (!g.boundingBox || o.userData.moves) g.computeBoundingBox(); whole.union(B.copy(g.boundingBox).applyMatrix4(o.matrixWorld)); });
    return whole.isEmpty() ? null : { lo: whole.min.toArray(), hi: whole.max.toArray() };
  }
  const glowOf = f => f.glass ? f.glass.emissive.toArray().map(v => v * f.glass.emissiveIntensity) : [0, 0, 0];
  const drop = o => { const f = leaves.get(o); if (f){ f.thing.free(); things.dropShape(f.shape); leaves.delete(o); } };
  function leafStep(o, seen, shine){
    if (!seen || !o.box){ const f = leaves.get(o); if (f) f.thing.none(); return; }
    if (!leaves.has(o)) leaves.set(o, formOf(o));
    if (o.pose){   /* on a body that the card moves: only its own light changes */
      const f = leaves.get(o), { body, index, bones } = o.pose, g = f.box = f.box || o.box;
      f.thing.set({ m: o.object.matrixWorld.elements, lo: g.lo, hi: g.hi, glow: glowOf(f), thin: o.thin, shines: !!o.lampOf && shine.has(o.lampOf), pose: body.first + index + 1, bones });
      return;
    }
    const f = leaves.get(o), m = [...o.object.matrixWorld.elements], { ox, oz } = core.origin, near = p => [p[0] - ox, p[1], p[2] - oz], at = f.moves && f.moves.geometry.attributes.position;
    if (at && at.version !== f.version){ f.version = at.version; thingWords(THREE, f.moves.geometry, { colour: f.moves.material.color.toArray(), rough: f.moves.material.roughness, into: f.words }); things.corners(f.shape, f.words); }
    m[12] -= ox; m[14] -= oz;
    f.thing.set({ m, lo: near(o.box.lo), hi: near(o.box.hi), glow: glowOf(f), thin: o.thin, shines: !!o.lampOf && shine.has(o.lampOf) });
  }
  const without = (list, q) => { const i = list.indexOf(q); if (i >= 0) list.splice(i, 1); };
  return {
    core,
    addObject(t){ trees.push(t); }, addSolids(s){ sets.push(s); },
    removeObject(t){ without(trees, t); t.each(drop); }, removeSolids(s){ without(sets, s); s.free(); },
    tile(data, n, layers, grazing = 1){ const t = core.tile(data, n, layers, grazing); return { texture: t, free: () => core.dropTile(t) }; },
    feet(list){ core.feet = list; },   /* where dead coral lies thick in the sand (common/objects/stage.js) */
    /* After the stage has moved the objects: all of them go to the ocean; returns the lamps that shine or flash, each at its place in the world, m */
    step(){
      const lamps = [], { ox, oz } = core.origin, shine = things.shine;
      base.set([ox, 0, oz], true);
      for (const t of trees){
        t.measure(boxOf);
        t.each(n => {
          let o = n.object;
          while (o && o.visible) o = o.parent;
          const seen = t.on && !o;
          if (!n.parts.length) leafStep(n, seen, shine);
          for (const lamp of n.lamps) if (seen && lamp.on !== false && (lamp.reach ?? 1) > 0 && Math.max(lamp.power, lamp.peak ?? 0) > 0) lamps.push({ ...lamp, at: P3.set(...lamp.at).applyMatrix4(n.object.matrixWorld).toArray(), of: lamp });
        });
      }
      for (const s of sets) s.step();
      return lamps;
    },
  };
}
/* The modules of a page (OBJECT_MODULES, build.py) for the stage: each with the text of its material at hand for the sets that it makes */
const seaModules = modules => Object.fromEntries(Object.entries(modules).map(([name, module]) => [name, { ...module, make(kit){
  const create = module.make(kit);
  return (params, id) => { SolidSet.now = module.material; try { return create(params, id); } finally { SolidSet.now = ''; } };
} }]));
