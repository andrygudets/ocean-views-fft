/* Corals as geometry, built once when a scene first names them. Here — what the shapes are made of: surfaces, tubes and the texture; then the rocks (rock.js), the kinds of corals and what grows on a rock (kinds.js), and where the rocks stand (corals.js). All the shapes come from the numbers of chance, the same in every run. */
const { THREE, SolidSet, core, tile } = kit;
const chance = seed => () => { seed = Math.imul(seed ^ seed >>> 15, seed | 1); seed ^= seed + Math.imul(seed ^ seed >>> 7, seed | 61); return ((seed ^ seed >>> 14) >>> 0) / 4294967296; };
const TAU = 2 * Math.PI, GOLD = Math.PI * (3 - Math.sqrt(5)), mix = (a, b, t) => a + (b - a) * t, mixC = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

/* The mesh of a stand while it grows: vertices, colours, places on the skin (below), triangles */
class Mesh {
  constructor(){ this.p = []; this.c = []; this.t = []; this.i = []; this.w = []; this.soft = null; this.place([0, 0, 0], 0); }
  /* where the next colony stands, how it is turned and along what it grows: X, Y, Z — its axes, Y — up */
  place(at, turn, Y = [0, 1, 0]){
    const x = [Math.cos(turn), 0, Math.sin(turn)], Z = norm(cross(x, Y));
    Object.assign(this, { at, X: cross(Y, Z), Y, Z, foot: at });
  }
  /* What is built from now on goes with the water (SWAY_MAIN): from the foot of its colony on, the farther the more. soft — how much, 0…1, long — its size, m, phase — 0…1, live — 0…1, how much it moves by itself, each arm in
     its own time. null — it stands still */
  bends(soft){ this.soft = soft; }
  /* what f builds stands at x, y, z of the colony, turned */
  within(x, y, z, turn, f){
    const { at, X, Y, Z } = this, c = Math.cos(turn), s = Math.sin(turn);
    Object.assign(this, { at: at.map((v, i) => v + x * X[i] + y * Y[i] + z * Z[i]), X: X.map((v, i) => v * c + Z[i] * s), Z: Z.map((v, i) => v * c - X[i] * s) });
    f();
    Object.assign(this, { at, X, Z });
  }
  put([x, y, z], [r, g, b], u, v, w, k){
    const { at, X, Y, Z } = this;
    for (let i = 0; i < 3; i++) this.p.push(at[i] + x * X[i] + y * Y[i] + z * Z[i]);
    this.c.push(r, g, b); this.t.push(u, v, w, k);
    const s = this.soft;
    if (s){ const l = Math.max(Math.hypot(...sub(this.p.slice(-3), this.foot)) / s.long - 0.1, 0); this.w.push(Math.min(s.soft * s.long * l * Math.sqrt(l) / SWAY_MOST, 1), s.phase, s.live, Math.min(s.long / SWAY_MOST, 1)); } else this.w.push(0, 0, 0, 0);
    return this.p.length / 3 - 1;
  }
  /* A closed surface around an axis: f(v, a) — { p, c, skin } at v, 0…1 from its pole to its foot, and at the angle a; it looks outward where v goes from the top down */
  around(cols, rows, f){
    const o = f(0, 0), pole = this.put(o.p, o.c, ...o.skin);
    let was = 0;
    for (let j = 1; j <= rows; j++){
      const first = this.p.length / 3;
      for (let k = 0; k < cols; k++){ const q = f(j / rows, TAU * k / cols); this.put(q.p, q.c, ...q.skin); }
      for (let k = 0; k < cols; k++){
        const n = (k + 1) % cols;
        if (j === 1) this.i.push(pole, first + n, first + k);
        else this.i.push(was + k, was + n, first + k, was + n, first + n, first + k);
      }
      was = first;
    }
  }
  /* A branch along the points path, [x, y, z], with the radii and the colours there, sides around it, a pointed end tip further on. The skin goes up one half of it and comes back down the other, so it has no seam; a quarter of a face aside, or with an odd number of sides one face would have the same place all across, and its pattern would be stretched into stripes. flat — how
     thin it is across, 1 — round */
  tube(path, radii, cols, sides, tip, flat = 1, skin = DOTS){
    if (this.soft && this.soft.live) this.soft.phase = (this.soft.phase + 0.618) % 1;
    const n = path.length, d = norm(sub(path[n - 1], path[0])), u = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cross(d, u), long = path.map(q => Math.hypot(...sub(q, path[0])));
    let was = 0;
    for (let j = 0; j < n; j++){
      const first = this.p.length / 3;
      for (let k = 0; k < sides; k++){
        const a = TAU * k / sides, half = (k + 0.25) / sides, x = radii[j] * Math.cos(a), y = flat * radii[j] * Math.sin(a);
        this.put(path[j].map((v, i) => v + u[i] * x + w[i] * y), cols[j], ...onSkin(skin, radii[j] * TAU * Math.min(half, 1 - half) + path[0][0], long[j] + path[0][2]));
      }
      if (j) for (let k = 0; k < sides; k++){ const m = (k + 1) % sides; this.i.push(was + k, was + m, first + k, was + m, first + m, first + k); }
      was = first;
    }
    const end = this.put(path[n - 1].map((v, i) => v + d[i] * tip), cols[n - 1], ...onSkin(skin, path[0][0], long[n - 1] + tip + path[0][2]));
    for (let k = 0; k < sides; k++) this.i.push(was + k, was + (k + 1) % sides, end);
  }
  /* A flat band along the path, seen from both sides, wide[j] to each side of it, with count pinnules of the skin COMB */
  comb(path, wide, cols, count){
    if (this.soft && this.soft.live) this.soft.phase = (this.soft.phase + 0.618) % 1;
    const n = path.length, first = this.p.length / 3;
    for (let j = 0; j < n; j++){
      const d = norm(sub(path[Math.min(j + 1, n - 1)], path[Math.max(j - 1, 0)])), u = norm(cross(d, Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0])), w = cross(u, d), y = count * j / (n - 1) / 64;
      [[1, 0], [0, 0.06], [-1, 0], [0, -0.06]].forEach(([a, b]) => this.put(path[j].map((v, i) => v + wide[j] * (a * u[i] + b * w[i])), cols[j], Math.abs(a), y, 0, COMB));
      if (j) for (let k = 0; k < 4; k++){ const o = first + 4 * j, l = (k + 1) % 4; this.i.push(o - 4 + k, o - 4 + l, o + k, o - 4 + l, o + l, o + k); }
    }
  }
  /* 36 bytes a vertex: places 32 bits a number, normals and what gives way to the water 8, colours 16 (they are dark: in 8 bits their steps show), places on the skin 16, as shares of SKIN_FAR tiles */
  geometry(){
    const g = new THREE.BufferGeometry(), n = this.p.length / 3, pack = (from, Type, top, last) => { const out = new Type(4 * n), size = from.length / n; for (let i = 0; i < n; i++){ out[4 * i + 3] = last; for (let c = 0; c < size; c++) out[4 * i + c] = Math.round(top * Math.min(Math.max(from[size * i + c], -1), 1)); } return new THREE.BufferAttribute(out, 4, true); };
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.i), 1));
    g.computeVertexNormals();
    g.setAttribute('normal', pack(g.attributes.normal.array, Int8Array, 127, 0));
    g.setAttribute('color', pack(this.c, Uint16Array, 65535, 65535));
    g.setAttribute('sway', pack(this.w, Uint8Array, 255, 0));
    g.setAttribute('skin', pack(this.t.map(v => v / SKIN_FAR), Int16Array, 32767, 0));
    return g;
  }
}

