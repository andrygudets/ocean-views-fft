/* A set of many things of a few forms, as the reefs: the same for its modules as SolidSet of the page of three.js (webgl/three/solids.js), but the sea draws it itself (webgpu/scene/objects.js). Its geometry comes from three.js, and so do the uniforms of its
   material; the shader of the material is a file of the module (material, src/objects/<name>/module.json).
   new SolidSet(THREE, { shapes: [levels of each, geometries], errors — m, material, max, color }); lay(list, origin) — the things there are now: { id, shape, matrix, size, form }; lift(y); on — whether it is seen */
const THING_CORNER = 9;
/* The vertices of a geometry in the words of scene/objects.wgsl. m — into the axes of the thing; colour, rough — of the material, glows — share of its own light */
function thingWords(THREE, g, { matrix = null, colour = [1, 1, 1], rough = 0.9, glows = 0, into = null, from = 0 } = {}){
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, sway = g.attributes.sway, skin = g.attributes.skin, bone = g.attributes.bone, out = into || new Uint32Array(THING_CORNER * p.count), f = new Float32Array(out.buffer, out.byteOffset, out.length), v = new THREE.Vector3(), N = matrix ? new THREE.Matrix3().getNormalMatrix(matrix) : null;
  const s8 = x => Math.round(127 * Math.min(Math.max(x, -1), 1)) & 255, u16 = x => Math.round(65535 * Math.min(Math.max(x, 0), 1)), s16 = x => Math.round(32767 * Math.min(Math.max(x, -1), 1)) & 65535, u8 = x => Math.round(255 * Math.min(Math.max(x, 0), 1));
  for (let i = 0, o = THING_CORNER * from; i < p.count; i++, o += THING_CORNER){
    v.fromBufferAttribute(p, i); if (matrix) v.applyMatrix4(matrix);
    f[o] = v.x; f[o + 1] = v.y; f[o + 2] = v.z;
    v.fromBufferAttribute(n, i); if (N) v.applyMatrix3(N); v.normalize();
    out[o + 3] = s8(v.x) | s8(v.y) << 8 | s8(v.z) << 16;
    const [r, q, b] = c ? [c.getX(i), c.getY(i), c.getZ(i)] : [1, 1, 1];
    out[o + 4] = u16(r * colour[0]) | u16(q * colour[1]) << 16; out[o + 5] = u16(b * colour[2]) | u16(rough) << 16;
    out[o + 6] = sway ? u8(sway.getX(i)) | u8(sway.getY(i)) << 8 | u8(sway.getZ(i)) << 16 | u8(sway.getW(i)) << 24 : bone ? bone.getX(i) : 0;
    out[o + 7] = skin ? s16(skin.getX(i)) | s16(skin.getY(i)) << 16 : s16(glows); out[o + 8] = skin ? s16(skin.getZ(i)) | s16(skin.getW(i)) << 16 : 0;
  }
  return out;
}
/* Roughly what the six sides of a form look like, from +x to −z: mean colour and how much of its box each fills, by what is seen of it from there: the form is laid on SIDE_CELLS² cells, in each the nearest triangle. As SideCubes of the page of
   three.js (webgl/three/cube.js). By the areas of the triangles alone a rock with its colonies, which hide one another, would fill its whole box */
