/* The ground on the processor: the same heights as in the textures of the floor (webgl/scene/floortex.js), read back once, when a floor appears, and how strongly it bends. By them the triangles of its mesh are divided (webgl/scene/floormesh.js) and
   every question of JavaScript about the ground is answered at once (floorProbe, floorUnder). On WebGPU the card itself does the same: webgpu/shaders/scene/floorsplit.wgsl */
const FIELD_ALL = 87381, FT_CELL = FT_T / FT_N, FT_LOW = -1, FT_HIGH = 4, FT_MEAN = 0.6, FT_BIG = 2, FT_FINE = 0.1, FT_BENDS = 2, FT_PIXEL = 0.3;   /* FIELD_ALL — places of a layer in the field, all its levels: 256² + 128² + … + 1 (common/halving.wgsl); then FT_D, FT_H0, FT_HR, FT_HM, FT_K8, FT_K18, FT_SOFT of
                                                                                                                                                 common/scene.glsl; FT_PIXEL — so fine a floor the mesh has, m to a pixel (floorHc) */
/* form — of floorForm (common/scene/floor.js), of this frame: the limit under the waves moves; layers — of the tile, then of every map: { rel — heights as the texture has them, 0…1023, in mips as far as they are read, bend, top — how strongly the ground bends, 1/m, and its highest place, m, the most in every
   square of 1, 2, 4… cells, 256² of them at first } */
let ground = null;
const fieldAt = (l, x, y) => (262144 - (262144 >> 2 * l)) / 3 + y * (256 >> l) + x;

function layerOf(words, map, form){
  const n = FT_N, m = n - 1, N = n / 2, rel = new Uint16Array(n * n), sx = new Float32Array(n * n), sy = new Float32Array(n * n), bend = new Float32Array(FIELD_ALL), top = new Float32Array(FIELD_ALL);
  for (let i = 0; i < n * n; i++){
    const w = words[i], a = w >> 10 & 1023, b = w >> 20 & 1023;
    rel[i] = w & 1023;
    sx[i] = map ? (a - 512) / 511 : a * 2 / 1023 - 1; sy[i] = map ? (b - 512) / 511 : b * 2 / 1023 - 1;
  }
  const kx = map ? 0.5 * form.map[2] * n : 0.5 / FT_CELL, ky = map ? 0.5 * form.map[3] * n : 0.5 / FT_CELL, low = map ? form.mapH[0] : FT_LOW, high = (map ? form.mapH[1] : FT_HIGH) / 1023;
  const at = map ? v => Math.min(Math.max(v, 0), m) : v => v & m;   /* the tile repeats, a map ends */
  for (let y = 0; y < n; y++){
    const up = at(y - 1) * n, down = at(y + 1) * n, row = y * n;
    for (let x = 0; x < n; x++){
      const l = row + at(x - 1), r = row + at(x + 1), u = up + x, d = down + x, i = row + x, a = (sx[r] - sx[l]) * kx, b = (sy[r] - sy[l]) * kx, c = (sx[d] - sx[u]) * ky, e = (sy[d] - sy[u]) * ky, o = (y >> 1) * N + (x >> 1);
      const v = Math.sqrt(a * a + b * b + c * c + e * e) + (map ? (sx[i] * sx[i] + sy[i] * sy[i]) / (2 * FT_BENDS) : 0), h = low + high * rel[i];   /* a map bends to its limit too (floorGround) */
      if (v > bend[o]) bend[o] = v;
      if (!(x & 1) && !(y & 1) || h > top[o]) top[o] = h;
    }
  }
  for (let l = 1; l <= 8; l++) for (let y = 0, k = 256 >> l; y < k; y++) for (let x = 0; x < k; x++){
    const o = fieldAt(l, x, y), p = fieldAt(l - 1, 2 * x, 2 * y), q = p + 2 * k;
    bend[o] = Math.max(bend[p], bend[p + 1], bend[q], bend[q + 1]); top[o] = Math.max(top[p], top[p + 1], top[q], top[q + 1]);
  }
  return { rel: [rel], bend, top };
}
/* The next mip of the heights: the mean of four */
function mipOf(a){
  const n = Math.sqrt(a.length), k = n / 2, out = new Float32Array(k * k);
  for (let y = 0; y < k; y++) for (let x = 0; x < k; x++){ const o = 2 * (y * n + x); out[y * k + x] = 0.25 * (a[o] + a[o + 1] + a[o + n] + a[o + n + 1]); }
  return out;
}
/* A floor has appeared: array — its texture of the relief, layers — how many of it are used. The page waits for the card, once */
function groundRead(floor, array, layers){
  const form = floorForm(floor), words = new Uint32Array(FT_N * FT_N);
  ground = { form, layers: [], lods: [Math.log2(FT_PIXEL / FT_CELL), Math.max(Math.log2(FT_PIXEL * Math.max(form.map[2], form.map[3]) * FT_N), 0)] };   /* lods — the levels at which the tile and a map are read for the mesh */
  for (let l = 0; l < layers; l++){
    gpuReadLayer(array, l, FT_N, words);
    const q = layerOf(words, l > 0, form);
    for (let k = 0; k < Math.ceil(ground.lods[l ? 1 : 0]); k++) q.rel.push(mipOf(q.rel[k]));
    ground.layers.push(q);
  }
  floorTreeDrop();   /* its triangles are of another ground */
}
function groundDrop(){ ground = null; floorTreeDrop(); }

