/* The objects of a scene in three.js. A scene lists them, [{ id, use, title, tip, params }] (src/scenes/scene.schema.json): use — the module that makes the object; title, tip — its own in the panel, in place of those
   of the module; the stage makes them and puts them into the water, it knows none by name. An object lives as long as a scene names it: with the first frame of a scene that does not, it leaves the water and the
   memory; if a scene names it again later, it is made anew. A host that takes the ocean out of its page calls free() of the stage first, then free() of the ocean (js/three/adapter.js).

   A MODULE is a folder src/objects/<use>: the manifest module.json (its format — src/objects/module.schema.json), scripts, and shaders and assets if it has any. The build joins the
   scripts of a module, in the order of the manifest, into the body of one function make(kit) and lays the modules that a scene names into the page as OBJECT_MODULES (the entry "@objects" of src/manifest.json). So the
   names in the scripts are seen by nobody else and may be the same in two modules; the scripts need no import and no export. They see kit and the functions of js/engine/math.js, nothing else of the page is theirs to use.
     kit — { THREE — the module of three.js; SeaObject (js/three/seaobject.js) — an object in the water, simple or made of parts; SolidSet (js/three/solids.js) — a set of many; core — the ocean, its medium above
       all (js/api.js); L(en, ru) — a text in the language of the page;
       shaders — { NAME: text } and assets — { name: THREE.Texture or, of the type data, Uint8Array }: those of the manifest of this module, nobody else sees them. An asset is made when it is first asked for and
       is then the same for all objects of the module. A texture is there at once and gets its picture a moment later, as always in three.js; while the module has no object, it is not on the graphics card, and it
       comes back there by itself }.
     A ShaderMaterial of a module stands in the water as the materials of three.js do if its vertex shader has #include <common> and #include <project_vertex> (adapter.js, bendMaterial). Its fragment shader gives
       linear colour, with no tone mapping and no sRGB of its own: <tonemapping_fragment> and <colorspace_fragment> are included only where three.js itself has them, at the end of main.
   The scripts run once, when a scene first names the module, and end with function create(params, id), which is called once for every object: params — those of the module, all of them, with the values of the scene, the
   object may keep them; id — the name of the object, its own in the scene. Two objects of one module share the names at the top of its scripts, so what changes stands inside create. It returns
     trees — [SeaObject], sets — [SolidSet], empty where there are none: the stage adds them to the scene of three.js and to the ocean;
     update(world, on) — once a frame, after the step of the ocean and before the frame is drawn, while the scene has the object: it brings trees and sets to this frame. world — { P — frame parameters
       (js/ocean/settings.js); time, dt — s; eye — the camera, world coordinates, m; light — the light of the frame, light() (js/api.js) }; on — it stands in the water now: the user has not switched it off, and the scene
       has what the module needs. With on false it hides itself and rests: SeaObject.update(world, on) does that for a tree, for a set it is set.on = set.object.visible = on. When another scene is chosen that has no
       such object, update comes once more, with on false, and then nothing but free;
     free() — optional: the object is not needed any more; it lets go of what it holds besides trees and sets: probes, targets, textures of its own. After it the stage disposes of all geometries and materials under
       trees and sets. One that other objects of the module share may be disposed of too: three.js puts it on the graphics card again when it is next drawn;
     rows — its lines in the panel under its checkbox (js/app/objectspanel.js), [] — none: [{ key — name of the line, that of the param it changes, if it changes one; type — 'checkbox' or 'range', min, max, step — of a
       range; names — [[en, ru], …], only of a range whose positions have names: one for every position from min on, shown in place of the number; title, tip — [en, ru]; get(), set(v) — the value now, true or false
       or a number; shown() — whether the line is seen now }]. */
class SeaStage {
  static HAS = { floor: P => !!P.bottom };   /* what a module may need (needs of its manifest): is it there in this frame */

  /* sea — createThreeOcean (js/three/adapter.js), scene — of three.js, modules — OBJECT_MODULES, host — { fail(text) — shows an error, the stage throws right after it; changed() — a picture of a texture has
     come: a page that stands still has to draw its frame anew }.
     items — the objects of the scene now, in its order: { id, module — its name, title, tip — { en, ru } of this scene, undefined — those of the module, object — what create has returned, may — it may stand there now,
     on — the switch of the user } */
  constructor(THREE, sea, scene, modules, host){
    Object.assign(this, { sea, scene, modules, host, items: [] });
    this.kit = { THREE, SeaObject, SolidSet, core: sea.core, L };
    this.makers = new Map();   /* name of a module → its create */
    this.assets = new Map();   /* name of a module → its assets made so far, by name */
    this.made = new Map();     /* id, module and params → item: those of the scene and those of gone */
    this.gone = new Set();     /* items that have left the scene since the last update: the next one frees them */
    this.list = null; this.last = 0;
    this.world = null;         /* what the objects were last told of the frame */
    this.wrong = '';           /* what is wrong with an image: known between the frames, told in the next one */
  }

