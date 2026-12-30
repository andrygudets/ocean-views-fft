/* The mesh of the floor: ready pieces of FL_SIDE x FL_SIDE m that stand still in the world and repeat. A mesh that slid with the camera met the top of a ridge now with a vertex, now between two, and far ridges jumped up and down.
   A vertex is (x, y, z), x and z inside the piece, y — height above the floor, which the shader adds from the floor tile (scene/floor.vert): 0, or below it at the edges.
   Seen from above, the floor is drawn by the water shader from the picture of it (webgl/scene/ground.js) */
const FL_SIDE = 32;
/* Levels of detail: step of the sheet, m; the level serves pieces nearer than far, m */
const FL_LODS = [{ step: 1, far: 20 }, { step: 2, far: 55 }, { step: 4, far: Infinity }];
const FL_WHOLE = 100;      /* from this distance on, m, one piece holds a whole period, FT_T × FT_T, with the same vertices as the pieces it stands for: far away hundreds of them were one thin strip on the screen, and each cost the processor as much as a near one */
const FL_SKIRT = 0.6;      /* the edge of a sheet hangs down by this, m: it closes the slits between levels of detail */
const FL_RANGE_DRY = 400;  /* how far the floor is drawn for a camera in the air (wire mode), m */

/* One piece at one level, side — m */
function flPiece(lod, side = FL_SIDE){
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
  const line = [];   /* an inner edge belongs to two triangles: taken once */
  const seen = new Set();
  for (let t = 0; t < tri.length; t += 3) for (let e = 0; e < 3; e++){
    const a = Math.min(tri[t + e], tri[t + (e + 1) % 3]), b = Math.max(tri[t + e], tri[t + (e + 1) % 3]), key = a * 65536 + b;
    if (!seen.has(key)){ seen.add(key); line.push(a, b); }
  }
  return gpuMesh(new Float32Array(v), 3, new Uint32Array(tri), new Uint32Array(line));
}
/* The pieces by their level; far — the coarsest level of a whole period in one piece, for what is farther than FL_WHOLE. Built once, when a floor is first switched on */
let flKit = null;
function floorKit(){
  if (!flKit){ flKit = FL_LODS.map(l => flPiece(l)); flKit.far = flPiece(FL_LODS[FL_LODS.length - 1], FT_T); }
  return flKit;
}

/* Where the point v from the eye, in the water, is seen by an eye h metres over it: a copy of oceanBend (common/bend.glsl) */
function bentPoint(v, h){
  const L = Math.max(Math.hypot(v[0], v[2]), 1e-4), D = -(v[1] + h), a = bendAirJS(L, h, D), k = 1 + Math.hypot(L - a, D) / Math.hypot(a, h);
  return [v[0] * a / L * k, -h * k, v[2] * a / L * k];
}
/* The pieces to draw, near ones first: those within range m of the camera and inside the frame. v — view (sceneView), [low, high] — between which heights it lies
   (floorSpan, common/scene/floor.js), bend — height of the eye over the water, for the picture that shows the floor through it (webgl/scene/ground.js), 0 — it is seen straight: how high the ground of a piece stands is known only to the shader, so a sphere holds all of the piece that may be there */
function floorPieces(v, [low, high], range, bend = 0){
  const kit = floorKit(), { eye, Fw, Rt, Ut, th, asp } = v, out = [];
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
    for (let b = 0; b < FT_T / FL_SIDE; b++) for (let a = 0; a < FT_T / FL_SIDE; a++){
      const x = X + a * FL_SIDE, z = Z + b * FL_SIDE, d = seen(x, z, FL_SIDE);
      if (d >= 0) out.push({ d, mesh: kit[FL_LODS.findIndex(l => d < l.far)], uni: { uPiece: [x, z] } });
    }
  }
  return out.sort((a, b) => a.d - b.d);
}