/* The mesh g of a stand once more, coarser: all its vertices within a cell of the side cell, m, become one, by the area around each. So corals and the lumps of the rock give way to their colour and to the shape of the whole; the skin is that of
   the rock, nothing of it bends or is cut out. A triangle that has less than three of the new corners is gone */
function coarser(g, cell){
  const p = g.attributes.position, c = g.attributes.color, index = g.index.array, at = new Map(), of = new Int32Array(p.count), sum = [], m = new Mesh(), seen = new Set(), P = i => [p.getX(i), p.getY(i), p.getZ(i)];
  for (let i = 0; i < p.count; i++){
    const key = P(i).map(v => Math.floor(v / cell)).join(' ');
    if (!at.has(key)){ at.set(key, sum.length); sum.push(new Float64Array(7)); }
    of[i] = at.get(key);
  }
  for (let t = 0; t < index.length; t += 3){
    const v = [index[t], index[t + 1], index[t + 2]], q = v.map(P), area = Math.hypot(...cross(sub(q[1], q[0]), sub(q[2], q[0]))) + 1e-9;
    v.forEach((i, k) => { const s = sum[of[i]]; for (let j = 0; j < 3; j++) s[j] += area * q[k][j]; s[3] += area * c.getX(i); s[4] += area * c.getY(i); s[5] += area * c.getZ(i); s[6] += area; });
  }
  /* the means lie nearer to the middle than what they stand for: each axis is stretched to the spread of the vertices of g */
  const all = sum.reduce((p, s) => p + s[6], 0), mid = [0, 1, 2].map(j => sum.reduce((p, s) => p + s[j], 0) / all), was = [0, 0, 0];
  for (let t = 0; t < index.length; t += 3){ const q = [0, 1, 2].map(k => P(index[t + k])), area = Math.hypot(...cross(sub(q[1], q[0]), sub(q[2], q[0]))) + 1e-9; for (const v of q) for (let j = 0; j < 3; j++) was[j] += area * (v[j] - mid[j]) ** 2; }
  const wide = was.map((v, j) => Math.sqrt(v / Math.max(sum.reduce((p, s) => p + (s[6] > 0 ? s[6] * (s[j] / s[6] - mid[j]) ** 2 : 0), 0), 1e-9)));
  const node = sum.map(s => { if (!(s[6] > 0)) return -1; const q = [0, 1, 2].map(j => mid[j] + wide[j] * (s[j] / s[6] - mid[j])); return m.put(q, [3, 4, 5].map(j => s[j] / s[6]), ...onRock(q)); });
  for (let t = 0; t < index.length; t += 3){
    const v = [0, 1, 2].map(k => node[of[index[t + k]]]);
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue;
    const k = v.indexOf(Math.min(...v)), key = v[k] + ' ' + v[(k + 1) % 3] + ' ' + v[(k + 2) % 3];
    if (!seen.has(key)){ seen.add(key); m.i.push(...v); }
  }
  return m.geometry();
}

