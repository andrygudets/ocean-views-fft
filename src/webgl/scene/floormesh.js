/* The mesh of the floor: right triangles halved by the middle of the longest side where the ground bends, dense on slopes, edges and ridges, sparse on even sand. Their corners stand on a lattice of the world, 1/32 m, the first ones 128 m apart, at the corners of
   the floor tile. The same triangles as on WebGPU (webgpu/shaders/scene/floorsplit.wgsl, common/halving.wgsl: change them together), found here by the processor.
   The worth of a middle is the most that is found in a disc around it; the disc of a middle holds those of all the middles that hang on it, so the worth falls with every halving and no triangle divides beside one that has stopped a step before: no holes. A new corner
   stands in the middle of its side and goes to its own place while its worth grows from 1 to 1 + SPLIT_OUT: no jumps.
   The ground does not move. So the triangles are kept as a tree, each with what it needs of the ground, and a frame only walks over it: which of them there are, by the view alone */
const SPLIT_DISC = 2.4143, SPLIT_OUT = 0.6, SPLIT_LEAST = 8, SAND_NEAR = 15, BIT_UNIT = 1 / 32, BIT_LEAST = 16, TILE_UNITS = FT_T / BIT_UNIT;
const FL_RANGE = 400;          /* how far the floor is drawn for a camera in the air, m */
const FL_MISS = [10, 6];       /* how many pixels of the view the mesh may miss the ground by, from above: of the floor itself, of the picture for the water, whose pixels are larger */
const FL_MOST = 30000;         /* triangles of a view at most */
const TREE_MOST = 1 << 18;     /* the tree is grown anew when it has so many */
/* A triangle of the tree: the ground at the middle of its longest side, before its limit under the waves; how strongly the sand and the map bend about it, 1/m; the highest places of the tile and of the map about it, m; the first of its two halves, 0 — not made yet */
const floorTree = { n: 1, y: new Float32Array(1024), sand: new Float32Array(1024), map: new Float32Array(1024), top: new Float32Array(1024), high: new Float32Array(1024), next: new Int32Array(1024), known: new Uint8Array(1024), roots: new Map() };
function floorTreeDrop(){ const t = floorTree; t.n = 1; t.next.fill(0); t.known.fill(0); t.roots.clear(); }
/* Two new triangles; returns the first */
function treeTwo(){
  const t = floorTree;
  if (t.n + 2 > t.y.length) for (const k of ['y', 'sand', 'map', 'top', 'high', 'next', 'known']){ const more = new t[k].constructor(2 * t[k].length); more.set(t[k]); t[k] = more; }
  t.n += 2;
  return t.n - 2;
}
/* What the triangle i needs of the ground: x, z — the middle of its longest side in the world, m, h — half of that side */
function treeKnow(i, x, z, h){
  const t = floorTree, { layers, form } = ground, R = SPLIT_DISC * h, c = 256 / FT_T, r = R * c;
  t.known[i] = 1; t.y[i] = groundAt(x, z);
  mostBend = 0; mostTop = -1e9;
  mostAt(layers[0], false, x * c, z * c, r + 0.5, r + 0.5);
  const one = mostBend, high = mostTop;
  mostBend = 0; mostTop = -1e9;
  mostAt(layers[0], false, far8X(x, z) * 256, far8Z(x, z) * 256, r / 8 + 0.5, r / 8 + 0.5);
  t.sand[i] = one + FT_BIG / 64 * mostBend; t.top[i] = high + FT_BIG * (mostTop - FT_MEAN) + 1.5;
  mostBend = 0; mostTop = form.mapH[3] ? -1e9 : 0;
  if (form.mapH[3]) for (let k = 0; k < form.at.length; k++){
    const u = (x - form.at[k][0]) * form.map[2], v = (z - form.at[k][1]) * form.map[3], a = R * form.map[2], b = R * form.map[3];
    if (k === 0 || (Math.abs(u) < a + 0.5 && Math.abs(v) < b + 0.5)) mostAt(layers[1 + k], true, (u + 0.5) * 256, (v + 0.5) * 256, a * 256 + 0.5, b * 256 + 0.5);
  }
  t.map[i] = mostBend; t.high[i] = mostTop;
}

/* The two views: 0 — the floor itself, 1 — the picture that the water looks into. Each has a mesh of its own: x, y, z, local, m, and the height under which nothing of the triangle is noticed through the water (deep of floorFind) */
const floorViews = [0, 1].map(() => gpuStream(4, FL_MOST));
let floorOne = null;   /* one triangle, to build the pipelines in the first frame */
const floorWarm = () => floorOne || (floorOne = gpuMesh(new Float32Array(12), 4, new Uint32Array([0, 1, 2]), new Uint32Array([0, 1, 1, 2, 2, 0])));

