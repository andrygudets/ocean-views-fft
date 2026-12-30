/* The ocean inside three.js (WebGLRenderer). The simulation and everything that is not drawn into the frame run by our own passes in the WebGL2 context of the
   renderer; the parts of the frame (webgl/scene/render.js, sceneParts) become objects of three.js with our shaders and our textures. Only documented means of three.js:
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
    if (!textures.has(t)) textures.set(t, new THREE.ExternalTexture(t));
    return textures.get(t);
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
  /* Dead coral lies thick around the things that stand on the floor (feet, below; common/objects/stage.js): the shader of the floor asks how near the foot of one is. Only here: the page without objects has the shader as it is.
     The same formula: footNear, webgpu/shaders/common/sand.wgsl, change them together */
  const FEET = SeaStage.FEET, feet = { uFeet: { value: new Float32Array(8 * FEET) }, uFeetN: { value: 0 } };
  const FEET_GLSL = `uniform vec4 uFeet[${2 * FEET}];
uniform int uFeetN;
float gFoot = 0.0;
float footNear(vec2 p, vec2 q){
  float m = 0.0;
  for (int i = 0; i < uFeetN; i++){
    vec4 a = uFeet[2 * i], b = uFeet[2 * i + 1];
    vec2 d = p - a.xy;
    float far = max(a.z, a.w) + 3.0;
    if (dot(d, d) > far * far) continue;
    d = vec2(dot(d, b.xy), dot(d, vec2(-b.y, b.x)));
    float away = length(d) * (1.0 - 1.0 / max(length(d / a.zw), 1e-3));
    m = max(m, b.z * (1.0 - smoothstep(-0.2, 0.7 + 0.35 * min(a.z, a.w), away)));
  }
  return m > 0.0 ? smoothstep(0.0, 1.0, 1.35 * m - 0.45 * vnoise(q * 1.1 + 11.3)) : 0.0;
}
`;
  function withFeet(fs){
    if (!fs.includes('void coralSand(')) return fs;
    const swap = (a, b) => { if (fs.split(a).length !== 2) throw new Error('floor.frag: ' + a); fs = fs.replace(a, () => b); };
    swap('void coralSand(', FEET_GLSL + 'void coralSand(');
    swap('d = mix(0.07, 0.40, open)', 'd = min(mix(0.07, 0.40, open) + 0.6 * gFoot, 0.9)');
    swap('fine *= 1.0 - uRubble * 0.75 * smoothstep(0.36, 0.66, 0.65 * vnoise(q / 9.0 + 31.7) + 0.35 * vnoise(q / 2.3 + 5.1));',
      'if (uRubble > 0.0) gFoot = footNear(p.xz, q);\n    fine *= 1.0 - uRubble * max(0.75 * smoothstep(0.36, 0.66, 0.65 * vnoise(q / 9.0 + 31.7) + 0.35 * vnoise(q / 2.3 + 5.1)), gFoot);');
    return fs;
  }
  function materialOf(part, kind){
    if (!materials.has(part.prog)) materials.set(part.prog, { uniforms: {} });
    const all = materials.get(part.prog);
    if (!all[kind]){
      const { vs, fs } = part.prog.src, s = part.state || {};
      const m = all[kind] = new THREE.RawShaderMaterial({ name: 'ocean: ' + part.name, glslVersion: THREE.GLSL3, vertexShader: cut(vs), fragmentShader: withFeet(cut(fs)),
        side: THREE.DoubleSide, forceSinglePass: true,   /* the water is seen from both sides, and drawn once */
        depthTest: !!s.depth, depthFunc: THREE.LessEqualDepth, depthWrite: s.depthMask !== false, toneMapped: false });
      if (m.fragmentShader.includes('uFeetN')) Object.assign(all.uniforms, feet);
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
     ORDER — renderOrder: the floor among the solid objects of the scene (0), the water and the sky after them — covered pixels are not counted; then
     the transparent objects of the scene, then the spray, the particles and the glow of the water around the lamps: laid under the particles it had dark specks */
  const ORDER = { tile: 0, pack: 0, ground: 0, floor: 0, objects: 0.5, water: 1, sky: 2, spray: 1000, snow: 1001, rays: 1001.5, soft: 0, debug: 0 };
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

  /* Solid objects of the scene that stand in the water: single ones, simple or made of parts (addObject, common/objects/seaobject.js), and sets of many (addSolids, webgl/three/solids.js). They live in a layer of their own: the camera of the
     frame does not see them, they are drawn alone into pictures — as the camera sees them, for the refracted rays and for the reflected rays — and the core lays them into the frame. What is
     drawn into which picture, and how fine, tells the core (webgl/scene/objects.js). Transparent objects stay in the scene as they are: no haze on them, not seen in or through the water */
  const SOLID_LAYER = 1, trees = [], singles = [], sets = [];   /* singles — the parts of the trees that are drawn */
  const targetOf = depth => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, ...(depth ? { depthTexture: new THREE.DepthTexture(1, 1), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }
                                                                                                   : { depthBuffer: false }) });
  const pictureNew = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });   /* for the shaders that look for the objects: with mips, for what is blurred */
  let rts = null, objects = null, ground = null, solidNo = 0;   /* ground — the picture of what lies in the water in this frame, { picA, panel }, also without any object */
  let frame = null;
  const debugScene = new THREE.Scene(), groundScene = new THREE.Scene();
  const packScene = new THREE.Scene(), packCamera = new THREE.Camera(), whole = new THREE.Box3(), B = new THREE.Box3(), P3 = new THREE.Vector3();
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
  /* Lamps of the objects that shine in this frame or are only dark now (peak), world coordinates, of — the lamp of the object itself; undefined — there are none. The lists of the nodes are read anew in every frame: a host changes
     them at any time. On the way every lamp in them gets its bulb (below), also that of an object out of the water. After measure: it has brought the matrices up to date */
  function lampsNow(){
    let out;
    for (const b of bulbs.values()) b.held = b.on = false;
    for (const tree of trees) tree.each(n => {
      if (!n.lamps.length) return;
      let o = n.object;
      while (o && o.visible) o = o.parent;   /* o — it or something above it is hidden */
      for (const lamp of n.lamps){
        const b = bulbs.get(lamp) || bulbNew(lamp);
        b.held = true;
        if (!tree.on || lamp.on === false || !((lamp.reach ?? 1) > 0)) continue;
        if (o || !(Math.max(lamp.power, lamp.peak ?? 0) > 0)) continue;
        b.on = true;
        if (n.parts.length && !n.box) n.object.updateWorldMatrix(true, false);   /* all its parts are hidden: measure has not come to its matrix */
        (out = out || []).push({ ...lamp, at: P3.set(...lamp.at).applyMatrix4(n.object.matrixWorld).toArray(), of: lamp });
      }
    });
    return out;
  }
  let mirrored = false, refracted = false;   /* the last picture of the reflections, of what is seen through the surface, had something in it */
  let planned = null;   /* the last plan, for the debug view: also when there is nothing to draw */
  function targetsFor(W, H, [w, h]){   /* setSize does nothing where the size is the same */
    if (!rts) rts = { full: targetOf(true), a: targetOf(true), b: targetOf(true), picA: pictureNew(), picB: null };
    rts.full.setSize(W, H); rts.a.setSize(w, h); rts.picA.setSize(w, h);
  }
  /* size — sides of the pictures of what is seen in the water and mirrored in it (pictureSize, webgl/scene/ground.js) */
  function solidPlan(F, W, H, size){
    const dt = Math.min(Math.max(F.time - (solidPlan.time ?? F.time), 0), 0.1);   /* 0 — the world stands */
    solidPlan.time = F.time;
    planned = null;
    water.at([]);   /* nothing sticks out, until it is found below */
    const { ox, oz } = core.origin, items = [], local = b => ({ lo: [b.lo[0] - ox, b.lo[1], b.lo[2] - oz], hi: [b.hi[0] - ox, b.hi[1], b.hi[2] - oz] });
    const near = (b, keep, size, least) => core.nearObject(F, local(b), keep, size, least);
    const parts = [];
    for (const o of trees) o.gather(near, parts);   /* measured in prepare */
    for (const o of parts){
      const sides = sidesOf(o);
      items.push({ id: o.id, ...o.box, glow: o.glow, thin: o.thin, sides, color: sides ? null : o.color || colorOf(o.object), lamp: o.lampOf, of: o });
    }
    for (const s of sets) if (s.on !== false) s.gather(near, items, cubes, id => core.objectRests(F, id));
    if (!items.length) return null;
    const mine = items.map(q => ({ id: q.id, ...local(q), glow: q.glow, thin: q.thin, sides: q.sides, color: q.color, form: q.form, lamp: q.lamp, level: q.q ? 0 : q.of.level, item: q })), plan = ours(() => core.planObjects(F, mine));
    planned = plan;
    if (!plan.rect && !plan.water) return null;
    const [w, h] = size;
    targetsFor(W, H, size);
    if (plan.reflected){ rts.b.setSize(w, h); rts.picB = rts.picB || pictureNew(); rts.picB.setSize(w, h); }
    if (plan.rect){   /* only this part of the target is cleared and drawn */
      const [x0, y0, x1, y1] = plan.rect, x = Math.floor((x0 * 0.5 + 0.5) * W), y = Math.floor((y0 * 0.5 + 0.5) * H);
      rts.full.scissorTest = true;
      rts.full.scissor.set(x, y, Math.ceil((x1 * 0.5 + 0.5) * W) - x, Math.ceil((y1 * 0.5 + 0.5) * H) - y);
    }
    /* heights of the water at what sticks out: the last answer, by the object */
    const wet = mine.filter((q, i) => plan.out[i] && !q.item.q).slice(0, 64), points = wet.map(({ item: { lo, hi } }) => [0.5 * (lo[0] + hi[0]), 0.5 * (lo[2] + hi[2])]);
    asked.set(points, wet.map(q => q.item.of));
    water.at(points);
    const a = water.read();
    if (a && a !== solidPlan.last){ solidPlan.last = a; asked.get(a.points).forEach((o, i) => { o.level = a.y[i]; }); }
    return { F, dt, plan, items: mine.map((q, i) => ({ item: q.item, look: plan.looks[i], out: plan.out[i] })), color: rts.full.texture, depth: rts.full.depthTexture,
             colorA: rts.a.texture, depthA: rts.a.depthTexture, colorB: rts.b.texture, depthB: rts.b.depthTexture, picA: rts.picA.texture, picB: rts.picB && rts.picB.texture, panel: [w, h] };
  }
  /* After the host has taken an object out of the water: the last answer about the water holds the objects it was asked for, so it is forgotten. With the last object the pictures go too, each with its
     depth texture; solidPlan makes them anew with the next one */
  const without = (list, q) => { const i = list.indexOf(q); if (i >= 0) list.splice(i, 1); };
  function solidsLess(){
    water.clear(); solidPlan.last = null;
    if (!rts || trees.length || sets.length) return;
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
    for (const s of sets) s.show(list.filter(q => q.item.of === s).map(q => ({ q: q.item.q, detail: q.look[kind], size: q.look.fade[kind] })), kind, objects.dt);
    singles.forEach(o => { o.object.visible = list.some(q => q.item.of === o && !(keep && q.out)); });
    render(-keep * ALL);   /* nothing to cut */
    for (const s of sets) s.object.visible = false;
    if (keep) for (const q of list) if (q.out && !q.item.q){
      singles.forEach(o => { o.object.visible = o === q.item.of; });
      render((q.item.of.level || 0) - 0.25 * keep);   /* a little more than its half: the wave is not flat */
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
    const ones = singles.filter(o => !warmed.has(o)), many = sets.filter(s => s.on !== false && !warmed.has(s));
    if (!ones.length && !many.length) return;
    const rt = targetOf(true), mask = camera.layers.mask, shown = singles.map(o => o.object.visible), seen = sets.map(s => s.object.visible);
    scene.traverse(o => { if (o.isLight) o.layers.enable(SOLID_LAYER); });
    singles.forEach(o => { o.object.visible = ones.includes(o); });
    for (const s of sets) s.object.visible = false;
    const ends = many.map(s => s.warm(cubes));
    camera.layers.set(SOLID_LAYER);
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    camera.layers.mask = mask;
    warmUp([core.objectsPart(frame, { plan: { rect: [-1, -1, 1, 1] }, color: rt.texture, depth: rt.depthTexture })]);
    for (const end of ends) end();
    singles.forEach((o, i) => { o.object.visible = shown[i]; }); sets.forEach((s, i) => { s.object.visible = seen[i]; });
    rt.dispose();
    for (const q of [...ones, ...many]) warmed.add(q);
  }
  function drawSolids(scene, camera){
    const F = frame, plan = objects ? objects.plan : {}, V = F.views, under = F.under;
    scene.traverse(o => { if (o.isLight) o.layers.enable(SOLID_LAYER); });
    const pack = (which, target) => { show([core.packObjects(F, objects || { colorA: rts.a.texture, depthA: rts.a.depthTexture, panel: ground.panel }, which)], packScene); renderer.setRenderTarget(target); renderer.render(packScene, packCamera); };
    if (plan.rect) drawPicture(scene, camera, rts.full, 'direct', 0);
    /* both pictures of the water: none while there is nothing in it; the first empty one is drawn, for the shaders to find nothing in it. From the water often nothing at all stands behind the surface */
    const behind = !!plan.water && plan.looks.some(l => l.refracted > 0), through = behind || (!!plan.water && refracted);
    if (plan.water || ground) refracted = behind || !!ground;
    if (ground && !through){ renderer.setRenderTarget(rts.a); renderer.clear(); }
    if (through){
      bendH.value = V.refracted.bend;
      drawPicture(scene, sideCamera({ projection: V.projection, view: V.refracted.view }), rts.a, 'refracted', under ? 1 : -1);
      bendH.value = 0;
    }
    if (plan.water){
      const some = plan.reflected && plan.looks.some(l => l.reflected > 0), mirror = some || (plan.reflected && mirrored);
      mirrored = some;
      if (mirror) drawPicture(scene, sideCamera({ projection: V.projection, view: V.reflected.view }), rts.b, 'reflected', 0);   /* what is on the other side of the water objpack.frag leaves out, by the real surface */
      if (mirror) pack(1, rts.picB);
    }
    /* the floor comes into the same picture after the objects: what they hide of it is not counted */
    if (ground){
      const clear = renderer.autoClear;
      show(ground.parts.filter(p => !p.scissor), groundScene);
      renderer.setRenderTarget(rts.a);
      renderer.autoClear = false;
      renderer.render(groundScene, packCamera);
      renderer.autoClear = clear;
    }
    if (ground || through) pack(0, rts.picA);
    for (const s of sets) s.object.visible = s.on !== false;
  }

  /* The wire mode: the objects of this frame, those that are seen in any way, by the edges of their triangles at the level of detail they are drawn with, and the bounds the engine knows them by: the box of a
     part, for a measured object of a set — its box in its own turn. Drawn over the finished meshes of the water and the floor, straight, not broken by the water; the near ones hide the far ones */
  let wires = null;
  function drawWires(scene, camera, target){
    if (!wires){
      const lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: new THREE.Color().setRGB(0.75, 0.6, 0.02) }));
      lines.frustumCulled = false;
      wires = { lines, scene: new THREE.Scene().add(lines), mesh: new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.8, 0.09, 0.05), wireframe: true }),
        body: new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }) };
    }
    const list = objects.items.map(q => ({ ...q, detail: Math.min(...['direct', 'refracted', 'reflected'].map(k => q.look[k] || Infinity)) })).filter(q => q.detail < Infinity);
    const mask = camera.layers.mask, clear = renderer.autoClear, was = scene.overrideMaterial, shown = singles.map(o => o.object.visible), e = camera.matrixWorld.elements, p = [];
    for (const { item: { lo, hi, form } } of list){
      const c = [0.5 * (lo[0] + hi[0]), 0.5 * (lo[2] + hi[2])], [ax, az] = form ? form.axis : [1, 0], [a, b] = form ? form.half : [0.5 * (hi[0] - lo[0]), 0.5 * (hi[2] - lo[2])];
      const at = k => { const u = k & 1 ? a : -a, w = k & 4 ? b : -b; p.push(c[0] + u * ax - w * az - e[12], (k & 2 ? hi : lo)[1] - e[13], c[1] + u * az + w * ax - e[14]); };
      for (let k = 0; k < 8; k++) for (const d of [1, 2, 4]) if (!(k & d)){ at(k); at(k | d); }
    }
    wires.lines.geometry.dispose();
    wires.lines.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    wires.lines.position.set(e[12], e[13], e[14]);   /* counted from the camera: far from zero 32 bits are too few */
    for (const s of sets) s.show(list.filter(q => q.item.of === s).map(q => ({ q: q.item.q, detail: q.detail, size: 1 })));
    singles.forEach(o => { o.object.visible = list.some(q => q.item.of === o); });
    renderer.setRenderTarget(target);
    renderer.autoClear = false;
    renderer.clearDepth();
    camera.layers.set(SOLID_LAYER);
    for (const m of [wires.body, wires.mesh]){ scene.overrideMaterial = m; renderer.render(scene, camera); }
    scene.overrideMaterial = was;
    camera.layers.mask = mask;
    renderer.render(wires.scene, camera);
    renderer.autoClear = clear;
    singles.forEach((o, i) => { o.object.visible = shown[i]; });
    for (const s of sets) s.object.visible = s.on !== false;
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
  /* The lamps of the objects for the materials of the scene: a PointLight each, made when the lamp is first seen, with the range of the core (common/scene/lamps.js), whose window it has itself; it is disposed
     of when the lamp is in no list any more. The number of visible lights is built into the programs of the materials, and a new number means a wait for new ones. So it depends only on how many lamps there are that shine or
     flash, up to core.lampsMax: those of F.lamps are visible, and in the places that are left others, dark between two flashes or out of the frame, with no intensity */
  const bulbs = new Map();   /* lamp of the object → { light; in this frame: held — it is in the list of some node, on — it is switched on, in the water, and shines or flashes } */
  function bulbNew(lamp){
    const light = new THREE.PointLight(0xffffff, 0, 0, 2);
    light.visible = false;
    lights.add(light);
    const b = { light, held: true, on: false };
    bulbs.set(lamp, b);
    return b;
  }
  function shineLamps(F){
    let room = core.lampsMax;
    const { ox, oz } = core.origin;
    for (const [lamp, b] of bulbs){
      if (!b.held){ lights.remove(b.light); b.light.dispose(); bulbs.delete(lamp); continue; }
      const q = F.lamps.find(q => q.of === lamp);
      if (q){
        b.light.position.set(q.at[0] + ox, q.at[1], q.at[2] + oz);
        b.light.color.setRGB(...q.color);
        b.light.distance = q.range;
      }
      b.light.intensity = q ? q.power : 0;
      b.light.visible = !!q; if (q) room--;
    }
    for (const b of bulbs.values()) if (room > 0 && b.on && !b.light.visible){ b.light.visible = true; room--; }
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
  let feetNow = [];
  return {
    core,            /* the API of the ocean (webgl/api.js). Its functions that draw go through the wrappers below, not directly */
    object: group,   /* add it to the scene */
    lights,          /* add them too, if the objects of the scene should be lit as the sea is */
    /* A solid object that stands in the water, a SeaObject (common/objects/seaobject.js), simple or made of parts. It is added to the scene as usual. Then the frame is drawn by render() below */
    addObject(node){
      bendAll(node.object);
      node.object.traverse(c => c.layers.set(SOLID_LAYER));
      trees.push(node);
      node.each(n => { if (!n.parts.length){ n.id = 'one ' + solidNo++; singles.push(n); } });
    },
    /* Many of them: a SolidSet (webgl/three/solids.js) */
    addSolids(s){ bendAll(s.object); s.object.layers.set(SOLID_LAYER); sets.push(s); },
    /* The opposite: out of the water, between two frames. The host takes it out of the scene itself and disposes of its geometries, materials and textures: they are its own. The bulbs of its lamps go with the next frame */
    removeObject(node){ without(trees, node); node.each(n => without(singles, n)); solidsLess(); },
    removeSolids(s){ without(sets, s); solidsLess(); },
    textureOf,
    /* A texture of a module that never changes, from bytes: layers of n × n texels of two channels, sampler2DArray, compressed where the card can do it. free() — not needed any more */
    tile(data, n, layers, grazing = 1){ const t = ours(() => core.tile(data, n, layers, grazing)); return { texture: textureOf(t), free: () => core.dropTile(t) }; },
    /* Where dead coral lies thick in the sand, up to SeaStage.FEET places: [{ at, axis, half, k }] (common/objects/stage.js) */
    feet(list){ feetNow = list; },
    update: (...a) => ours(() => core.update(...a)),
    floorLimit: (...a) => ours(() => core.floorLimit(...a)),
    /* The frame for a camera, after update and before render. The matrices of the camera must be up to date (camera.updateMatrixWorld).
       W, H — size of the frame, pixels: by default that of the renderer. Returns the frame of the core */
    prepare(camera, P, time, { W, H, sway, water } = {}){
      if (!W){ renderer.getDrawingBufferSize(size); W = size.x; H = size.y; }
      for (const o of trees) o.measure(boxOf);   /* before the core: the lamps take the matrices of this frame */
      feet.uFeetN.value = feetNow.length;
      feetNow.forEach(({ at, axis, half, k }, i) => feet.uFeet.value.set([at[0] - core.origin.ox, at[1] - core.origin.oz, ...half, ...axis, k, 0], 8 * i));
      const view = viewOf(camera, W, H, sway, water), lamps = lampsNow(), F = ours(() => core.prepare(view, P, time, lamps));
      const side = core.pictureSize(F);
      objects = solidPlan(F, W, H, side);
      ground = null;
      if (core.groundOn(F)){ targetsFor(W, H, side); ground = { picA: rts.picA.texture, panel: side, parts: core.groundParts(F) }; }
      shine(camera);
      shineLamps(F);
      const parts = ours(() => [...core.parts(F, F.wire ? null : objects, ground), ...(ground ? ground.parts.filter(p => p.scissor) : [])]), warm = parts.filter(p => p.scissor);
      if (warm.length) warmUp(warm);
      const now = parts.filter(p => !p.scissor), late = p => core.soft.late.includes(p.name);
      soft = core.soft.on(F) ? now.filter(late) : null;
      if (!F.wet) softDrop();
      show(soft ? now.filter(p => !late(p)) : now, group);
      wire = F.wire; frame = F;
      return F;
    },
    /* The frame into a target (null — the canvas): renderer.render, and before it the solid objects */
    render(scene, camera, target){
      warmSolids(scene, camera);
      if (objects || ground) drawSolids(scene, camera);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      if (objects && wire) drawWires(scene, camera, target);
      if (soft) softDraw(target);
    },
    /* The frame is linear brightness, with highlights far above 1: render the scene into a target of HalfFloatType with a depthTexture, then
       smoothEdges(target) writes it to the current target with smooth edges, renderer.toneMapping and the colour space. A host with passes of its own
       takes the target into them instead */
    /* The debug view (webgl/scene/debug.js) over the finished frame, into the current target; returns the names of its pictures */
    debug(){
      const d = core.debug(frame, objects || (planned && { plan: planned })), clear = renderer.autoClear;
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
      for (const light of [beam, dome, ...[...bulbs.values()].map(b => b.light)]) light.dispose();
      for (const n in pool) for (const o of pool[n]) o.dispose();
      for (const { uniforms, ...kinds } of materials.values()){
        for (const n in uniforms){ const t = uniforms[n].value; if (t && t.isExternalTexture) t.dispose(); }   /* only the wrapper: the texture itself is deleted by the core */
        for (const k in kinds) kinds[k].dispose();
      }
      for (const kinds of geometries.values()) for (const k in kinds) kinds[k].dispose();
      for (const k in rts) if (rts[k]) rts[k].dispose();
      if (edges) edges.material.dispose();   /* its geometry is one of geometries */
      cubes.free(); softDrop();
      if (wires) for (const q of [wires.lines.geometry, wires.lines.material, wires.mesh, wires.body]) q.dispose();
      ours(() => core.free());
    },
  };
}