/* The skin of the corals and of the rock under them: one tile that repeats, SKIN_N² texels with mip levels, a pattern in each channel, its mean 0.5, and the slopes of each. A coral has SKIN_SIDE m of it, so a texel is about a millimetre near the camera; from afar
   the coarse levels are read, that are even, and the relief goes with them. A place on the skin is four numbers: a colony has two of them and 0, a rock its place in space, for it is wrapped from three sides, along each
   axis; of a fleshy colony, whose pattern is drawn larger than life, the third one is by how much (onFlesh); the last one says which pattern:
     MAZE — winding ridges of a brain coral. Reaction and diffusion make them (Gray and Scott; so does Infinigen, Raistrick et al. 2023), in thousands of steps; what comes out is a pattern of one wavelength in all directions, and a
       sum of plane waves with wave numbers on one ring gives the same labyrinth at once. Across the ridges go fine ribs;
     CELLS — a comb of cups with walls between them and a rib or two in each: the second distance to random points less the first;
     DOTS — pores of branches, plates and Porites: small cups with a light rim;
     SMOOTH — the bare skin of soft corals: no pattern;
     POLYPS — small flowers all over it: CELLS, much finer, and at the edge of a body, where it is seen from the side, they stand out one by one: what lies between them is not drawn;
     COMB — an arm of a feather star, a flat band: its place is 0 along the middle and 1 at the edges, and the number of the pinnule; between the pinnules nothing is drawn;
     BUBBLES — bladders full of water, as large as grapes, one on another without a gap: counted as balls of different size, whichever stands out most; toward its edge a bladder is paler, for there the light goes through it, and between them
       it is dark; at the edge of the body they stand out one by one;
     ROCK — dead reef: lumps with cracks between them, a noise folded at its middle in five octaves; grains; here and there holes of different size, bored by worms and mussels */
