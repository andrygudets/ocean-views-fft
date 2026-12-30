/* The colour of a thing from its six sides, by which it is known where it is seen at all (webgl/scene/objects.js): as if it were drawn onto a cube texture with one pixel a side. Rough on purpose.
   SIDES — the order of the sides: outward along +x, −x, +y, −y, +z, −z. A side is [r, g, b, fill]: the share of light that it reflects, linear, the mean over what is seen of the thing from there; fill — the share of the
   picture, as large as its box, that the thing fills.
   new SideCubes(THREE, renderer) — of(what, color) — the sides in the axes of the thing, null while an image of one of its textures has not come: ask again later. what — an object of three.js, all that is visible in it, or
     { geometry, material }; color — [r, g, b] in place of the colours of the materials, null — theirs. A material without color, as a ShaderMaterial, counts as white. Nothing of the thing is changed;
   free() — not needed any more */
class SideCubes {
  static SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  static PX = 32;   /* side of a picture, pixels */
  constructor(THREE, renderer){
    Object.assign(this, { THREE, renderer, target: null, used: [], out: new Float32Array(4 * 6 * SideCubes.PX ** 2) });
    this.camera = new THREE.OrthographicCamera(); this.back = new THREE.Color();
  }
  of(what, color = null){
    const { THREE } = this, things = [], root = what.isObject3D ? what : null;
    if (root) root.traverseVisible(o => { if (o.isMesh) things.push(o); }); else things.push(what);
    const maps = things.flatMap(o => [].concat(o.material)).flatMap(m => [m.map, m.alphaMap]).filter(Boolean);
    if (maps.some(t => !t.isExternalTexture && !(t.image && t.image.complete !== false))) return null;

    /* The same shapes in a scene of their own, in the axes of the thing, with materials that show the colour itself: no light, no variants of the materials of the thing. Those of the thing before are disposed of only after this
       picture: the programs stay for the next one */
    const scene = new THREE.Scene(), box = new THREE.Box3(), one = new THREE.Box3(), back = root ? root.matrixWorld.clone().invert() : null, was = this.used;
    this.used = [];
    const plain = m => {
      const q = new THREE.MeshBasicMaterial({ map: m.map || null, alphaMap: m.alphaMap || null, alphaTest: m.alphaTest, vertexColors: m.vertexColors, side: m.side, visible: m.visible, toneMapped: false, fog: false });
      if (m.color) q.color.copy(m.color);
      this.used.push(q);
      return q;
    };
    for (const o of things){
      const { geometry: g, material: m } = o, many = o.isInstancedMesh, material = Array.isArray(m) ? m.map(plain) : plain(m), mesh = many ? new THREE.InstancedMesh(g, material, o.count) : new THREE.Mesh(g, material), b = many ? o : g;
      if (many) Object.assign(mesh, { instanceMatrix: o.instanceMatrix, instanceColor: o.instanceColor });   /* those of the thing: this mesh is not disposed of, or they would go too */
      mesh.frustumCulled = mesh.matrixAutoUpdate = false;
      if (root) mesh.matrix.multiplyMatrices(back, o.matrixWorld);
      if (!b.boundingBox) b.computeBoundingBox();
      box.union(one.copy(b.boundingBox).applyMatrix4(mesh.matrix));
      scene.add(mesh);
    }
    if (!box.isEmpty()) this.#draw(scene, box);
    for (const m of was) m.dispose();
    return box.isEmpty() ? SideCubes.SIDES.map(() => [...(color || [1, 1, 1]), 0]) : this.#mean(color);
  }
  /* The six pictures side by side in one target and its numbers into out */
  #draw(scene, box){
    const { THREE, renderer: r, camera, out } = this, { PX, SIDES } = SideCubes, size = box.getSize(new THREE.Vector3()).toArray(), at = box.getCenter(new THREE.Vector3()), far = Math.hypot(...size) + 1e-3;
    if (!this.target) this.target = new THREE.WebGLRenderTarget(6 * PX, PX, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const was = [r.getRenderTarget(), r.getActiveCubeFace(), r.getActiveMipmapLevel()], { autoClear, clippingPlanes } = r, alpha = r.getClearAlpha();
    r.getClearColor(this.back);
    r.setClearColor(0, 0); r.clippingPlanes = [];
    this.target.viewport.set(0, 0, 6 * PX, PX);
    r.setRenderTarget(this.target);
    r.clear();
    r.autoClear = false;
    SIDES.forEach((n, k) => {
      const i = k >> 1, [w, h] = i === 0 ? [size[2], size[1]] : i === 1 ? [size[0], size[2]] : [size[0], size[1]];   /* the width goes along x or z, the height along y or, seen from above and below, z */
      camera.right = Math.max(0.5 * w, 1e-6 * far); camera.top = Math.max(0.5 * h, 1e-6 * far);
      camera.left = -camera.right; camera.bottom = -camera.top; camera.near = 0; camera.far = 2 * far;
      camera.updateProjectionMatrix();
      camera.up.set(0, i === 1 ? 0 : 1, i === 1 ? 1 : 0);
      camera.position.set(...n).multiplyScalar(far).add(at);
      camera.lookAt(at);
      this.target.viewport.set(k * PX, 0, PX, PX);
      r.setRenderTarget(this.target);   /* it takes the viewport of the target now */
      r.render(scene, camera);
    });
    r.readRenderTargetPixels(this.target, 0, 0, 6 * PX, PX, out);
    r.autoClear = autoClear; r.clippingPlanes = clippingPlanes;
    r.setClearColor(this.back, alpha);
    r.setRenderTarget(...was);
  }
  #mean(color){
    const { PX, SIDES } = SideCubes, { out } = this;
    const sides = SIDES.map((_, k) => {
      const s = [0, 0, 0, 0];
      for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++){ const i = 4 * ((6 * y + k) * PX + x); for (let c = 0; c < 4; c++) s[c] += out[i + c]; }
      return [...(color || s.slice(0, 3).map(v => v / Math.max(s[3], 1))), s[3] / PX ** 2];
    });
    /* a side with nothing on it, as that of a plane seen along it: the mean colour of the others */
    const full = sides.filter(s => s[3] > 0);
    for (const s of sides) if (!s[3]) for (let c = 0; c < 3; c++) s[c] = full.length ? full.reduce((p, q) => p + q[c], 0) / full.length : 1;
    return sides;
  }
  free(){
    for (const m of this.used) m.dispose();
    if (this.target) this.target.dispose();
    this.used = []; this.target = null;
  }
  /* The sides along the axes of the world, of a thing turned by the matrix e, elements of a Matrix4: the side that looks along n is the sum of the three sides of the thing that look there, each with the square of the
     part of n along it (an ambient cube) */
  static turned(sides, e){
    const axes = [0, 4, 8].map(k => { const l = Math.hypot(e[k], e[k + 1], e[k + 2]) || 1; return [e[k] / l, e[k + 1] / l, e[k + 2] / l]; });
    return SideCubes.SIDES.map((_, k) => {
      const out = [0, 0, 0, 0];
      axes.forEach((a, i) => {
        const n = k & 1 ? -a[k >> 1] : a[k >> 1], s = sides[2 * i + (n < 0 ? 1 : 0)];
        for (let c = 0; c < 4; c++) out[c] += n * n * s[c];
      });
      return out;
    });
  }
}
