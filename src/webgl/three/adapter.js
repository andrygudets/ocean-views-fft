/* The ocean inside three.js (WebGLRenderer). The simulation, the floor and the things of the sea (webgl/scene/things.js) are drawn by our own passes in the WebGL2 context of the
   renderer, the last two straight into its target; the parts of the frame that lie over them (webgl/scene/render.js, sceneParts) become objects of three.js with our shaders and our textures. Only documented means of three.js:
   renderer.getContext, resetState, ExternalTexture, RawShaderMaterial, ShaderMaterial, onBeforeRender.
   THREE — the module of three.js, renderer — a WebGLRenderer, host — as in createOcean. Checked with three.js r188.
   A host that takes the ocean out of its page first frees its stage (SeaStage.free, common/objects/stage.js) or takes its objects out of the water itself, then calls free() of what this function returns. */
function createThreeOcean(THREE, renderer, host){ const s = createThreeOceanSteps(THREE, renderer, host); for (;;){ const r = s.next(); if (r.done) return r.value; } }
/* The same by steps, a generator: a page shows by them how far the start is. Nothing else may use the renderer between them */
function* createThreeOceanSteps(THREE, renderer, host = {}){
  const gl = renderer.getContext();
  /* Our passes among those of three.js: three.js remembers the state of the context, so it is told to forget it before and after, and gets its target back */
  function ours(fn){
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
    renderer.resetState();
    try { return fn(); }
    finally {
      gl.bindVertexArray(null);
      renderer.resetState();
      renderer.setRenderTarget(target, face, level);
    }
  }
  const making = createOceanSteps(gl, { ...host, engine: true });
  let made;
  renderer.resetState();
  try { while (!(made = making.next()).done) yield; }
  finally { ours(() => {}); }
  const core = made.value;

  /* A texture of ours for three.js: the same WebGL texture, no copy. Its filters and wrapping are already set, three.js does not touch them */
  const textures = new WeakMap();
  function textureOf(t){
    if (t.isTexture) return t;
    if (!textures.has(t)) textures.set(t, core.mist.tex === t ? cubeOf(core.mist) : new THREE.ExternalTexture(t));
    return textures.get(t);
  }
  /* ExternalTexture serves flat textures and arrays, not those in space: the noise in space goes to three.js as a texture of its own, a copy of 256 KB */
  function cubeOf({ cells, n }){
    const t = new THREE.Data3DTexture(cells, n, n, n);
    t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
    return t;
  }
  /* The core wraps values whose type a number or an array does not tell (int, matrix, array of vectors): { t, v }; three.js takes the type from the shader */
  const valueOf = v => typeof v === 'object' && 'v' in v ? v.v : v;

  /* Meshes of the core keep their vertices in the attribute aPos, which are not positions: the bounds are set by hand, or three.js counts them from it.
     lines — the edges of the mesh, for the wire mode; no mesh — a rectangle over the whole frame, or rects, up to RECTS parts of it; points have no vertices, only their number.
     o — the object that draws them: with rects it has a geometry of its own, for in one frame several parts have different ones */
  const geometries = new Map(), QUAD = {}, POINTS = {}, RECTS = 4;
  const quads = n => ({ verts: new Float32Array(Array(n).fill([-1, -1, 1, -1, -1, 1, 1, 1]).flat()), comps: 2, tri: new Uint16Array(Array.from({ length: n }, (_, i) => [0, 1, 2, 2, 1, 3].map(k => 4 * i + k)).flat()) });
  function geometryNew(src, lines){
    const g = new THREE.BufferGeometry();
    if (src.verts){
      g.setAttribute('aPos', new THREE.BufferAttribute(src.verts, src.comps));
      g.setIndex(new THREE.BufferAttribute(lines ? src.line : src.tri, 1));
    }
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    return g;
  }
  function geometryOf(mesh, lines, rects, o){
    const key = rects ? o : !mesh ? QUAD : mesh.src.points ? POINTS : mesh;
    if (!geometries.has(key)){
      for (const [m, g] of geometries) if (m.freed){ for (const k in g) g[k].dispose(); geometries.delete(m); }   /* the core has let these meshes go: another window has another mesh of the water */
      geometries.set(key, {});
    }
    const g = geometries.get(key), k = lines ? 'line' : 'fill';
    if (!g[k]){
      g[k] = geometryNew(mesh ? mesh.src : quads(rects ? RECTS : 1), lines);
      if (!mesh) g[k].setAttribute('aUV', g[k].getAttribute('aPos'));
    }
    if (rects){
      const a = g[k].getAttribute('aUV');
      rects.forEach((r, n) => [[0, 1], [2, 1], [0, 3], [2, 3]].forEach(([x, y], i) => {
        i += 4 * n;
        if (a.getX(i) === Math.fround(r[x]) && a.getY(i) === Math.fround(r[y])) return;   /* the corner has not moved */
        a.setXY(i, r[x], r[y]);
        a.needsUpdate = true;
      }));
      g[k].setDrawRange(0, 6 * rects.length);
    }
    if (mesh && mesh.src.points) g[k].setDrawRange(0, mesh.src.points);
    return g[k];
  }

  /* One material per program; its shaders are those of the core without the first line (#version), which three.js writes itself.
     kind: 'fill'; in the wire mode 'depth' — the triangles into the depth only, so that far lines do not show through near crests — and then 'line'.
     The kinds share the uniforms */
  const BLEND = { alpha: THREE.SrcAlphaFactor, premul: THREE.OneFactor };
  const materials = new Map(), cut = t => t.replace(/^#version 300 es\n/, '');
  function materialOf(part, kind){
    if (!materials.has(part.prog)) materials.set(part.prog, { uniforms: {} });
    const all = materials.get(part.prog);
    if (!all[kind]){
      const { vs, fs } = part.prog.src, s = part.state || {};
      const m = all[kind] = new THREE.RawShaderMaterial({ name: 'ocean: ' + part.name, glslVersion: THREE.GLSL3, vertexShader: cut(vs), fragmentShader: cut(fs),
        side: THREE.DoubleSide, forceSinglePass: true,   /* the water is seen from both sides, and drawn once */
        depthTest: !!s.depth, depthFunc: THREE.LessEqualDepth, depthWrite: s.depthMask !== false, toneMapped: false });
      m.uniforms = all.uniforms;
      if (s.blend) Object.assign(m, { blending: THREE.CustomBlending, blendSrc: BLEND[s.blend], blendDst: THREE.OneMinusSrcAlphaFactor });
      /* what is laid over the frame and leaves no depth goes after the transparent objects of the scene; the water counts as solid */
      m.transparent = !!s.blend && s.depthMask === false;
      if (kind === 'depth') Object.assign(m, { colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    }
    return all[kind];
  }
  function feed(uniforms, values, of){
    for (const n in values){
      const v = of(values[n]);
      if (uniforms[n]) uniforms[n].value = v; else uniforms[n] = { value: v };
    }
  }

  /* The parts of the frame as children of one group. They stand in the local coordinates of the core and carry their own matrix uVP, so the place of the group
     means nothing; the camera of three.js and all other objects stand at their true place in the world.
     ORDER — renderOrder: the water and the sky after the solid objects of the scene (0) — covered pixels are not counted; then
     the transparent objects of the scene, then the spray, the particles and the glow of the water around the lamps: laid under the particles it had dark specks */
  const ORDER = { objects: 0.5, water: 1, sky: 2, spray: 1000, snow: 1001, rays: 1001.5, soft: 0, debug: 0 };
  const group = new THREE.Group(), pool = {};
  group.name = 'ocean';
  function objectOf(kind, type, i){
    const list = pool[kind + type] || (pool[kind + type] = []);
    if (!list[i]){
      const o = list[i] = new THREE[type]();
      o.frustumCulled = false;   /* where the vertices stand only the shader knows; the core does not give what is outside the frame anyway */
      o.matrixAutoUpdate = false;
      o.raycast = () => {};      /* the same: ask core.medium.water instead */
      /* several meshes share a material and differ by a uniform or two */
      o.onAfterRender = () => { if (!o.userData.quiet) core.clock.end(); };
      o.onBeforeRender = (r, s, c, g, material) => {
        if (!o.userData.quiet) core.clock.begin(o.userData.label);
        if (!o.userData.uni) return;
        feed(material.uniforms, o.userData.uni, valueOf);
        if (o.userData.tex) feed(material.uniforms, o.userData.tex, textureOf);
        material.uniformsNeedUpdate = true;
      };
    }
    return list[i];
  }
  function show(parts, parent){
    const used = {};
    for (const n in pool) for (const o of pool[n]) if (o.parent === parent) o.visible = false;
    for (const p of parts){
      for (const d of p.draws || [{ mesh: p.mesh }]){
        const src = d.mesh && d.mesh.src, kinds = p.wire && src && src.line ? ['depth', 'line'] : ['fill'];
        for (const kind of kinds){
          const type = kind === 'line' ? 'LineSegments' : src && src.points ? 'Points' : 'Mesh', n = p.name + kind;
          const o = objectOf(n, type, used[n] = (used[n] ?? -1) + 1), material = materialOf(p, kind);
          feed(material.uniforms, p.tex, textureOf);
          feed(material.uniforms, p.uni, valueOf);
          if (d.uni) feed(material.uniforms, d.uni, valueOf);
          o.name = 'ocean: ' + p.name;
          if (d.tex) feed(material.uniforms, d.tex, textureOf);
          o.userData.uni = d.uni; o.userData.tex = d.tex; o.userData.label = p.prog.label; o.userData.quiet = p.name === 'debug';
          o.geometry = geometryOf(d.mesh, kind === 'line', p.rects, o); o.material = material;
          o.renderOrder = ORDER[p.name] + (kind === 'line' ? 0.5 : 0); o.visible = true;
          if (o.parent !== parent) parent.add(o);
        }
      }
    }
  }
  /* The first frame also draws what the usual view does not have, into a target of one pixel: the pipelines are built at start, not at the first dive */
  function warmUp(parts){
    const scene = new THREE.Scene(), camera = new THREE.Camera();
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }), was = [renderer.getRenderTarget(), renderer.getActiveCubeFace(), renderer.getActiveMipmapLevel()];
    show(parts, scene);
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(...was);
    rt.dispose();
  }

  /* Solid objects of the scene with materials of three.js that stand in the water, simple or made of parts (addObject, common/objects/seaobject.js); the things of the sea itself, which the core draws, know nothing of this. They live in a layer of their own: the camera of
     the frame does not see them, they are drawn alone into pictures — as the camera sees them, for the refracted rays and for the reflected rays. The core lays the first into the frame and adds its things and the floor to the others. What is
     drawn into which picture tells the core (webgl/scene/objects.js). Transparent objects stay in the scene as they are: no haze on them, not seen in or through the water */
  const SOLID_LAYER = 1, trees = [], singles = [];   /* singles — the parts of the trees that are drawn */
  const targetOf = depth => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, ...(depth ? { depthTexture: new THREE.DepthTexture(1, 1), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }
                                                                                                   : { depthBuffer: false }) });
  let rts = null, objects = null, solidNo = 0;   /* objects — what is seen of them in this frame, null — nothing */
  let frame = null;
  const debugScene = new THREE.Scene(), packCamera = new THREE.Camera(), whole = new THREE.Box3(), B = new THREE.Box3(), P3 = new THREE.Vector3();
  const side = new THREE.Camera(), level = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), ALL = 1e5;
  side.matrixAutoUpdate = side.matrixWorldAutoUpdate = false;
  /* The picture for the refracted rays is drawn as it is seen through the water: every vertex is moved by oceanBend (common/bend.glsl), the light and the clipping stay as they are. For that a
     material takes a few lines more into its vertex shader. A ShaderMaterial of the host has to have <common> and <project_vertex> for it, else it is drawn as if there were no water */
  const bendH = { value: 0 }, bent = new WeakSet();
  function bendMaterial(m){
    if (bent.has(m)) return;
    bent.add(m);
    const own = m.onBeforeCompile, key = m.customProgramCacheKey;
    m.onBeforeCompile = function(shader, r){
      own.call(this, shader, r);
      shader.uniforms.oceanBendH = bendH;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float oceanBendH;\n' + core.bend)
        .replace('#include <project_vertex>', '#include <project_vertex>\nif (oceanBendH != 0.0) gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * oceanBend(mvPosition.xyz * mat3(viewMatrix), oceanBendH), 1.0);');
    };
    m.customProgramCacheKey = function(){ return 'oceanBend ' + key.call(this) + own.toString(); };
    m.needsUpdate = true;
  }
  const bendAll = root => root.traverse(o => { if (o.material) [].concat(o.material).forEach(bendMaterial); });
  const water = core.medium.water(64), asked = new WeakMap();   /* height of the water at the objects that stick out of it; asked — list of points → its objects */
  function colorOf(root){
    const c = [0, 0, 0];
    root.traverse(o => { for (const m of o.isMesh ? [].concat(o.material) : []) (m.color && !m.map && !m.vertexColors ? m.color.toArray() : [1, 1, 1]).forEach((v, i) => { c[i] = Math.max(c[i], v); }); });
    return c.some(v => v > 0) ? c : [1, 1, 1];
  }
  /* The sides of a part, by which it is known where it is seen (webgl/three/cube.js): from its pictures, made once, along the axes of the world, anew when it turns. null — an image of its textures has not come yet */
  const cubes = new SideCubes(THREE, renderer);
  function sidesOf(o){
    if (!o.cube && !(o.cube = cubes.of(o.object, o.color))) return null;
    const e = o.object.matrixWorld.elements;
    if (!o.turn || [0, 1, 2, 4, 5, 6, 8, 9, 10].some(i => e[i] !== o.turn[i])){ o.turn = [...e]; o.sides = SideCubes.turned(o.cube, e); }
    return o.sides;
  }
  function boxOf(root){
    whole.makeEmpty();
    root.updateWorldMatrix(true, true);
    root.traverseVisible(o => {
      if (!o.isMesh) return;
      const g = o.geometry, b = o.isInstancedMesh ? o : g;   /* a host that moves the copies calls computeBoundingBox of the InstancedMesh itself */
      if (!b.boundingBox || o.userData.moves) b.computeBoundingBox();   /* userData.moves — its vertices change from frame to frame */
      whole.union(B.copy(b.boundingBox).applyMatrix4(o.matrixWorld));
    });
    return whole.isEmpty() ? null : { lo: whole.min.toArray(), hi: whole.max.toArray() };
  }
  /* Lamps of the objects that shine in this frame or are only dark now (peak), world coordinates, of — the lamp of the object itself, added to out. The lists of the nodes are read anew in every frame: a host changes
     them at any time. After measure: it has brought the matrices up to date */
  function lampsNow(out){
    for (const tree of trees) tree.each(n => {
      let o = n.object;
      while (o && o.visible) o = o.parent;   /* o — it or something above it is hidden */
      if (!tree.on || o || !n.lamps.length) return;
      if (n.parts.length && !n.box) n.object.updateWorldMatrix(true, false);   /* all its parts are hidden: measure has not come to its matrix */
      for (const lamp of n.lamps) if (lamp.on !== false && (lamp.reach ?? 1) > 0 && Math.max(lamp.power, lamp.peak ?? 0) > 0) out.push({ ...lamp, at: P3.set(...lamp.at).applyMatrix4(n.object.matrixWorld).toArray(), of: lamp });
    });
    return out;
  }
  /* size — sides of the pictures of what is seen in the water and mirrored in it (pictureSize, webgl/scene/ground.js) */
  function targetsFor(W, H, [w, h]){   /* setSize does nothing where the size is the same */
    if (!rts) rts = { full: targetOf(true), a: targetOf(true), b: targetOf(true) };
    rts.full.setSize(W, H); rts.a.setSize(w, h); rts.b.setSize(w, h);
  }
  /* The objects of three.js that may be seen, as items for the core: before its plan */
  function solidItems(F){
    const { ox, oz } = core.origin, parts = [], local = b => ({ lo: [b.lo[0] - ox, b.lo[1], b.lo[2] - oz], hi: [b.hi[0] - ox, b.hi[1], b.hi[2] - oz] });
    for (const o of trees) o.gather((b, keep) => core.nearObject(F, local(b), keep), parts);   /* measured in prepare */
    return parts.map(o => { const sides = sidesOf(o); return { id: o.id, ...local(o.box), glow: o.glow, thin: o.thin, sides, color: sides ? null : o.color || colorOf(o.object), lamp: o.lampOf, level: o.level, of: o }; });
  }
  /* and after it: the pictures they need, null — none of them is seen */
  function solidPlan(F, items, W, H, size){
    if (!items.length){ water.at([]); return null; }
    const plan = F.solids.plan, looks = items.map((q, i) => plan.looks[i]);
    /* heights of the water at what sticks out: the last answer, by the object */
    const wet = items.filter((q, i) => plan.out[i]).slice(0, 64), points = wet.map(({ of: { box: { lo, hi } } }) => [0.5 * (lo[0] + hi[0]), 0.5 * (lo[2] + hi[2])]);
    asked.set(points, wet.map(q => q.of));
    water.at(points);
    const a = water.read();
    if (a && a !== solidPlan.last){ solidPlan.last = a; asked.get(a.points).forEach((o, i) => { o.level = a.y[i]; }); }
    if (!looks.some(l => l.direct > 0 || l.refracted > 0 || l.reflected > 0)) return null;
    targetsFor(W, H, size);
    if (plan.rect){   /* only this part of the target is cleared and drawn */
      const [x0, y0, x1, y1] = plan.rect, x = Math.floor((x0 * 0.5 + 0.5) * W), y = Math.floor((y0 * 0.5 + 0.5) * H);
      rts.full.scissorTest = true;
      rts.full.scissor.set(x, y, Math.ceil((x1 * 0.5 + 0.5) * W) - x, Math.ceil((y1 * 0.5 + 0.5) * H) - y);
    }
    return { rect: plan.rect, items: items.map((q, i) => ({ of: q.of, look: looks[i], out: plan.out[i] })), color: rts.full.texture, depth: rts.full.depthTexture };
  }
  /* After the host has taken an object out of the water: the last answer about the water holds the objects it was asked for, so it is forgotten. With the last object the pictures go too, each with its
     depth texture; solidPlan makes them anew with the next one */
  const without = (list, q) => { const i = list.indexOf(q); if (i >= 0) list.splice(i, 1); };
  function solidsLess(){
    water.clear(); solidPlan.last = null;
    if (!rts || trees.length) return;
    for (const k in rts) if (rts[k]) rts[k].dispose();
    rts = null;
  }
  /* One picture: the objects seen this way (kind), by this camera. keep: +1 — only what is above the water, −1 — only what is below it, 0 — all: an object that sticks out is cut at the
     level of the water, or its one half would hide the other from the rays */
  function drawPicture(scene, camera, target, kind, keep){
    const mask = camera.layers.mask, clear = renderer.autoClear, planes = renderer.clippingPlanes, shown = singles.map(o => o.object.visible), list = objects.items.filter(q => q.look[kind] > 0);
    const render = y => {
      if (keep){ level.normal.set(0, keep, 0); level.constant = -keep * y; }
      renderer.render(scene, camera);
      renderer.autoClear = false;
    };
    camera.layers.set(SOLID_LAYER);
    renderer.setRenderTarget(target);
    renderer.autoClear = true;
    if (keep) renderer.clippingPlanes = [level];
    core.clock.begin('picture: ' + kind);
    singles.forEach(o => { o.object.visible = list.some(q => q.of === o && !(keep && q.out)); });
    render(-keep * ALL);   /* nothing to cut */
    if (keep) for (const q of list) if (q.out){
      singles.forEach(o => { o.object.visible = o === q.of; });
      render((q.of.level || 0) - 0.25 * keep);   /* a little more than its half: the wave is not flat */
    }
    core.clock.end();
    singles.forEach((o, i) => { o.object.visible = shown[i]; });
    renderer.clippingPlanes = planes;
    renderer.autoClear = clear;
    camera.layers.mask = mask;
  }
  /* A camera of the core, matrices in its local coordinates, as a camera of three.js */
  function sideCamera({ projection, view }){
    side.projectionMatrix.fromArray(projection);
    side.projectionMatrixInverse.copy(side.projectionMatrix).invert();
    side.matrixWorld.fromArray(view).invert();
    side.matrixWorld.elements[12] += core.origin.ox; side.matrixWorld.elements[14] += core.origin.oz;
    side.matrix.copy(side.matrixWorld);
    side.matrixWorldInverse.copy(side.matrixWorld).invert();
    return side;
  }
  /* What stands in the water is drawn once, into a target of one pixel, when it has just come: from the air it is drawn into the picture of the water only, and at the first dive its geometry and its program would be a hitch */
  const warmed = new WeakSet();
  function warmSolids(scene, camera){
    const ones = singles.filter(o => !warmed.has(o));
    if (!ones.length) return;
    const rt = targetOf(true), mask = camera.layers.mask, shown = singles.map(o => o.object.visible);
    scene.traverse(o => { if (o.isLight) o.layers.enable(SOLID_LAYER); });
    singles.forEach(o => { o.object.visible = ones.includes(o); });
    camera.layers.set(SOLID_LAYER);
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    camera.layers.mask = mask;
    singles.forEach((o, i) => { o.object.visible = shown[i]; });
    rt.dispose();
    for (const q of ones) warmed.add(q);
  }
  /* A target of three.js for the passes of the core: what is bound for it in the context */
  function boundOf(rt){ renderer.setRenderTarget(rt); return core.bound(rt.width, rt.height); }
  /* The pictures for the water: what three.js draws, then the things and the floor by the core */
  function drawPictures(scene, camera){
    const F = frame, V = F.views, own = {}, seen = k => objects && objects.items.some(q => q.look[k] > 0);
    if (objects) scene.traverse(o => { if (o.isLight) o.layers.enable(SOLID_LAYER); });
    if (objects && objects.rect) drawPicture(scene, camera, rts.full, 'direct', 0);
    if (F.pics && seen('refracted')){
      bendH.value = V.refracted.bend;
      drawPicture(scene, sideCamera({ projection: V.projection, view: V.refracted.view }), rts.a, 'refracted', F.under ? 1 : -1);
      bendH.value = 0;
      own.a = boundOf(rts.a);
    }
    if (F.pics && seen('reflected')){ drawPicture(scene, sideCamera({ projection: V.projection, view: V.reflected.view }), rts.b, 'reflected', 0); own.b = boundOf(rts.b); }   /* what is on the other side of the water objpack.frag leaves out, by the real surface */
    ours(() => core.drawPictures(F, own));
  }

  /* Light of the sun or the moon, of the sky and of the water for the materials of the scene, in the same units as the ocean */
  const lights = new THREE.Group(), beam = new THREE.DirectionalLight(0xffffff, 1), dome = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  lights.name = 'ocean: light';
  lights.add(beam, beam.target, dome);
  function shine(camera){
    const l = core.light(), e = camera.matrixWorld.elements;
    beam.target.position.set(e[12], e[13], e[14]);
    beam.position.set(e[12] + 100 * l.dir[0], e[13] + 100 * l.dir[1], e[14] + 100 * l.dir[2]);
    beam.color.setRGB(...l.direct); dome.color.setRGB(...l.sky); dome.groundColor.setRGB(...l.water);
  }
  /* The lamps in the water for the materials of the scene: a PointLight each, made when the lamp is first seen, with the range of the core (common/scene/lamps.js), whose window it has itself; it is disposed
     of when the lamp does not shine any more. The number of visible lights is built into the programs of the materials, and a new number means a wait for new ones. So it depends only on how many lamps there are that shine or
     flash, up to core.lampsMax: those of F.lamps are visible, and in the places that are left others, dark between two flashes or out of the frame, with no intensity */
  const bulbs = new Map();   /* lamp of the object → its light */
  function shineLamps(F, lamps){
    const { ox, oz } = core.origin, now = new Set(lamps.map(q => q.of));
    let room = core.lampsMax;
    for (const [lamp, light] of bulbs) if (!now.has(lamp)){ lights.remove(light); light.dispose(); bulbs.delete(lamp); }
    for (const lamp of now) if (!bulbs.has(lamp)){ const light = new THREE.PointLight(0xffffff, 0, 0, 2); lights.add(light); bulbs.set(lamp, light); }
    for (const [lamp, light] of bulbs){
      const q = F.lamps.find(q => q.of === lamp);
      if (q){
        light.position.set(q.at[0] + ox, q.at[1], q.at[2] + oz);
        light.color.setRGB(...q.color);
        light.distance = q.range;
      }
      light.intensity = q ? q.power : 0;
      light.visible = !!q; if (q) room--;
    }
    for (const light of bulbs.values()) if (room > 0 && !light.visible){ light.visible = true; room--; }
  }

  /* The last pass: edges of the finished frame (scene/aa.frag), then the tone mapping and the colour space of the renderer */
  /* The outlines of far things seen from the water (webgl/scene/soften.js): after the scene, before the parts that float before the lens; they are drawn here too, into the same target */
  let soft = null, softs = null;   /* soft — the late parts of this frame, null — there is no such pass now; softs — its targets */
  const softScene = new THREE.Scene(), lateScene = new THREE.Scene();
  function softDrop(){ if (softs) for (const k in softs) softs[k].dispose(); softs = null; }
  function softDraw(target){
    const clear = renderer.autoClear, { steps, size, part } = core.soft;
    renderer.autoClear = false;
    if (target && target.depthTexture){
      if (!softs){
        const of = o => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
        softs = { share: of({ type: THREE.UnsignedByteType, format: THREE.RedFormat }), small: of({ generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), wide: of() };
      }
      const t = { frame: target.texture, depth: target.depthTexture, share: softs.share.texture, small: softs.small.texture, wide: softs.wide.texture };
      for (const step of steps){
        if (softs[step]) softs[step].setSize(...size(step, target.width, target.height));
        show([part(frame, step, t)], softScene);
        renderer.setRenderTarget(softs[step] || target);
        renderer.render(softScene, packCamera);
      }
    }
    if (soft.length){ show(soft, lateScene); renderer.setRenderTarget(target); renderer.render(lateScene, packCamera); }
    renderer.autoClear = clear;
  }

  let edges = null, wire = false;
  function edgesNew(){
    const { vs, fs } = core.edges, main = 'void main(){';
    if (fs.split(main).length !== 2) throw new Error('aa.frag: main');
    const material = new THREE.ShaderMaterial({ name: 'ocean: edges', glslVersion: THREE.GLSL3, vertexShader: cut(vs), depthTest: false, depthWrite: false,
      uniforms: { uFrame: { value: null }, uDepthT: { value: null }, uAll: { value: 0 }, uHue: { value: 0 } },
      fragmentShader: '#define gl_FragColor frag\n' + cut(fs).replace(main, 'void smoothEdges(){') + '\nvoid main(){\n  smoothEdges();\n  #include <tonemapping_fragment>\n  #include <colorspace_fragment>\n}\n' });
    const scene = new THREE.Scene(), mesh = new THREE.Mesh(geometryOf(null), material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { material, scene, camera: new THREE.Camera() };
  }

  /* Camera of three.js in the local coordinates of the core: the view matrix with the origin moved back in, in doubles */
  function viewOf(camera, W, H, sway, water){
    const m = [...camera.matrixWorldInverse.elements], { ox, oz } = core.origin;
    for (let i = 0; i < 3; i++) m[12 + i] += m[i] * ox + m[8 + i] * oz;
    return core.view(camera.projectionMatrix.elements, m, W, H, sway, water);
  }

  const size = new THREE.Vector2();
  return {
    core,            /* the API of the ocean (webgl/api.js). Its functions that draw go through the wrappers below, not directly */
    object: group,   /* add it to the scene */
    lights,          /* add them too, if the objects of the scene should be lit as the sea is */
    ours,            /* ours(f) — f works with the context itself, as all that makes or moves the things of the sea: the stage (common/objects/stage.js) and seaForObjects (common/objects/sea.js) */
    /* A solid object with materials of three.js that stands in the water, a SeaObject (common/objects/seaobject.js), simple or made of parts. It is added to the scene as usual. Then the frame is drawn by render() below */
    addObject(node){
      bendAll(node.object);
      node.object.traverse(c => c.layers.set(SOLID_LAYER));
      trees.push(node);
      node.each(n => { if (!n.parts.length){ n.id = 'one ' + solidNo++; singles.push(n); } });
    },
    /* The opposite: out of the water, between two frames. The host takes it out of the scene itself and disposes of its geometries, materials and textures: they are its own. The bulbs of its lamps go with the next frame */
    removeObject(node){ without(trees, node); node.each(n => without(singles, n)); solidsLess(); },
    textureOf,
    update: (...a) => ours(() => core.update(...a)),
    floorLimit: (...a) => ours(() => core.floorLimit(...a)),
    /* The frame for a camera, after update and before render. The matrices of the camera must be up to date (camera.updateMatrixWorld).
       W, H — size of the frame, pixels: by default that of the renderer; lamps — of the things of the sea (step of seaForObjects). Returns the frame of the core */
    prepare(camera, P, time, { W, H, sway, water, lamps = [] } = {}){
      if (!W){ renderer.getDrawingBufferSize(size); W = size.x; H = size.y; }
      for (const o of trees) o.measure(boxOf);   /* before the core: the lamps take the matrices of this frame */
      const view = viewOf(camera, W, H, sway, water), all = lampsNow([...lamps]), F = ours(() => core.prepare(view, P, time, all)), sides = core.pictureSize(F), items = solidItems(F);
      ours(() => core.planSolids(F, items));
      objects = solidPlan(F, items, W, H, sides);
      shine(camera);
      shineLamps(F, all);
      const parts = ours(() => core.parts(F, F.wire ? null : objects)), warm = parts.filter(p => p.scissor);
      if (warm.length) warmUp(warm);
      const now = parts.filter(p => !p.scissor), late = p => core.soft.late.includes(p.name);
      soft = core.soft.on(F) ? now.filter(late) : null;
      if (!F.wet) softDrop();
      show(soft ? now.filter(p => !late(p)) : now, group);
      wire = F.wire; frame = F;
      return F;
    },
    /* The frame into a target (null — the canvas): the pictures for the water, the things and the floor by the core, then renderer.render over them */
    render(scene, camera, target){
      const clear = renderer.autoClear;
      if (singles.length) warmSolids(scene, camera);
      drawPictures(scene, camera);
      renderer.setRenderTarget(target);
      renderer.clear();
      const to = core.bound(frame.v.W, frame.v.H);
      ours(() => core.drawSolids(frame, to));
      renderer.autoClear = false;
      renderer.render(scene, camera);
      renderer.autoClear = clear;
      if (soft) softDraw(target);
    },
    /* The frame is linear brightness, with highlights far above 1: render the scene into a target with a depthTexture, RGBFormat of UnsignedInt101111Type (the shaders of the ocean round to its steps, frameStep) or HalfFloatType, then
       smoothEdges(target) writes it to the current target with smooth edges, renderer.toneMapping and the colour space. A host with passes of its own
       takes the target into them instead */
    /* The debug view (webgl/scene/debug.js) over the finished frame, into the current target; returns the names of its pictures */
    debug(){
      const d = core.debug(frame, objects), clear = renderer.autoClear;
      show([d.part], debugScene);
      renderer.autoClear = false;
      renderer.render(debugScene, packCamera);
      renderer.autoClear = clear;
      return d.names;
    },
    smoothEdges(target){
      if (!edges) edges = edgesNew();
      const u = edges.material.uniforms;
      u.uFrame.value = target.texture; u.uDepthT.value = target.depthTexture; u.uAll.value = wire ? 1 : 0; u.uHue.value = frame.env.hue;
      core.clock.begin('aa');
      renderer.render(edges.scene, edges.camera);
      core.clock.end();
    },
    /* The ocean is not needed any more: its groups leave the scene, and all that it has made on the graphics card goes, first what three.js holds of it, then the core. After that nothing of it may be called.
       The renderer and its canvas are the host's, so are the objects that still stand in the water: the host takes them out of its scene and disposes of them itself */
    free(){
      group.removeFromParent(); lights.removeFromParent();
      for (const light of [beam, dome, ...bulbs.values()]) light.dispose();
      for (const n in pool) for (const o of pool[n]) o.dispose();
      for (const { uniforms, ...kinds } of materials.values()){
        for (const n in uniforms){ const t = uniforms[n].value; if (t && (t.isExternalTexture || t.isData3DTexture)) t.dispose(); }   /* only the wrapper: the texture itself is deleted by the core; the noise in space is its own */
        for (const k in kinds) kinds[k].dispose();
      }
      for (const kinds of geometries.values()) for (const k in kinds) kinds[k].dispose();
      for (const k in rts) if (rts[k]) rts[k].dispose();
      if (edges) edges.material.dispose();   /* its geometry is one of geometries */
      cubes.free(); softDrop();
      ours(() => core.free());
    },
  };
}