const SKIN_N = 512, MAZE = 0, CELLS = 1, DOTS = 2, ROCK = 3, SMOOTH = 4, POLYPS = 5, COMB = 6, BUBBLES = 7, SKIN_SIDE = [0.6, 0.6, 0.6, 1.6, 0.6, 0.22, 1, 0.75], SKIN_FAR = 16, SKIN_STEEP = [0.5, 0.5, 0.5, 0.25];   /* m, by the pattern; the farthest place on the skin, tiles; by the pattern, the slope that counts as 1, by a texel: 0.5 is the steepest there may be */
const onSkin = (k, x, y) => [x / SKIN_SIDE[k], y / SKIN_SIDE[k], 0, k], onFlesh = (k, x, y, fine) => [x / SKIN_SIDE[k], y / SKIN_SIDE[k], fine, k], onRock = p => [...p.map(v => v / SKIN_SIDE[ROCK]), ROCK];
const FLESH_MEAN = 0.18;   /* takes back what the dark hollows take from the mean of the colour of a fleshy coral */
function skinTexture(){
  const N = SKIN_N, out = Array.from({ length: 4 }, () => new Float32Array(N * N)), rnd = chance(4711), wave = Float32Array.from({ length: N }, (_, k) => Math.cos(TAU * k / N));
  /* all of it closes over the side of the tile */
  const ring = (count, r) => Array.from({ length: count }, (_, k) => { const a = Math.PI * (k + rnd()) / count, q = r * (0.95 + 0.1 * rnd()); return [Math.round(q * Math.cos(a)), Math.round(q * Math.sin(a)), Math.floor(N * rnd())]; });
  const waves = (list, x, y) => { let s = 0; for (const [a, b, c] of list) s += wave[(a * x + b * y + c) & (N - 1)]; return s; };
  let near = 9, next = 9;   /* distances to the nearest and to the second of random points, one in a cell, n × n cells, in cells */
  const points = n => { const p = Float32Array.from({ length: 2 * n * n }, () => 0.12 + 0.76 * rnd()); return (x, y) => {
    const X = x * n / N, Y = y * n / N, i = Math.floor(X), j = Math.floor(Y);
    near = next = 9;
    for (let m = -1; m <= 1; m++) for (let l = -1; l <= 1; l++){
      const k = 2 * (((j + m + n) % n) * n + (i + l + n) % n), u = i + l + p[k] - X, v = j + m + p[k + 1] - Y, d = u * u + v * v;
      if (d < near){ next = near; near = d; } else if (d < next) next = d;
    }
    near = Math.sqrt(near); next = Math.sqrt(next);
  }; };
  const grid = n => { const p = Float32Array.from({ length: n * n }, () => rnd()); return (x, y) => {
    const X = x * n / N, Y = y * n / N, i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), q = (j + 1) % n * n, o = j * n, w = (i + 1) % n;
    return (p[o + i] * (1 - a) + p[o + w] * a) * (1 - b) + (p[q + i] * (1 - a) + p[q + w] * a) * b;
  }; };
  const maze = ring(18, 28), ribs = ring(10, 120), cups = points(40), pores = points(88), holes = points(17), noise = [5, 11, 24, 52, 113, 230].map(grid);
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++){
    const grain = noise[5](x, y) - 0.5, fine = noise[4](x, y) - 0.5, m = waves(maze, x, y), ridge = smooth(-1.5, 1.5, m);
    out[MAZE][i] = ridge * (1 - 0.35 * smooth(1.5, 4, m)) + 0.05 * waves(ribs, x, y) * ridge * (1 - ridge) * 4 + 0.12 * grain;   /* a shallow furrow along the top of a ridge */
    cups(x, y);
    const wall = smooth(0.34, 0.04, next - near);
    out[CELLS][i] = 0.85 * wall + 0.35 * smooth(0.2, 0.05, near) + 0.18 * fine + 0.12 * grain;
    pores(x, y);
    out[DOTS][i] = 0.75 * smooth(0.12, 0.3, near) * smooth(0.62, 0.36, near) + 0.2 * noise[2](x, y) + 0.2 * grain;
    /* the noise is bent by itself, or the cracks follow its lattice */
    const bx = x + 38 * noise[0](y, x) + 11 * noise[2](x, y), by = y + 38 * noise[1](x, y) + 11 * noise[2](y, x), wrap = v => v % N;
    let lump = 0, a = 1;
    for (let k = 0; k < 5; k++, a *= 0.62) lump += a * Math.sqrt(Math.abs(2 * noise[k](wrap(bx + 71 * k), wrap(by + 37 * k)) - 1));
    holes(wrap(bx), wrap(by));
    const size = 0.34 * smooth(0.52, 0.8, noise[1](wrap(x + 200), y));   /* 0 — no hole there */
    out[ROCK][i] = (lump + 0.5 * noise[0](x, y) + 0.3 * grain) * (size > 0.05 ? 0.35 + 0.65 * smooth(0.6 * size, size, near) : 1);
  }
  /* each pattern from its darkest 1 % to its lightest 1 %, then shifted to the mean 0.5: the colour of a coral stays what was measured */
  /* Layers of two channels: MAZE and CELLS; DOTS and ROCK; then a layer for each of the four with its slopes along x and y. A slope found on the screen, from pixel to pixel, is one for every 2 × 2 pixels: near by it shows as a net of squares */
  const data = new Uint8Array(2 * 6 * N * N);
  out.forEach((v, c) => {
    const some = Float32Array.from({ length: 4096 }, (_, k) => v[k * 61 % v.length]).sort(), lo = some[41], hi = some[4054], q = v.map(z => Math.min(Math.max((z - lo) / (hi - lo), 0), 1)), up = 0.5 - q.reduce((a, b) => a + b, 0) / q.length;
    for (let k = 0; k < q.length; k++) data[2 * ((c >> 1) * N * N + k) + (c & 1)] = Math.round(255 * Math.min(Math.max(q[k] + up, 0), 1));
    const slope = v => Math.round(127.5 + 127.5 * Math.min(Math.max(0.5 * v / SKIN_STEEP[c], -1), 1));
    for (let y = 0, k = 0, o = 2 * (2 + c) * N * N; y < N; y++) for (let x = 0; x < N; x++, k++){
      data[o++] = slope(q[y * N + (x + 1) % N] - q[y * N + (x + N - 1) % N]); data[o++] = slope(q[(y + 1) % N * N + x] - q[(y + N - 1) % N * N + x]);
    }
  });
  return tile(data, N, 6, 4);
}
/* What is soft goes with the water, all of a sea by one count: nothing is known of the single colony. Its ends go as far as the water at them, that is with the particles around the camera: the long waves reach the floor, the short ones
   die out near the surface (orbitShare, common/ocean/spectrum.js: change them together); from the camera the shift of each runs over the reef as a wave of its length. The farther it goes for the size of the colony, the less it follows; it leans a little with the current and sinks as it leans.
   Anemones and feather stars move their arms besides, slowly, each in its own time. Equal shapes in different places do not move as one: by its place each is softer or stiffer and has its own time.
   Two of each, of the long and of the short waves: swayU — shift of the water at the surface at the camera and about a quarter of a period ago, m: x, z, x, z; swayK — wave number along x, along z, and that by which the shift falls with the
   depth, 1/m. swayC — the current, m/s, x, z, and the place of the set less that of the shift, x, z; swayY — height of the set, twice the depth of the sea, m, time, s, repeats after 200π */
