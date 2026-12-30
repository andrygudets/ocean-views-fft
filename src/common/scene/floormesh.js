/* The mesh of the floor: ready pieces of FL_SIDE x FL_SIDE m that stand still in the world and repeat. A mesh that slid with the camera met the top of a
   coral head now with a vertex, now between two, and far heads jumped up and down.
   A piece is any geometry: a vertex is (x, y, z), x and z inside the piece, y — height above the smooth floor, which the shader adds from the floor tile
   (scene/floor.vert). So it may hold rocks or arches later; now it is built here: a sheet, sparse on the even sand, and a dome per coral head.
   The heads repeat after the period of the floor tile FT_T, so there are (FT_T / FL_SIDE)² different pieces with coral and one without.
   Seen from above, the floor is drawn by the water shader from the heights, without this mesh: overhangs would not show there. */
const FL_SIDE = 32, FL_VAR = FT_T / FL_SIDE, FL_HEAD = 4;   /* FL_HEAD — cell of the coral heads, m (coralHeads, common/scene.glsl) */
/* Levels of detail: step of the sheet, m; rings of a dome (shares of its radius) and its sides; the level serves pieces nearer than far, m */
const FL_LODS = [
  { step: 1, rings: [0.3, 0.55, 0.8], sides: 10, far: 20 },
  { step: 2, rings: [0.35, 0.7],      sides: 8,  far: 55 },
  { step: 4, rings: [0.5],            sides: 6,  far: Infinity },
];
const FL_WHOLE = 100;      /* from this distance on, m, one piece holds a whole period, FT_T × FT_T, with the same vertices as the pieces it stands for: far away hundreds of them were one thin strip on the screen, and each cost the processor as much as a near one */
const FL_SKIRT = 0.6;      /* the edge of a sheet hangs down by this, m: it closes the slits between levels of detail */
const FL_RANGE_DRY = 400;  /* how far the floor is drawn for a camera in the air (wire mode), m */

/* Copies of hash22Q (common/noise.glsl) and coralHeads (common/scene.glsl): a cell of the period and what stands in it */
function flHash(x, y){
  const n = Math.imul(Math.imul(x, 1597334673) ^ Math.imul(y, 3812015801), 1597334673);
  return [(n >>> 8) / 16777216, (Math.imul(n, 48271) >>> 8) / 16777216];
}
function flHead(cx, cy){
  const m = FT_T / FL_HEAD, x = ((cx % m) + m) % m, y = ((cy % m) + m) % m;
  const rk = flHash(x + 71, y + 29);
  if (rk[1] > 0.55) return null;
  const c = flHash(x, y);
  return { x: (cx + c[0]) * FL_HEAD, z: (cy + c[1]) * FL_HEAD, R: (0.15 + 0.3 * rk[0]) * FL_HEAD, H: 0.3 + 0.9 * flHash(x + 13, y + 91)[0] };
}
function flHeads(x, z){
  const i = Math.floor(x / FL_HEAD), j = Math.floor(z / FL_HEAD);
  let h = 0;
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++){
    const c = flHead(i + a, j + b);
    if (!c) continue;
    const s = 1 - ((x - c.x) ** 2 + (z - c.z) ** 2) / (c.R * c.R);
    if (s > 0) h += c.H * s * s;
  }
  return h;
}