/* The view that is walked over now, numbers of floorFind */
const look = { bend: 0, ex: 0, ey: 0, ez: 0, ox: 0, oz: 0, F: null, R: null, U: null, tx: 0, ty: 0, kx: 1, ky: 1, range: 0, pix: 0, miss: 0, sand: 1, bowl: 0, bowlH: 0, level: 0, limit: 0, deep: null, left: 0, out: null, n: 0 };
/* May a ball around x, y, z, from the eye, be in the view: 0 — no, 1 — in part, 2 — all of it is */
function ballIn(x, y, z, r){
  const { bend, F, R, U } = look;
  if (bend > 0){
    r *= 1.4;
    if (y + bend < 0){   /* where it is seen through flat water: oceanBend (common/bend.glsl) */
      const L = Math.max(Math.sqrt(x * x + z * z), 1e-4), D = -(y + bend), a = bendAirJS(L, bend, D), k = 1 + Math.sqrt(((L - a) * (L - a) + D * D) / (a * a + bend * bend));
      x *= a / L * k; z *= a / L * k; y = -bend * k;
    }
  }
  const f = x * F[0] + y * F[1] + z * F[2], a = (Math.abs(x * R[0] + y * R[1] + z * R[2]) - f * look.tx) / look.kx, b = (Math.abs(x * U[0] + y * U[1] + z * U[2]) - f * look.ty) / look.ky;
  return f < -r || a > r || b > r ? 0 : f > r && a < -r && b < -r ? 2 : 1;
}
/* The triangle i: its corner across from the longest side, x, z, and the way from it to the middle of that side, dx, dz, on the lattice; the heights of the two ends of that side and of the corner, local, m; all_ — it is known to be in the view whole */
function floorWalk(i, x, z, dx, dz, ya, yb, yc, all_){
  const t = floorTree, mx = x + dx, mz = z + dz, dd = dx * dx + dz * dz, h = Math.sqrt(dd) * BIT_UNIT, wx = mx * BIT_UNIT, wz = mz * BIT_UNIT;
  if (!t.known[i]) treeKnow(i, wx, wz, h);
  /* its worth */
  const px = wx - look.ex, pz = wz - look.ez, d = Math.sqrt(px * px + pz * pz), R = SPLIT_DISC * h, near = Math.max(d - R, 0), near2 = near * near;
  const up = Math.max(look.ey - (t.top[i] + Math.min(t.high[i], look.limit) - look.level), 0.3), r = Math.sqrt(near2 + up * up), long = 2 * h / r;
  const bend = t.map[i] + t.sand[i] * look.sand / (1 + near2 / (SAND_NEAR * SAND_NEAR)) + look.bowl / (look.bowlH + near2);   /* the waves of the sand, 6 and 14 m long, are laid out only near by: farther off they are seen by their light alone */
  const v = Math.max(Math.min(0.5 * h * h * bend * Math.min(Math.max((d + R) / r, 0.35), 1) / (r * look.pix * look.miss), long / (look.pix * SPLIT_LEAST)), long / 2);
  if (v <= 1 || dd <= BIT_LEAST || look.left <= 0){
    const a = look.out, w = look.deep ? look.deep(Math.max(d - h, 0)) : -1e4, lx = wx - look.ox, lz = wz - look.oz, ex = -dz * BIT_UNIT, ez = dx * BIT_UNIT;
    let o = look.n; look.n += 12;
    a[o++] = lx + ex; a[o++] = ya; a[o++] = lz + ez; a[o++] = w;
    a[o++] = lx - ex; a[o++] = yb; a[o++] = lz - ez; a[o++] = w;
    a[o++] = x * BIT_UNIT - look.ox; a[o++] = yc; a[o++] = z * BIT_UNIT - look.oz; a[o] = w;
    return;
  }
  const mid = 0.5 * (ya + yb), y = mid + (groundBent(t.y[i]) - look.level - mid) * Math.min((v - 1) / SPLIT_OUT, 1);
  let k = t.next[i];
  if (!k) k = treeTwo(), t.next[i] = k;
  look.left--;
  const ax = (-dz - dx) / 2, az = (dx - dz) / 2, bx = (dz - dx) / 2, bz = (-dx - dz) / 2;
  const a = all_ ? 2 : halfSeen(mx + ax, mz + az, h, yc, ya, y), b = all_ ? 2 : halfSeen(mx + bx, mz + bz, h, yb, yc, y);
  if (a) floorWalk(k, mx, mz, ax, az, yc, ya, y, a === 2);
  if (b) floorWalk(k + 1, mx, mz, bx, bz, yb, yc, y, b === 2);
}
/* A half of a triangle whose longest side was 2h, by the middle of its own one: a ball that holds it with the ground that may stand out of it. As ballIn */
function halfSeen(mx, mz, h, ya, yb, yc){
  const x = mx * BIT_UNIT - look.ex, z = mz * BIT_UNIT - look.ez, y = 0.5 * (ya + yb) - look.ey, r = 1.4142 * h + Math.max(Math.abs(yc - y - look.ey), 0.5 * Math.abs(ya - yb));
  return x * x + y * y + z * z > (look.range + 1.5 * r) * (look.range + 1.5 * r) ? 0 : ballIn(x, y, z, r);
}
/* The triangles of the view k into its mesh. v — view (sceneView), with the tangents of its half angles th and asp; range — how far, m; pix — angle of its pixel; bend — height of the eye over the water, for the picture that shows the floor through it (webgl/scene/ground.js), 0 — it is seen straight; deep(flat) — the height
   under which nothing is noticed so far aside, none — everything is counted in full. Returns the mesh, null — there is nothing in the view */