const SWAY_MOST = 1.5;   /* m: sway.x and sway.w = 1 */
const swayStill = () => ({ swayU: { value: [new THREE.Vector4(), new THREE.Vector4()] }, swayK: { value: [new THREE.Vector3(), new THREE.Vector3()] }, swayC: { value: new THREE.Vector4() }, swayY: { value: new THREE.Vector3() }, skinSoft: { value: new THREE.Vector3(0, 1, 1) } });
const SWAY_HEAD = `
attribute vec4 sway;   /* how far it may go, shares of SWAY_MOST; phase; how much it moves by itself; size of the colony, shares of SWAY_MOST */
uniform vec4 swayU[2], swayC;
uniform vec3 swayK[2], swayY;`, SWAY_MAIN = `
if (sway.x > 0.0){
#ifdef USE_BATCHING
  mat4 own = batchingMatrix;
#else
  mat4 own = mat4(1.0);
#endif
  vec3 w = (own * vec4(transformed, 1.0)).xyz;
  float size = length(own[0].xyz), y = min(w.y + swayY.x, 0.0), mine = fract(sin(dot(own[3].xz, vec2(12.99, 78.23))) * 437.58), a = 6.2832 * (sway.y + mine);
  vec2 v = vec2(0.0);
  for (int i = 0; i < 2; i++){
    float f = dot(swayK[i].xy, w.xz + swayC.zw), k = swayK[i].z;
    v += (swayU[i].xy * cos(f) + swayU[i].zw * sin(f)) * (exp(k * y) + exp(-k * max(swayY.y + y, 0.5 * swayY.y)));
  }
  v *= (0.8 + 0.4 * mine) / (${SWAY_MOST.toFixed(1)} * sway.w * size);
  v = v / sqrt(1.0 + 2.5 * dot(v, v)) + 0.5 * swayC.xy;
  vec3 d = vec3(v.x, -0.4 * dot(v, v), v.y) + 0.22 * sway.z * sin(swayY.z * vec3(0.71, 0.43, 0.59) + a * vec3(1.0, 3.0, 2.0));
  transformed += d * mat3(own) * ${SWAY_MOST.toFixed(1)} * sway.x / size;
}`;
/* The material of three.js with that skin: it makes the colour of the vertices lighter and darker and turns the normal by the slope of the pattern, as a bump map does. The rock channel is read once more, five times as large and from a
   coarser level: soft patches that hide the repeats, and on the rock those of pink coralline algae */