  /* The list of objects of the scene, any number of times: the same one costs nothing. An object that the scene before has too, with the same id, module and params, stays the same one, also under another title; any other
     is made. One that comes into the scene is switched on, one that leaves it — off, until update frees it. A module that is not in the page is made for other hosts: its objects are passed over */
  set(list){
    if (list === this.list) return;
    this.list = list;
    const was = new Set(this.items);
    this.items = list.filter(q => Object.hasOwn(this.modules, q.use)).map(q => Object.assign(this.#item(q), { title: q.title, tip: q.tip }));
    for (const item of this.items){
      if (!was.delete(item)) item.on = true;
      this.gone.delete(item);
    }
    for (const item of was){ item.on = item.may = false; this.gone.add(item); }
  }
  #item({ id, use, params }){
    const module = this.modules[use], own = structuredClone({ ...module.params, ...params }), key = JSON.stringify([id, use, own]);
    if (!this.made.has(key)){
      if (!this.makers.has(use)) this.makers.set(use, module.make({ ...this.kit, shaders: module.shaders, assets: this.#assets(use) }));
      const object = this.makers.get(use)(own, id);
      for (const t of object.trees){ this.scene.add(t.object); this.sea.addObject(t); }
      for (const s of object.sets){ this.scene.add(s.object); this.sea.addSolids(s); }
      this.made.set(key, { id, module: use, key, object, may: false, on: true });
    }
    return this.made.get(key);
  }
  /* An item that has left the scene: out of the water and out of the memory. Each thing is disposed of once: a BatchedMesh, which takes its geometry with it, does not bear it twice */
  #free({ key, module, object }){
    const roots = [...object.trees, ...object.sets].map(q => q.object), things = new Set();
    for (const t of object.trees) this.sea.removeObject(t);
    for (const s of object.sets) this.sea.removeSolids(s);
    this.scene.remove(...roots);
    if (object.free) object.free();
    for (const root of roots) root.traverse(o => {
      if (o.isBatchedMesh || o.isInstancedMesh) things.add(o);
      if (o.geometry && !o.isBatchedMesh) things.add(o.geometry);
      if (o.material) [].concat(o.material).forEach(m => things.add(m));
    });
    for (const q of things) q.dispose();
    this.made.delete(key);
    if ([...this.made.values()].some(q => q.module === module)) return;
    for (const a of Object.values(this.assets.get(module))) if (a.isTexture) a.dispose();
  }

  /* The assets of a module: each is made by its first reading */
  #assets(use){
    const { assets } = this.modules[use], made = {}, out = {};
    this.assets.set(use, made);
    for (const name in assets) Object.defineProperty(out, name, { enumerable: true, get: () => made[name] || (made[name] = this.#asset(use, assets[name])) });
    return out;
  }
  #asset(use, { type, file, mime, space, repeat, data }){
    if (type === 'data') return Uint8Array.from(atob(data), c => c.charCodeAt(0));
    const { THREE } = this.kit, changed = () => this.host.changed();
    const t = new THREE.TextureLoader().load(`data:${mime};base64,${data}`, changed, undefined, () => {
      this.wrong = L('The image cannot be read: ', 'Картинка не читается: ') + `src/objects/${use}/${file}`;
      changed();
    });
    t.colorSpace = space === 'srgb' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  /* One frame: after the step of the ocean, before sea.prepare */
  update(P, time, camera){
    if (this.wrong){ this.host.fail(this.wrong); throw new Error(this.wrong); }
    const e = camera.matrixWorld.elements, dt = Math.min(Math.max(time - this.last, 0), 0.05);
    this.last = time;
    const world = this.world = { P, time, dt, eye: [e[12], e[13], e[14]], light: this.sea.core.light() };
    for (const item of this.gone){ item.object.update(world, false); this.#free(item); }
    this.gone.clear();
    for (const item of this.items){
      item.may = this.modules[item.module].needs.every(n => SeaStage.HAS[n](P));
      if (!item.may) item.on = false;   /* the floor is switched off — so is what stands on it; the choice of the scene brings it back, as it does every setting */
      item.object.update(world, item.on);
    }
  }

  /* The stage is not needed any more: every item goes as when it leaves the scene, but at once, with the world of the last frame. After that the stage is not used */
  free(){
    for (const item of [...this.made.values()]){
      if (this.world) item.object.update(this.world, false);   /* null — there has been no frame: it has not come to life yet */
      this.#free(item);
    }
  }
}