/* Heights of the layer q at u, v, in its sides: between the texels as the card does it */
function relief(a, u, v){
  const n = a.length === FT_N * FT_N ? FT_N : Math.sqrt(a.length), m = n - 1, x = u * n - 0.5, y = v * n - 0.5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, p = (j & m) * n, q = (j + 1 & m) * n, k = i & m, l = i + 1 & m;
  return ((a[p + k] * (1 - f) + a[p + l] * f) * (1 - g) + (a[q + k] * (1 - f) + a[q + l] * f) * g) / 1023;
}
function reliefAt({ rel }, u, v, lod){
  const k = Math.floor(lod), f = lod - k, h = relief(rel[k], u, v);
  return f > 0 ? h + f * (relief(rel[k + 1], u, v) - h) : h;
}
const far8X = (x, z) => (0.7986 * x - 0.6018 * z) / (8 * FT_T) + 0.37, far8Z = (x, z) => (0.6018 * x + 0.7986 * z) / (8 * FT_T) + 0.61;   /* ftU8 */
/* The ground at the point x, z of the world, m over the depth of the sea, before it bends to the limit under the waves (groundBent). fine — with its smallest hummocks, as an eye beside it sees it, else as the mesh has it: a copy of floorGround of common/scene.glsl, change them together */
function groundAt(x, z, fine = false){
  const { layers, form, lods } = ground, tile = layers[0];
  let h = FT_LOW + FT_HIGH * reliefAt(tile, x / FT_T, z / FT_T, fine ? 0 : lods[0]) + FT_BIG * (FT_LOW + FT_HIGH * relief(tile.rel[0], far8X(x, z), far8Z(x, z)) - FT_MEAN) + 1.5;
  if (fine) h += FT_FINE * (FT_LOW + FT_HIGH * relief(tile.rel[0], (0.6018 * x + 0.7986 * z) * 8 / FT_T + 0.13, (0.6018 * z - 0.7986 * x) * 8 / FT_T + 0.79) - FT_MEAN);
  if (form.mapH[3]){
    const [, , kx, kz] = form.map, at = form.at, lod = fine ? 0 : lods[1], e = Math.min(2 ** lod / FT_N, 0.5);
    let k = 0;
    for (let i = 1; i < at.length; i++) if (Math.abs(x - at[i][0]) * kx < 0.5 && Math.abs(z - at[i][1]) * kz < 0.5) k = i;
    h += form.mapH[0] + form.mapH[1] * reliefAt(layers[1 + k], Math.min(Math.max((x - at[k][0]) * kx + 0.5, e), 1 - e), Math.min(Math.max((z - at[k][1]) * kz + 0.5, e), 1 - e), lod);
  }
  return h;
}
function groundBent(h){
  if (!ground.form.mapH[3]) return h;
  const top = ground.form.mapH[2], w = Math.min(Math.max(0.5 + 0.5 * (top - h) / FT_BENDS, 0), 1);
  return top + (h - top) * w - FT_BENDS * w * (1 - w);
}

/* The most of a layer in a square around u, v, cells of its first level, hx, hz — half of its sides: into mostBend, mostTop, if it is more than what stands there. The tile repeats, a map ends */
let mostBend = 0, mostTop = 0;
function mostAt({ bend, top }, map, u, v, hx, hz){
  const l = Math.min(Math.max(Math.ceil(Math.log2(Math.max(Math.max(hx, hz) / 1.5, 1))), 0), 8), n = 256 >> l, z = 1 << l, m = n - 1;
  let x0 = Math.floor((u - hx) / z), x1 = Math.floor((u + hx) / z), y0 = Math.floor((v - hz) / z), y1 = Math.floor((v + hz) / z);
  if (map){ x0 = Math.min(Math.max(x0, 0), m); x1 = Math.min(Math.max(x1, 0), m); y0 = Math.min(Math.max(y0, 0), m); y1 = Math.min(Math.max(y1, 0), m); } else { x1 = Math.min(x1, x0 + m); y1 = Math.min(y1, y0 + m); }
  const from = fieldAt(l, 0, 0);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++){ const o = from + (y & m) * n + (x & m); if (bend[o] > mostBend) mostBend = bend[o]; if (top[o] > mostTop) mostTop = top[o]; }
}

/* A probe of the ground for up to n points, as a probe of the water (webgl/ocean/heights.js): at(points), read(), clear(), free(). The ground stands on the processor, so the answer is there at the next read(), as long as the floor is on */
let groundNow = null;   /* { depth — of the waves, m, time } of the last step; null — the floor is off, or not read yet */
function floorProbe(n){
  let points = [], due = false, answer = null;
  return {
    at(list){
      if (list.length > n) fail(L('A probe of the heights for ' + n + ' points got ', 'Запрос высот на ' + n + ' точек получил ') + list.length);
      points = list; due = true;
    },
    read(){
      if (due && points.length && groundNow){ due = false; const { depth, time } = groundNow, none = points.map(() => 0); answer = { time, points, y: points.map(([x, z]) => groundBent(groundAt(x, z)) - depth), sx: none, sz: none }; }
      return answer;
    },
    clear(){ points = []; due = false; answer = null; },
    free(){ this.clear(); },
  };
}
/* Before every step of the world: the ground of this frame */
function groundStep(P, time){
  const on = P.bottom && ground && ftKind === P.floor.kind;
  if (on) ground.form = floorForm(P.floor);
  groundNow = on ? { depth: P.depth, time } : null;
}