function skinMaterial(map, sway = swayStill()){
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  m.onBeforeCompile = shader => {
    shader.uniforms.skinMap = { value: map }; Object.assign(shader.uniforms, sway);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 skin;\nvarying vec4 vSkin;\nvarying vec3 vSide;' + SWAY_HEAD).replace('#include <begin_vertex>', `#include <begin_vertex>\nvSkin = ${SKIN_FAR}.0 * skin;\nvSide = normal;` + SWAY_MAIN);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
uniform vec3 skinSoft;   /* by a metre of the way the water blurs the pattern (soft, webgl/api.js); so many times coarser at most; so many times for an eye in the air */
uniform highp sampler2DArray skinMap;   /* the patterns and their slopes (skinTexture), compressed */
#define ROCKS(p) vec3(p, 1.0)
varying vec4 vSkin;
varying vec3 vSide;   /* normal of the rock in its own axes: from which sides it is wrapped here */
vec3 skinG;    /* slope of the pattern along the places on the skin, m by a tile */
/* The slope of pattern k at p, by a tile */
vec2 slopeAt(vec2 p, float k, vec2 dx, vec2 dy){ return (textureGrad(skinMap, vec3(p, 2.0 + k), dx, dy).rg * 255.0 / 127.5 - 1.0) * (k > 2.5 ? ${(SKIN_STEEP[ROCK] * SKIN_N).toFixed(1)} : ${(SKIN_STEEP[DOTS] * SKIN_N).toFixed(1)}); }
vec3 ballN;    /* normal of a bladder along the skin and out of it */
/* The bladder that stands out most at p, a cell of the lattice for each: its normal, and how high it is here, about 0…1; cut — by how much it stands out over the next one: 0 — here they meet */
vec4 bladder(vec2 p, out float cut){
  vec2 i = floor(p), f = p - i;
  vec4 best = vec4(0.0, 0.0, 1.0, 0.0);
  float next = 0.0;
  for (int m = -1; m <= 1; m++) for (int l = -1; l <= 1; l++){
    vec2 c = vec2(l, m), q = i + c, u = fract(sin(vec2(dot(q, vec2(127.1, 311.7)), dot(q, vec2(269.5, 183.3)))) * 43758.5453), d = f - c - 0.15 - 0.7 * u;
    float r = 0.68 + 0.27 * fract(7.3 * u.x + 3.1 * u.y), z = sqrt(max(r * r - dot(d, d), 0.0)), h = z > 0.0 ? z + 0.3 * fract(5.7 * u.y + 1.9 * u.x) : 0.0;
    if (h > best.w){ next = best.w; best = vec4(vec3(d, z) / r, h); } else next = max(next, h);
  }
  cut = best.w - next;
  return best;
}
/* The rock from one side: the pattern and its patches, −1…1, and its slope along p. Near by its grains come in: the same pattern once more, seven times as fine. dx, dy — steps of p to the next pixels */
vec4 rockSide(vec2 p, vec2 dx, vec2 dy){
  float s = textureGrad(skinMap, ROCKS(p), dx, dy).g, px = 0.7 * ${SKIN_N}.0 * length(abs(dx) + abs(dy)), near = smoothstep(1.0, 0.4, px);   /* px — texels in a pixel */
  vec2 g = slopeAt(p, 3.0, dx, dy);
  if (near > 0.0){
    vec2 q = 7.3 * p.yx + 0.21, qx = 7.3 * dx.yx, qy = 7.3 * dy.yx;
    s += near * 0.35 * (textureGrad(skinMap, ROCKS(q), qx, qy).g - 0.5);
    g += near * 0.35 * 7.3 * slopeAt(q, 3.0, qx, qy).yx;
  }
  return vec4(2.0 * vec2(s, textureGrad(skinMap, ROCKS(0.19 * p.yx + 0.37), dx.yx, dy.yx).g) - 1.0, 2.0 * g);
}
/* The labyrinth and the comb (xy) and the slope of the layer k (zw) at the level lod, by a cubic B-spline: so near the squares of the texels do not show */
vec4 smoothSkin(vec2 p, float lod, float k){
  float n = ${SKIN_N}.0 * exp2(-lod);
  vec2 x = p * n - 0.5, i = floor(x), f = x - i, e = 1.0 - f, a = e * e * e / 6.0, b = (4.0 - 3.0 * f * f * (2.0 - f)) / 6.0, d = f * f * f / 6.0, c = 1.0 - a - b - d;
  vec4 at = (i.xyxy + vec4(b / (a + b) - 0.5, d / (c + d) + 1.5)) / n, g = vec4(a + b, c + d), v = vec4(0.0);
  for (int m = 0; m < 4; m++){
    vec2 q = vec2((m & 1) == 0 ? at.x : at.z, m < 2 ? at.y : at.w);
    v += ((m & 1) == 0 ? g.x : g.z) * (m < 2 ? g.y : g.w) * vec4(textureLod(skinMap, vec3(q, 0.0), lod).rg, (textureLod(skinMap, vec3(q, k), lod).rg * 255.0 / 127.5 - 1.0) * ${(SKIN_STEEP[MAZE] * SKIN_N).toFixed(1)});
  }
  return v;
}
/* Thick flesh, as of Lobophyllia (maze) and Diploastrea (cells): the pattern is drawn 1 / p.z larger than on other corals, its folds are as much higher (skinG) and round: it is read from a smoothed level. Of the comb of cells the walls are the
   hollows here, and each cell is a low dome with a mouth in the middle. The flesh is of nearly one colour, only the narrow hollows are dark, and the tops are paler. Near by it has wrinkles and warts of life size: the labyrinth and the
   pores once more, much finer. s — the pattern and the patches, −1…1; returns the same for the colour, its mean 0 */
vec2 fleshy(vec3 p, vec2 dx, vec2 dy, vec2 s, bool maze){
  float big = 1.0 / p.z, px = 0.7 * ${SKIN_N}.0 * length(abs(dx) + abs(dy)), seen = smoothstep(8.0, 3.0, px);   /* px — texels in a pixel */
  if (seen <= 0.0) return vec2(0.0, s.y);   /* from afar their mean */
  vec4 f = smoothSkin(p.xy, maze ? 2.0 : 1.0, maze ? 2.0 : 3.0);
  float hollow = maze ? smoothstep(0.34, 0.16, f.x) : smoothstep(0.5, 0.78, f.y), top = maze ? smoothstep(0.55, 0.8, f.x) : smoothstep(0.45, 0.3, f.y);
  s.x = seen * (${FLESH_MEAN.toFixed(2)} - 1.2 * hollow + 0.25 * top);
  skinG.xy = seen * big * (maze ? 3.0 : -2.4) * f.zw;
  float k = 4.3 * big, l = 2.1 * big, near = smoothstep(6.0, 2.0, px * k);
  if (near > 0.0){
    vec2 q = k * p.yx + 0.21, qx = k * dx.yx, qy = k * dy.yx, w = l * p.xy + 0.57, wx = l * dx, wy = l * dy;
    float open = near * (1.0 - 0.7 * hollow);
    s.x += open * (0.4 * (textureGrad(skinMap, vec3(q, 0.0), qx, qy).r - 0.5) + 0.4 * (textureGrad(skinMap, vec3(w, 1.0), wx, wy).r - 0.5));
    skinG.xy += open * (0.3 * k * slopeAt(q, 0.0, qx, qy).yx + 0.3 * l * slopeAt(w, 2.0, wx, wy));
  }
  return s;
}`).replace('#include <color_fragment>', `#include <color_fragment>
{
  vec4 is = vec4(lessThan(abs(vSkin.wwww - vec4(0.0, 1.0, 2.0, 3.0)), vec4(0.5)));
  float coarse = skinSoft.z * min(exp(skinSoft.x * length(vViewPosition)), skinSoft.y);   /* what the water blurs is read from a coarser level, and the grains of the rock are not counted there */
  vec3 p = vSkin.xyz, dx = coarse * dFdx(p), dy = coarse * dFdy(p);
  vec2 s = vec2(0.0);   /* the pattern, the patches */
  ballN = vec3(0.0, 0.0, 1.0); skinG = vec3(0.0);
  if (is.w > 0.5){
    vec3 w = pow(abs(normalize(vSide)), vec3(5.0));
    w = max(w / (w.x + w.y + w.z) - 0.03, 0.0); w /= w.x + w.y + w.z;
    vec4 q;
    if (w.x > 0.0){ q = w.x * rockSide(p.zy, dx.zy, dy.zy); s += q.xy; skinG.zy += q.zw; }
    if (w.y > 0.0){ q = w.y * rockSide(p.xz, dx.xz, dy.xz); s += q.xy; skinG.xz += q.zw; }
    if (w.z > 0.0){ q = w.z * rockSide(p.xy, dx.xy, dy.xy); s += q.xy; skinG.xy += q.zw; }
  } else if (vSkin.w > 6.5){
    float cut;
    vec4 b = bladder(34.0 * p.xy, cut);
    float seen = smoothstep(0.55, 0.2, 34.0 * max(length(dx.xy), length(dy.xy)));   /* from afar their mean */
    if (abs(dot(normalize(vNormal), normalize(vViewPosition))) < seen * (0.42 - 0.5 * b.w)) discard;
    diffuseColor.rgb *= mix(0.85, (0.55 + 0.45 * b.w + 0.55 * smoothstep(0.3, 0.1, cut)) * mix(0.42, 1.0, smoothstep(0.0, 0.1, cut)), seen);
    ballN = mix(vec3(0.0, 0.0, 1.0), b.xyz, 0.9 * seen);
  } else if (vSkin.w > 5.5){
    float y = 64.0 * p.y, w = fwidth(y);   /* pinnules: thin ones side by side, each narrower toward its end; from afar half of the band is left */
    if (w < 1.0 ? p.x > 0.16 && abs(fract(y) - 0.5) > 0.36 - 0.2 * p.x : p.x > 0.55) discard;
  } else {
    if (vSkin.w > 4.5) is.y = 1.0;
    s = 2.0 * vec2(dot(textureGrad(skinMap, vec3(p.xy, is.x + is.y > 0.5 ? 0.0 : 1.0), dx.xy, dy.xy).rg, is.x + is.y > 0.5 ? is.xy : is.zw) + 0.5 * (1.0 - is.x - is.y - is.z), textureGrad(skinMap, ROCKS(0.19 * p.yx + 0.37), dx.yx, dy.yx).g) - 1.0;
    if (vSkin.w > 4.5 && abs(dot(normalize(vNormal), normalize(vViewPosition))) < 0.5 - 0.5 * s.x) discard;
    if (is.x + is.y + is.z > 0.5) skinG.xy = 2.0 * slopeAt(p.xy, dot(is.yz, vec2(1.0, 2.0)), dx.xy, dy.xy);
    if (p.z > 0.01) s = fleshy(p, dx.xy, dy.xy, s, is.x > 0.5);
  }
  if (vSkin.w > 4.5 && vSkin.w < 5.5) diffuseColor.rgb *= 1.0 + 0.35 * s.x;   /* the flowers are lighter than the branch between them */
  diffuseColor.rgb *= (1.0 + dot(is, vec4(0.55, 0.55, 0.4, 0.6)) * s.x) * (1.0 + 0.3 * s.y) * mix(vec3(1.0), vec3(1.15, 0.84, 1.05), is.w * smoothstep(0.15, 0.55, s.y));
  skinG *= dot(is, vec4(0.004, 0.0035, 0.0015, 0.012));   /* heights of the patterns, m */
}`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
if (vSkin.w > 6.5) roughnessFactor = 0.3;   /* wet */`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 X = dFdx(-vViewPosition), Y = dFdy(-vViewPosition), A = cross(Y, normal), B = cross(normal, X);
  float D = dot(X, A) * faceDirection;
  normal = normalize(abs(D) * normal - sign(D) * (dot(skinG, dFdx(vSkin.xyz)) * A + dot(skinG, dFdy(vSkin.xyz)) * B));
  if (vSkin.w > 6.5){   /* the directions of the skin on the surface */
    vec2 u = dFdx(vSkin.xy), v = dFdy(vSkin.xy);
    vec3 T = A * u.x + B * v.x, S = A * u.y + B * v.y;
    float k = max(dot(T, T), dot(S, S));
    if (k > 0.0) normal = normalize((T * ballN.x + S * ballN.y) * sign(D) / sqrt(k) + normal * ballN.z);
  }
}`);
  };
  return m;
}