const SIDE_CELLS = 32;
function thingSides(words, index){
  const N = SIDE_CELLS, f = new Float32Array(words.buffer, words.byteOffset, words.length), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const i of index) for (let k = 0; k < 3; k++){ const v = f[THING_CORNER * i + k]; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }
  const sides = [], deep = new Float32Array(N * N), who = new Int32Array(N * N);
  for (let k = 0; k < 3; k++) for (const to of [1, -1]){
    const u = (k + 1) % 3, w = (k + 2) % 3, ku = N / Math.max(hi[u] - lo[u], 1e-9), kw = N / Math.max(hi[w] - lo[w], 1e-9);
    deep.fill(-Infinity); who.fill(-1);
    for (let t = 0; t < index.length; t += 3){
      const [a, b, c] = [0, 1, 2].map(i => THING_CORNER * index[t + i]), x0 = (f[a + u] - lo[u]) * ku, y0 = (f[a + w] - lo[w]) * kw, x1 = (f[b + u] - lo[u]) * ku - x0, y1 = (f[b + w] - lo[w]) * kw - y0, x2 = (f[c + u] - lo[u]) * ku - x0, y2 = (f[c + w] - lo[w]) * kw - y0;
      const area = x1 * y2 - x2 * y1;
      if (Math.abs(area) < 1e-9) continue;
      const left = Math.max(Math.ceil(x0 + Math.min(0, x1, x2) - 0.5), 0), right = Math.min(Math.floor(x0 + Math.max(0, x1, x2) - 0.5), N - 1), low = Math.max(Math.ceil(y0 + Math.min(0, y1, y2) - 0.5), 0), top = Math.min(Math.floor(y0 + Math.max(0, y1, y2) - 0.5), N - 1);
      for (let y = low; y <= top; y++) for (let x = left; x <= right; x++){
        const dx = x + 0.5 - x0, dy = y + 0.5 - y0, p = (dx * y2 - x2 * dy) / area, q = (x1 * dy - dx * y1) / area;
        if (p < 0 || q < 0 || p + q > 1) continue;
        const d = to * (f[a + k] + p * (f[b + k] - f[a + k]) + q * (f[c + k] - f[a + k])), o = y * N + x;
        if (d > deep[o]){ deep[o] = d; who[o] = a; }
      }
    }
    const sum = [0, 0, 0, 0];
    for (const a of who) if (a >= 0){ sum[0] += (words[a + 4] & 65535) / 65535; sum[1] += (words[a + 4] >>> 16) / 65535; sum[2] += (words[a + 5] & 65535) / 65535; sum[3]++; }
    sides.push(sum[3] ? [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3], sum[3] / (N * N)] : [1, 1, 1, 0]);
  }
  return sides;
}
class SolidSet {
  static core = null;   /* the ocean; set by the page (page/page-webgpu-ready.js) */
  static shaders = new Map();   /* function that makes the module → text of its material; the same */
  constructor(THREE, { shapes, errors, material, max }){
    const { things } = SolidSet.core;
    Object.assign(this, { THREE, max, material, object: new THREE.Object3D(), on: true, y: 0, origin: null, byId: new Map(), all: [], base: things.base(), B: new THREE.Box3() });
    this.look = this.#look(material);
    this.boxes = shapes.map(s => { s[0].computeBoundingBox(); return s[0].boundingBox.clone(); });
    this.shapes = shapes.map(s => {
      const levels = s.map(g => ({ words: thingWords(THREE, g, { rough: material.roughness, colour: material.color.toArray() }), index: Uint32Array.from(g.index.array) })), l = levels[Math.min(1, levels.length - 1)];
      return things.shape({ levels, errors, sides: thingSides(l.words, l.index), material: this.look.of });
    });
  }
  /* The material: its uniforms by the public hook of three.js for them, onBeforeCompile, its text from the module */
  #look(material){
    const { things } = SolidSet.core, text = SolidSet.now;
    if (!text) return { of: things.plain, set(){} };
    const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
    material.onBeforeCompile(shader);
    const kinds = {}, maps = {}, of = v => v.isVector4 || v.isVector3 ? v.toArray() : v.isVector2 ? v.toArray() : v;
    for (const [n, { value: v }] of Object.entries(shader.uniforms)){
      if (v && v.tex) maps[n] = v;
      else kinds[n] = Array.isArray(v) ? `vec4f[${v.length}]` : v.isVector4 ? 'vec4f' : v.isVector3 ? 'vec3f' : v.isVector2 ? 'vec2f' : 'f32';
    }
    const { of: made, set } = things.material(text, kinds, maps);
    return { of: made, set(){ const now = {}; for (const n in kinds){ const v = shader.uniforms[n].value; now[n] = Array.isArray(v) ? v.flatMap(q => [...of(q), 0, 0].slice(0, 4)) : of(v); } set(now); } };
  }
  lay(list, origin){
    const { things } = SolidSet.core, was = this.byId, moved = !this.origin || origin.some((v, i) => v !== this.origin[i]);
    this.object.position.set(...origin); this.origin = origin; this.byId = new Map();
    list = list.slice(0, this.max);
    for (const o of list){ const q = was.get(o.id); if (q && q.shape === o.shape){ this.byId.set(o.id, q); was.delete(o.id); } }
    for (const q of was.values()) q.thing.free();
    for (const o of list){
      let q = this.byId.get(o.id);
      if (q && !moved && q.source === o.matrix) continue;
      if (!q) this.byId.set(o.id, q = { shape: o.shape, thing: things.thing(this.shapes[o.shape], this.base) });
      const e = [...o.matrix.elements], b = o.form, near = p => p.map((v, i) => v - origin[i]);
      this.B.copy(this.boxes[o.shape]).applyMatrix4(o.matrix);
      e[12] -= origin[0]; e[13] -= origin[1]; e[14] -= origin[2];
      q.source = o.matrix;
      q.thing.set({ m: e, lo: near(b ? b.lo : this.B.min.toArray()), hi: near(b ? b.hi : this.B.max.toArray()), form: b ? [...b.axis, ...b.half] : null, size: o.size });
    }
  }
  lift(y){ this.y = y; this.object.position.y = this.origin[1] + y; }
  /* Before every frame */
  step(){ this.base.set(this.object.position.toArray(), this.on !== false && !!this.origin); this.look.set(); }
  free(){ const { things } = SolidSet.core; for (const q of this.byId.values()) q.thing.free(); for (const s of this.shapes) things.dropShape(s); this.base.free(); this.byId.clear(); }
}
