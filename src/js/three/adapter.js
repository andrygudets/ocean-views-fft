/* The ocean inside three.js (WebGLRenderer). The simulation and everything that is not drawn into the frame run by our own passes in the WebGL2 context of the
   renderer; the parts of the frame (js/scene/render.js, sceneParts) become objects of three.js with our shaders and our textures. Only documented means of three.js:
   renderer.getContext, resetState, ExternalTexture, RawShaderMaterial, ShaderMaterial, onBeforeRender.
   THREE — the module of three.js, renderer — a WebGLRenderer, host — as in createOcean. Checked with three.js r188. */
function createThreeOcean(THREE, renderer, host = {}){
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
  const core = ours(() => createOcean(gl, { ...host, engine: true }));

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
     lines — the edges of the mesh, for the wire mode; no mesh — a rectangle over the whole frame; points have no vertices, only their number */
  const geometries = new WeakMap(), QUAD = {}, RECT = {}, POINTS = {};
  function geometryNew(src, lines){
    const g = new THREE.BufferGeometry();
    if (src.verts){
      g.setAttribute('aPos', new THREE.BufferAttribute(src.verts, src.comps));
      g.setIndex(new THREE.BufferAttribute(lines ? src.line : src.tri, 1));
    }
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    return g;
  }
  function geometryOf(mesh, lines, rect){
    const key = rect ? RECT : !mesh ? QUAD : mesh.src.points ? POINTS : mesh;
    if (!geometries.has(key)) geometries.set(key, {});
    const g = geometries.get(key), k = lines ? 'line' : 'fill';
    if (!g[k]){
      g[k] = geometryNew(mesh ? mesh.src : { verts: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), comps: 2, tri: new Uint16Array([0, 1, 2, 2, 1, 3]) }, lines);
      if (!mesh) g[k].setAttribute('aUV', g[k].getAttribute('aPos'));
    }
    if (rect){   /* a part of the frame */
      const a = g[k].getAttribute('aUV');
      [[0, 1], [2, 1], [0, 3], [2, 3]].forEach(([x, y], i) => a.setXY(i, rect[x], rect[y]));
      a.needsUpdate = true;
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
     ORDER — renderOrder: the floor among the solid objects of the scene (0), the water and the sky after them — covered pixels are not counted; then
     the transparent objects of the scene, then the spray and the particles */
  const ORDER = { pack: 0, floor: 0, objects: 0.5, water: 1, sky: 2, spray: 1000, snow: 1001 };
  const group = new THREE.Group(), pool = {};
  group.name = 'ocean';
  function objectOf(kind, type, i){
    const list = pool[kind + type] || (pool[kind + type] = []);
    if (!list[i]){
      const o = list[i] = new THREE[type]();
      o.frustumCulled = false;   /* where the vertices stand only the shader knows; the core does not give what is outside the frame anyway */
      o.matrixAutoUpdate = false;
      o.raycast = () => {};      /* the same: ask heightQuery instead */
      /* several meshes share a material and differ by a uniform or two */
      o.onBeforeRender = (r, s, c, g, material) => {
        if (!o.userData.uni) return;
        feed(material.uniforms, o.userData.uni, valueOf);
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
          o.userData.uni = d.uni;
          o.geometry = geometryOf(d.mesh, kind === 'line', p.rect); o.material = material;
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

  /* Solid objects of the scene that stand in the water. They live in a layer of their own: the camera of the frame does not see them, they are drawn alone into a
     target, and the core lays them over the frame (objects.frag) and shows them through the water (water.frag). Transparent objects stay in the scene as
     they are: no haze on them, and not seen through the water */
  const SOLID_LAYER = 1, solids = [];
  const targetOf = depth => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, ...(depth ? { depthTexture: new THREE.DepthTexture(1, 1), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }
                                                                                                   : { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }) });
  let rts = null, objects = null;
  const packScene = new THREE.Scene(), packCamera = new THREE.Camera(), B = new THREE.Box3(), W3 = new THREE.Box3(), P3 = new THREE.Vector3();
  /* Boxes of what is seen of the solids, one per solid: { lo, hi, root } in the local coordinates of the core */
  function boxesOf(root, out, low){
    const { ox, oz } = core.origin;
    root.updateWorldMatrix(true, true);
    const whole = W3.makeEmpty();
    root.traverseVisible(o => {
      if (!o.isMesh) return;
      const g = o.geometry;
      if (o.userData.moves){   /* its vertices change from frame to frame: a rope. Only the part above the lowest height that is seen counts */
        const a = g.attributes.position, m = o.matrixWorld;
        for (let k = 0; k < a.count; k++) if (P3.fromBufferAttribute(a, k).applyMatrix4(m).y > low) whole.expandByPoint(P3);
        return;
      }
      const b = o.isInstancedMesh ? o : g;   /* a host that moves the copies calls computeBoundingBox of the InstancedMesh itself */
      if (!b.boundingBox) b.computeBoundingBox();
      whole.union(B.copy(b.boundingBox).applyMatrix4(o.matrixWorld));
    });
    if (!whole.isEmpty()) out.push({ root, lo: [whole.min.x - ox, whole.min.y, whole.min.z - oz], hi: [whole.max.x - ox, whole.max.y, whole.max.z - oz] });
  }
  function solidPlan(F, W, H){
    const items = [], low = core.sightObjects(F);
    for (const o of solids) if (o.visible) boxesOf(o, items, low);
    if (!items.length) return null;
    const plan = core.planObjects(F, items);
    if (!plan.rect && !plan.through) return null;
    if (!rts) rts = { full: targetOf(true), low: targetOf(true), packed: targetOf(false) };
    const w = Math.max(1, W >> 1), h = Math.max(1, H >> 1);
    if (rts.full.width !== W || rts.full.height !== H){ rts.full.setSize(W, H); rts.low.setSize(w, h); rts.packed.setSize(w, h); }
    if (plan.rect){   /* only this part of the target is cleared and drawn */
      const [x0, y0, x1, y1] = plan.rect, x = Math.floor((x0 * 0.5 + 0.5) * W), y = Math.floor((y0 * 0.5 + 0.5) * H);
      rts.full.scissorTest = true;
      rts.full.scissor.set(x, y, Math.ceil((x1 * 0.5 + 0.5) * W) - x, Math.ceil((y1 * 0.5 + 0.5) * H) - y);
    }
    const pick = flags => new Set(items.filter((_, i) => flags[i]).map(q => q.root));
    return { plan, direct: pick(plan.direct), below: pick(plan.below), color: rts.full.texture, depth: rts.full.depthTexture,
             colorLow: rts.low.texture, depthLow: rts.low.depthTexture, packed: rts.packed.texture };
  }
  function drawSolids(scene, camera){
    const mask = camera.layers.mask, shown = solids.map(o => o.visible);
    scene.traverse(o => { if (o.isLight) o.layers.enable(SOLID_LAYER); });
    camera.layers.set(SOLID_LAYER);
    const draw = (roots, target) => {
      solids.forEach((o, i) => { o.visible = shown[i] && roots.has(o); });
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    };
    if (objects.plan.rect) draw(objects.direct, rts.full);
    if (objects.plan.through) draw(objects.below, rts.low);
    solids.forEach((o, i) => { o.visible = shown[i]; });
    camera.layers.mask = mask;
    if (objects.plan.through){
      renderer.setRenderTarget(rts.packed);
      renderer.render(packScene, packCamera);
    }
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

  /* The last pass: edges of the finished frame (scene/aa.frag), then the tone mapping and the colour space of the renderer */
  let edges = null, wire = false;
  function edgesNew(){
    const { vs, fs } = core.edges, main = 'void main(){';
    if (fs.split(main).length !== 2) throw new Error('aa.frag: main');
    const material = new THREE.ShaderMaterial({ name: 'ocean: edges', glslVersion: THREE.GLSL3, vertexShader: cut(vs), depthTest: false, depthWrite: false,
      uniforms: { uFrame: { value: null }, uDepthT: { value: null }, uAll: { value: 0 } },
      fragmentShader: '#define gl_FragColor frag\n' + cut(fs).replace(main, 'void smoothEdges(){') + '\nvoid main(){\n  smoothEdges();\n  #include <tonemapping_fragment>\n  #include <colorspace_fragment>\n}\n' });
    const scene = new THREE.Scene(), mesh = new THREE.Mesh(geometryOf(null), material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { material, scene, camera: new THREE.Camera() };
  }

  /* Camera of three.js in the local coordinates of the core: the view matrix with the origin moved back in, in doubles */
  function viewOf(camera, W, H, sway){
    const m = [...camera.matrixWorldInverse.elements], { ox, oz } = core.origin;
    for (let i = 0; i < 3; i++) m[12 + i] += m[i] * ox + m[8 + i] * oz;
    return core.view(camera.projectionMatrix.elements, m, W, H, sway);
  }

  function queryOf(make){
    const q = ours(make);
    return { ask: (...a) => ours(() => q.ask(...a)), read: () => ours(() => q.read()), free: () => q.free() };
  }

  const size = new THREE.Vector2();
  return {
    core,            /* the API of the ocean (js/api.js). Its functions that draw go through the wrappers below, not directly */
    object: group,   /* add it to the scene */
    lights,          /* add them too, if the objects of the scene should be lit as the sea is */
    /* A solid object, or a group of them, that stands in the water; it is added to the scene as usual. Then the frame is drawn by render() below */
    addSolid(o){ o.traverse(c => c.layers.set(SOLID_LAYER)); solids.push(o); },
    textureOf,
    update: (...a) => ours(() => core.update(...a)),
    floorLimit: (...a) => ours(() => core.floorLimit(...a)),
    heightQuery: () => queryOf(core.heightQuery),
    floorQuery: () => queryOf(core.floorQuery),
    /* The frame for a camera, after update and before render. The matrices of the camera must be up to date (camera.updateMatrixWorld).
       W, H — size of the frame, pixels: by default that of the renderer. Returns the frame of the core */
    prepare(camera, P, time, { W, H, sway } = {}){
      if (!W){ renderer.getDrawingBufferSize(size); W = size.x; H = size.y; }
      const view = viewOf(camera, W, H, sway), F = ours(() => core.prepare(view, P, time));
      objects = solidPlan(F, W, H);
      shine(camera);
      const parts = core.parts(F, objects), warm = parts.filter(p => p.scissor);
      if (warm.length) warmUp(warm);
      show(parts.filter(p => !p.scissor), group);
      if (objects && objects.plan.through) show([core.packObjects(F, objects)], packScene);
      wire = F.wire;
      return F;
    },
    /* The frame into a target (null — the canvas): renderer.render, and before it the solid objects */
    render(scene, camera, target){
      if (objects) drawSolids(scene, camera);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    },
    /* The frame is linear brightness, with highlights far above 1: render the scene into a target of HalfFloatType with a depthTexture, then
       smoothEdges(target) writes it to the current target with smooth edges, renderer.toneMapping and the colour space. A host with passes of its own
       takes the target into them instead */
    smoothEdges(target){
      if (!edges) edges = edgesNew();
      const u = edges.material.uniforms;
      u.uFrame.value = target.texture; u.uDepthT.value = target.depthTexture; u.uAll.value = wire ? 1 : 0;
      renderer.render(edges.scene, edges.camera);
    },
  };
}