/* One piece at one level; (vi, vj) — its place in the period of the coral, coral — with heads or without, side — m */
function flPiece(lod, vi, vj, coral, side = FL_SIDE){
  const v = [], tri = [], n = side / lod.step, put = (x, y, z) => v.push(x, y, z) / 3 - 1;
  const quad = (a, b, c, d) => tri.push(a, c, b, b, c, d);
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) put(i * lod.step, 0, j * lod.step);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++){
    const a = j * (n + 1) + i;
    quad(a, a + 1, a + n + 1, a + n + 2);
  }
  for (const at of [k => [k, 0], k => [k, n], k => [0, k], k => [n, k]])
    for (let k = 0, low = 0; k <= n; k++){
      const [i, j] = at(k), was = low;
      low = put(i * lod.step, -FL_SKIRT, j * lod.step);
      if (k > 0){ const [pi, pj] = at(k - 1); quad(pj * (n + 1) + pi, j * (n + 1) + i, was, low); }
    }
  if (coral){
    const m = side / FL_HEAD, X = vi * side, Z = vj * side;
    for (let cj = 0; cj < m; cj++) for (let ci = 0; ci < m; ci++){
      const c = flHead(vi * m + ci, vj * m + cj);
      if (!c) continue;
      const top = put(c.x - X, flHeads(c.x, c.z), c.z - Z), rings = [...lod.rings, 1];
      let was = 0;
      rings.forEach((q, k) => {
        const first = v.length / 3;
        for (let s = 0; s < lod.sides; s++){
          const a = 2 * Math.PI * s / lod.sides, x = c.x + q * c.R * Math.cos(a), z = c.z + q * c.R * Math.sin(a);
          put(x - X, flHeads(x, z) - (q === 1 ? 0.1 : 0), z - Z);   /* the rim goes a little into the sand */
        }
        for (let s = 0; s < lod.sides; s++){
          const t = (s + 1) % lod.sides;
          if (k === 0) tri.push(top, first + s, first + t);
          else quad(was + s, was + t, first + s, first + t);
        }
        was = first;
      });
    }
  }
  const line = [];   /* an inner edge belongs to two triangles: taken once */
  const seen = new Set();
  for (let t = 0; t < tri.length; t += 3) for (let e = 0; e < 3; e++){
    const a = Math.min(tri[t + e], tri[t + (e + 1) % 3]), b = Math.max(tri[t + e], tri[t + (e + 1) % 3]), key = a * 65536 + b;
    if (!seen.has(key)){ seen.add(key); line.push(a, b); }
  }
  return gpuMesh(new Float32Array(v), 3, new Uint32Array(tri), new Uint32Array(line));
}
/* The set of pieces for a floor by its look: kit[variant][level], kit.far — the coarsest level of a whole period in one piece, for what is farther than FL_WHOLE. Built once, when such a floor is first switched on */
const flKits = {};
function floorKit({ heads: coral }){
  if (!flKits[coral]){
    const kit = [], m = coral ? FL_VAR : 1;
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) kit.push(FL_LODS.map(l => flPiece(l, i, j, coral)));
    kit.far = flPiece(FL_LODS[FL_LODS.length - 1], 0, 0, coral, FT_T);
    flKits[coral] = kit;
  }
  return flKits[coral];
}

/* Where the point v from the eye, in the water, is seen by an eye h metres over it: a copy of oceanBend (common/bend.glsl) */
function bentPoint(v, h){
  const L = Math.max(Math.hypot(v[0], v[2]), 1e-4), D = -(v[1] + h), a = bendAirJS(L, h, D), k = 1 + Math.hypot(L - a, D) / Math.hypot(a, h);
  return [v[0] * a / L * k, -h * k, v[2] * a / L * k];
}
/* The pieces to draw, near ones first: those within range m of the camera and inside the frame. v — view (sceneView), look — of the floor, [low, high] — between which heights it lies
   (floorSpan, common/scene/floor.js), bend — height of the eye over the water, for the picture that shows the floor through it (webgl/scene/ground.js), 0 — it is seen straight: how high the ground of a piece stands is known only to the shader, so a sphere holds all of the piece that may be there */
function floorPieces(v, look, [low, high], range, bend = 0){
  const kit = floorKit(look), { eye, Fw, Rt, Ut, th, asp } = v, out = [];
  const midY = 0.5 * (low + high), tx = th * asp, up = Math.max(eye[1] - high, 0);
  /* Distance to a piece with the corner x, z, m; −1 — it is beyond the range or out of the frame */
  const seen = (x, z, side) => {
    const d = Math.hypot(Math.max(x - eye[0], eye[0] - x - side, 0), up, Math.max(z - eye[2], eye[2] - z - side, 0)), rad = Math.hypot(side / 2, side / 2, 4 + 0.5 * (high - low)) * (bend > 0 ? 1.4 : 1);
    if (d > range) return -1;
    let c = [x + side / 2 - eye[0], midY - eye[1], z + side / 2 - eye[2]];
    if (bend > 0 && c[1] + bend < 0) c = bentPoint(c, bend);
    const far = dot(c, Fw);
    return far < -rad || Math.abs(dot(c, Rt)) > far * tx + rad * Math.hypot(1, tx) || Math.abs(dot(c, Ut)) > far * th + rad * Math.hypot(1, th) ? -1 : d;
  };
  const [I0, I1, J0, J1] = [[world.ox + eye[0], -1], [world.ox + eye[0], 1], [world.oz + eye[2], -1], [world.oz + eye[2], 1]].map(([a, k]) => Math.floor((a + k * range) / FT_T));
  for (let J = J0; J <= J1; J++) for (let I = I0; I <= I1; I++){
    const X = I * FT_T - world.ox, Z = J * FT_T - world.oz, D = seen(X, Z, FT_T);
    if (D < 0) continue;
    if (D >= FL_WHOLE){ out.push({ d: D, mesh: kit.far, uni: { uPiece: [X, Z] } }); continue; }
    for (let b = 0; b < FL_VAR; b++) for (let a = 0; a < FL_VAR; a++){
      const x = X + a * FL_SIDE, z = Z + b * FL_SIDE, d = seen(x, z, FL_SIDE);
      if (d >= 0) out.push({ d, mesh: kit[kit.length > 1 ? b * FL_VAR + a : 0][FL_LODS.findIndex(l => d < l.far)], uni: { uPiece: [x, z] } });
    }
  }
  return out.sort((a, b) => a.d - b.d);
}
