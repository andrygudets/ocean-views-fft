/* The ocean inside three.js (WebGLRenderer). The simulation and everything that is not drawn into the frame run by our own passes in the WebGL2 context of the
   renderer; the parts of the frame (js/scene/render.js, sceneParts) become objects of three.js with our shaders and our textures. Only documented means of three.js:
   renderer.getContext, resetState, ExternalTexture, RawShaderMaterial.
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
  const core = ours(() => createOcean(gl, host));

  /* A texture of ours for three.js: the same WebGL texture, no copy. Its filters and wrapping are already set, three.js does not touch them */
  const textures = new WeakMap();
  function textureOf(t){
    if (!textures.has(t)) textures.set(t, new THREE.ExternalTexture(t));
    return textures.get(t);
  }
  /* The core wraps values whose type a number or an array does not tell (int, matrix, array of vectors): { t, v }; three.js takes the type from the shader */
  const valueOf = v => typeof v === 'object' && 'v' in v ? v.v : v;

  /* Meshes of the core keep their vertices in the attribute aPos, which are not positions: the bounds are set by hand, or three.js counts them from it */
  const geometries = new WeakMap();
  function geometryOf(mesh){
    if (!geometries.has(mesh)){
      const g = new THREE.BufferGeometry(), { verts, comps, tri } = mesh.src;
      g.setAttribute('aPos', new THREE.BufferAttribute(verts, comps));
      g.setIndex(new THREE.BufferAttribute(tri, 1));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
      geometries.set(mesh, g);
    }
    return geometries.get(mesh);
  }

  /* One material per program; its shaders are those of the core without the first line (#version), which three.js writes itself */
  const BLEND = { alpha: THREE.SrcAlphaFactor, premul: THREE.OneFactor };
  const materials = new Map();
  function materialOf(part){
    if (!materials.has(part.prog)){
      const { vs, fs } = part.prog.src, s = part.state || {}, cut = t => t.replace(/^#version 300 es\n/, '');
      const m = new THREE.RawShaderMaterial({ name: 'ocean: ' + part.name, glslVersion: THREE.GLSL3, vertexShader: cut(vs), fragmentShader: cut(fs), uniforms: {},
        side: THREE.DoubleSide, forceSinglePass: true,   /* the water is seen from both sides, and drawn once */
        depthTest: !!s.depth, depthFunc: THREE.LessEqualDepth, depthWrite: s.depthMask !== false, toneMapped: false });
      if (s.blend) Object.assign(m, { transparent: true, blending: THREE.CustomBlending, blendSrc: BLEND[s.blend], blendDst: THREE.OneMinusSrcAlphaFactor });
      materials.set(part.prog, m);
    }
    return materials.get(part.prog);
  }
  function feed(material, part){
    const u = material.uniforms, set = (n, v) => { if (u[n]) u[n].value = v; else u[n] = { value: v }; };
    for (const n in part.tex) set(n, textureOf(part.tex[n]));
    for (const n in part.uni) set(n, valueOf(part.uni[n]));
  }

  /* The parts of the frame as children of one group. They stand in the local coordinates of the core and carry their own matrix uVP, so the place of the group
     means nothing; the camera of three.js and all other objects stand at their true place in the world */
  const DRAWN = ['water'];
  const group = new THREE.Group(), objects = {};
  group.name = 'ocean';
  function show(parts){
    for (const n in objects) objects[n].visible = false;
    parts.forEach((p, i) => {
      if (!DRAWN.includes(p.name) || p.scissor) return;
      const material = materialOf(p), geometry = geometryOf(p.mesh);
      feed(material, p);
      let o = objects[p.name];
      if (!o){
        o = objects[p.name] = new THREE.Mesh(geometry, material);
        o.name = 'ocean: ' + p.name;
        o.frustumCulled = false;   /* where the vertices stand only the shader knows; the core does not draw what is outside the frame anyway */
        o.matrixAutoUpdate = false;
        o.raycast = () => {};      /* the same: ask heightQuery instead */
        group.add(o);
      }
      o.geometry = geometry; o.material = material; o.renderOrder = i; o.visible = true;
    });
  }

  /* Camera of three.js in the local coordinates of the core: the view matrix with the origin moved back in, in doubles */
  function viewOf(camera, W, H, sway){
    const m = [...camera.matrixWorldInverse.elements], { ox, oz } = core.origin;
    for (let i = 0; i < 3; i++) m[12 + i] += m[i] * ox + m[8 + i] * oz;
    return core.view(camera.projectionMatrix.elements, m, W, H, sway);
  }

  const size = new THREE.Vector2();
  return {
    core,            /* the API of the ocean (js/api.js). Its functions that draw go through the wrappers below, not directly */
    object: group,   /* add it to the scene */
    textureOf,
    update: (...a) => ours(() => core.update(...a)),
    floorLimit: (...a) => ours(() => core.floorLimit(...a)),
    heightQuery(){
      const q = ours(() => core.heightQuery());
      return { ask: (...a) => ours(() => q.ask(...a)), read: () => ours(() => q.read()), free: () => q.free() };
    },
    /* The frame for a camera, after update and before renderer.render. The matrices of the camera must be up to date (camera.updateMatrixWorld).
       W, H — size of the frame, pixels: by default that of the renderer. Returns the frame of the core */
    prepare(camera, P, time, { W, H, sway } = {}){
      if (!W){ renderer.getDrawingBufferSize(size); W = size.x; H = size.y; }
      const view = viewOf(camera, W, H, sway), F = ours(() => core.prepare(view, P, time));
      show(core.parts(F));
      return F;
    },
  };
}