function floorFind(k, env, v, { range, pix, bend = 0, deep = null, wide = null }){
  const mesh = floorViews[k], { eye, Fw, Rt, Ut } = v, { ox, oz } = world, tx = wide ? wide[0] : v.th * v.asp, ty = wide ? wide[1] : v.th, level = env.floorDepth + env.floorDrop, t = floorTree;
  ground.form = floorForm(env.floor);
  if (t.n > TREE_MOST) floorTreeDrop();
  const [low, high, top, map] = [ground.form.mapH[0], ground.form.mapH[0] + ground.form.mapH[1], ground.form.mapH[2], ground.form.mapH[3]], D = level - Math.min(low, top), H = Math.abs(eye[1]) + 0.75 * D;
  Object.assign(look, { bend, ex: eye[0] + ox, ey: eye[1], ez: eye[2] + oz, ox, oz, F: Fw, R: Rt, U: Ut, tx, ty, kx: Math.hypot(1, tx), ky: Math.hypot(1, ty), range, pix, miss: FL_MISS[k], sand: k ? 0.3 : 1, bowl: k ? 0.4 * D : 0, bowlH: H * H, level, limit: map ? top : 0, deep, out: mesh.data, n: 0 });   /* bowl — seen through the water an even floor is a bowl */
  const from = -D, to = Math.max(from, 3 - level + (map ? Math.min(high, top) : 0)), S = TILE_UNITS, half = S / 2, list = [], y = (i, j) => groundBent(groundAt(i * FT_T, j * FT_T)) - level;
  const ball = Math.hypot(0.7072 * FT_T, 0.5 * (to - from) + 4), [I0, I1, J0, J1] = [[look.ex, -1], [look.ex, 1], [look.ez, -1], [look.ez, 1]].map(([a, s]) => Math.floor((a + s * range) / FT_T));
  for (let j = J0; j <= J1; j++) for (let i = I0; i <= I1; i++){
    const seen = ballIn((i + 0.5) * FT_T - look.ex, 0.5 * (from + to) - look.ey, (j + 0.5) * FT_T - look.ez, ball);
    if (seen) list.push([i, j, seen === 2]);
  }
  look.left = FL_MOST - 2 * list.length;
  /* the nearest ones first: they hide the others, and they are divided should there be too many */
  list.sort((a, b) => Math.hypot((a[0] + 0.5) * FT_T - look.ex, (a[1] + 0.5) * FT_T - look.ez) - Math.hypot((b[0] + 0.5) * FT_T - look.ex, (b[1] + 0.5) * FT_T - look.ez));
  for (const [i, j, all_] of list){
    const key = i + ',' + j, X = i * S, Z = j * S, a = y(i, j), b = y(i + 1, j), c = y(i + 1, j + 1), d = y(i, j + 1);
    let k = t.roots.get(key);
    if (!k) t.roots.set(key, k = treeTwo());
    if ((i + j & 1) === 0){ floorWalk(k, X + S, Z, -half, half, a, c, b, all_); floorWalk(k + 1, X, Z + S, half, -half, c, a, d, all_); }
    else { floorWalk(k, X, Z, half, half, d, b, a, all_); floorWalk(k + 1, X + S, Z + S, -half, -half, b, d, c, all_); }
  }
  mesh.set(look.n / 12);
  return look.n ? mesh : null;
}
