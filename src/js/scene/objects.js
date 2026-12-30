/* Solid objects of a host in the water. The host draws them (js/three/adapter.js), the shaders lay them into the frame. An object may be seen in three ways, each with a picture of its own:
     direct    — by the camera itself: scene/objects.frag, full size of the frame;
     refracted — through the surface: from the air — under the water, from the water — above it;
     reflected — in the surface: from the air — above the water, from the water — under it. The last two are found by the water shader (scene/watersurface.glsl, objMeet).
   What the frame cannot show, what is smaller than a pixel and what nobody could notice under water is dropped on the processor, by boxes: whole groups first (objectNear). Whether any other object is noticed at all decides one pass on the graphics card, a pixel per object (scene/objsee.frag): the colours of the sides that the eye sees, in the light they are drawn in, its size, the real water along the ray,
   the reflection, the chaos of the rays in the waves; by the same rule as for the floor (common/noticed.glsl). The seen ones are drawn into two pictures, each as the water shows it, and marks at the nodes of the water tell where to look for them at all (scene/objpack.frag, mirror.frag). What to draw is known here 1–3 frames later, so a new object
   is drawn at once and dropped only after several answers without it: nothing flickers. */
const SEE_MISS = 4, OBJ_MAX = 0xFFFF, OBJ_ROW = 128;   /* OBJ_MAX — the number of an object takes 16 bits; OBJ_ROW — objects in a row of the textures below, the same in objsee.frag and mirror.frag */
/* Three textures by the number of an object, OBJ_ROW of them side by side; they grow with the number of objects:
   boxTex, BOX_W texels an object: 0 — lo, glow; 1 — hi, thin; 2 — form: axis, half sizes, 0 — not known; 3 — the last two answers, the height of the water at it; 4…9 — its sides, outward along +x, −x, +y, −y, +z, −z:
   their brightness in the air, colour × sideLight, and w — the share of its box that it fills, seen from there;
   seeFB — the answers of objsee.frag, two texels: the first ones of a row, then the second ones;
   treeTex — the tree of the objects (objectsTree), TREE_W texels an entry */
const BOX_W = 10, TREE_W = 2;
let boxData = null, treeData = null, seeOut = null, boxTex = null, treeTex = null, seeFB = null, seeRead = null, mirrorFB = null, objRows = 0;
function objectsRoom(n){
  const need = Math.ceil(Math.max(n, 1) / OBJ_ROW);
  if (need <= objRows) return;
  if (boxTex){ gpuDrop('Texture', boxTex); gpuDrop('Texture', treeTex); gpuFree(seeFB); seeRead.free(); seeAsked = null; }   /* an answer on its way is dropped: the next question is of this frame */
  objRows = Math.max(need, 2 * objRows);
  boxData = new Float32Array(4 * BOX_W * OBJ_ROW * objRows); treeData = new Float32Array(4 * TREE_W * OBJ_ROW * 2 * objRows); seeOut = new Float32Array(8 * OBJ_ROW * objRows);
  boxTex = gpuData(BOX_W * OBJ_ROW, objRows); treeTex = gpuData(TREE_W * OBJ_ROW, 2 * objRows);
  seeFB = gpuTarget([gpuTex('rgba32f', { filter: 'nearest', size: [2 * OBJ_ROW, objRows], clamp: true })], 2 * OBJ_ROW, objRows); seeRead = gpuReadback(seeFB, 2 * OBJ_ROW, objRows);
}
/* A tree of the objects by their places, so that a node of the water asks only about those near its rays (scene/mirror.frag); only of those that are drawn into the picture for the refracted or for the reflected rays (looks). The
   objects are put in the order of a curve that keeps neighbours together (Morton), TREE_OF of them make a group, TREE_OF groups a larger one, and so on. In treeData the entries stand as the tree is walked, a group before what is
   in it: 0 — lo of its box, the entry that follows all of the group; 1 — hi, the number of the object, for a group −1, −2 or −3: its objects are seen through the surface, in it, both. Returns the number of entries, below twice that
   of the objects. Nothing is allocated but the room for the order, when it grows */
const TREE_OF = 6;
let treeOrder = new Float64Array(0), treeSize = 0;
const spread2 = v => { v = (v | v << 8) & 0x00FF00FF; v = (v | v << 4) & 0x0F0F0F0F; v = (v | v << 2) & 0x33333333; return (v | v << 1) & 0x55555555; };   /* a zero before every bit */
/* An entry for the objects from … to of the order, part — how many of them a part of the group has at most, 0 — the one object from; returns the ways it is seen: 1 — through the surface, 2 — in it */
function treeEntry(items, looks, from, to, part){
  const d = treeData, o = 4 * TREE_W * treeSize++;
  let ways = 0;
  if (!part){
    const i = treeOrder[from] % 65536, { lo, hi } = items[i];
    for (let c = 0; c < 3; c++){ d[o + c] = lo[c]; d[o + 4 + c] = hi[c]; }
    d[o + 7] = i;
    ways = (looks[i].refracted > 0 ? 1 : 0) + (looks[i].reflected > 0 ? 2 : 0);
  } else {
    d[o] = d[o + 1] = d[o + 2] = Infinity; d[o + 4] = d[o + 5] = d[o + 6] = -Infinity;
    for (let k = from; k < to; k += part){
      const q = 4 * TREE_W * treeSize;
      ways |= treeEntry(items, looks, k, Math.min(k + part, to), part === 1 ? 0 : part / TREE_OF);
      for (let c = 0; c < 3; c++){ if (d[q + c] < d[o + c]) d[o + c] = d[q + c]; if (d[q + 4 + c] > d[o + 4 + c]) d[o + 4 + c] = d[q + 4 + c]; }
    }
    d[o + 7] = -ways;
  }
  d[o + 3] = treeSize;
  return ways;
}
function objectsTree(items, looks){
  let n = 0, x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const drawn = i => looks[i].refracted > 0 || looks[i].reflected > 0;
  treeSize = 0;
  if (treeOrder.length < items.length) treeOrder = new Float64Array(2 * items.length);
  for (let i = 0; i < items.length; i++) if (drawn(i)){ const { lo, hi } = items[i], x = lo[0] + hi[0], z = lo[2] + hi[2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const k = 16383 / Math.max(x1 - x0, z1 - z0, 1e-3);   /* 14 bits a side, below them the number of the object */
  for (let i = 0; i < items.length; i++) if (drawn(i)){ const { lo, hi } = items[i]; treeOrder[n++] = (spread2((lo[0] + hi[0] - x0) * k) + 2 * spread2((lo[2] + hi[2] - z0) * k)) * 65536 + i; }
  treeOrder.subarray(0, n).sort();
  let part = 1;
  while (part * TREE_OF < n) part *= TREE_OF;
  for (let i = 0; i < n; i += part) treeEntry(items, looks, i, Math.min(i + part, n), part === 1 ? 0 : part / TREE_OF);   /* up to TREE_OF objects are asked about one by one */
  return treeSize;
}
let plannedAt = -2;   /* number of the last frame with objects that passed the coarse test */
const objectsLately = () => plannedAt >= sceneFrameNo - 1;   /* in this frame or in the one before */
const known = new Map();   /* by the id of an object: { n — answers, used — frame it was last asked for, down, up, direct: { score — times above the threshold, share — contrast, dist, miss }, rest — the frame until which it is not asked for again, back — it has been left out: its
   next answer is taken as it is, not led there from the one before } */
let seeAsked = null, seeWater = true;   /* seeWater — there was water in the frame of the question (F.sees, js/scene/render.js) */
/* The smallest details of the objects, by which their levels are chosen, change slowly: they are asked for once in FINE_EACH frames. At once — when an object is new or has just come into sight, when the light, the water, the waves or the height of the eye have
   changed by SIEVE_MOVED (fineBy — sieve.by of the last time), while the time stands and when the eye jumps */
const FINE_EACH = 6;
let fineAt = -FINE_EACH, fineBy = null;
/* An object that the card has found far from noticeable, below REST_BELOW of the threshold in every way, is left out for REST frames and a few more, so that they do not all come back at once: nearly all the objects of a deep place
   are such. Not while the time stands or the eye jumps: then every object is asked for in every frame (F.sieve.calm) */
const REST = 10, REST_BELOW = 0.5, restWas = { time: -1, under: false, sees: true, x: 0, y: 0, z: 0 };
/* How many times coarser than by the pixels of their picture the textures of what lies in the water may be read for an eye in the air: the waves and the water blur more than that picture. By the finest detail that is noticed on any thing seen there now
   (fine, scene/objsee.frag), two texels to it; no more than SOFT_COARSE. It goes over in some frames; 1 — nothing is known yet, or the eye is at the water */
let throughCoarse = 1;
function objectRests(F, id){ const q = F.sieve.calm ? known.get(id) : null; return !!q && q.rest > sceneFrameNo; }

/* How many times wider the cameras of the pictures of the objects see than the frame: a ray bent at its edge meets objects outside it (numpy: 1.1 times at 60 m above the water, 2.1 times at 0.7 m) */
const wideK = eye => 1 + 1.3 / (1 + 0.25 * Math.abs(eye[1]));
/* Tangents of half the angles of the wider view, across and up; is the sphere of the radius R, m, around the point at, local, in it at least in part */
const wideView = ({ eye, th, asp }) => [wideK(eye) * th * asp, wideK(eye) * th];
function sphereInFrame(at, R, { eye, Fw, Rt, Ut }, [tx, ty]){
  const a = sub(at, eye), f = dot(a, Fw), d = Math.max(f, 0);
  return f > -R && Math.abs(dot(a, Rt)) < d * tx + R * Math.hypot(1, tx) && Math.abs(dot(a, Ut)) < d * ty + R * Math.hypot(1, ty);
}
/* The same for the wider view of the frame, s — F.sieve, x, y, z — from the eye: asked for every object, so without a single array */
function ballInFrame({ Fw, Rt, Ut }, s, x, y, z, R){
  const f = x * Fw[0] + y * Fw[1] + z * Fw[2], d = Math.max(f, 0);
  return f > -R && Math.abs(x * Rt[0] + y * Rt[1] + z * Rt[2]) < d * s.tx + R * s.kx && Math.abs(x * Ut[0] + y * Ut[1] + z * Ut[2]) < d * s.ty + R * s.ky;
}
/* The cameras of the two pictures, matrices column-major: the eye with a wider view (wideK); and the same mirrored in the plane y = 0. bend — height of the eye above the plane at which the rays to the first picture are broken (common/bend.glsl), below 0 —
   the eye is in the water: the mean level, and near the surface a little beyond the eye, or it would be on the wrong side */
function objectViews(F){
  const { eye, Fw, Rt, Ut, projection } = F.v, k = wideK(eye), p = [...projection];
  p[0] /= k; p[5] /= k;
  const look = (e, r, u, f) => [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, e), -dot(u, e), dot(f, e), 1];
  const m = a => [a[0], -a[1], a[2]], a = look(eye, Rt, Ut, Fw), b = look(m(eye), m(Rt).map(q => -q), m(Ut), m(Fw));
  const y = eye[1], level = F.under ? Math.max(0, y + 0.5) : Math.min(0, y - 0.5);
  return { wide: wideView(F.v), projection: p, refracted: { view: a, VP: mul(p, a), eye, bend: y - level }, reflected: { view: b, VP: mul(p, b), eye: m(eye) } };
}

/* The water nowhere goes lower than so many metres under the mean level */
const troughs = () => 0.75 * ocean.hs + 0.3;
/* The sieve: how deep under the troughs anything at all may be noticed from the air, m, by its distance aside from the eye. SIEVE_N steps, each SIEVE_K times farther than the one before, from SIEVE_NEAR m to the edge of the mesh, the
   first from 0; far — the squares of their far ends, m², the last has none; a step has the depth of its near end, for with the distance it only falls */
const SIEVE_N = 14, SIEVE_NEAR = 4, SIEVE_K = Math.pow(RAD_RMAX / SIEVE_NEAR, 1 / (SIEVE_N - 1));
const sieve = { far: Float64Array.from({ length: SIEVE_N - 1 }, (_, k) => Math.pow(SIEVE_NEAR * Math.pow(SIEVE_K, k), 2)), deep: new Float64Array(SIEVE_N), by: null };
/* For the limits tone and tint (sightThings, js/scene/sight.js), an eye h metres over the lowest troughs, wave — troughs(), sig — spread of all the slopes on an axis, as all in scene/objsee.frag, haze — of the clear air, 1/m. For the
   distance D the depth d goes down from an estimate from above and stays one: ci — the largest cosine at which the ray to it may meet the water, y — the vertical part of the ray in it, q — logarithm of what the reflection and the haze leave.
   The reflection is the lesser of that of flat and of rough water: at a low angle flat water mirrors far more than waves do. The spray, the foam, the path of the light and how many pixels the thing takes are left to the card. What is
   dropped so has at most 0.7 of the threshold (numpy: the waters of four seas, five hours, winds of 3–30 m/s, «Light in water» 0–4) */
function sieveDepths({ tone, tint }, h, wave, sig, haze){
  const to = (l, y, q) => y * (l.B + q) / (l.c + l.K * y);
  let d = Math.max(tone.z, tint.z);
  for (let k = 0; k < SIEVE_N; k++){
    const D = k ? Math.sqrt(sieve.far[k - 1]) : 0;
    for (let i = 0; i < 3; i++){
      const t = Math.max(D / (h + 0.75 * d), (D - 1.134 * (d + 2 * wave)) / h, 0), ci = 1 / Math.sqrt(1 + t * t), y = Math.sqrt(1 - 0.5625 * (1 - ci * ci));   /* the ray goes aside in the water by 1.134 of the depth at most */
      const F = 0.02 + 0.98 * Math.min(Math.pow(1 - ci, 5), Math.pow(1 - ci, 5 * Math.exp(-2.69 * sig)) / (1 + 22.7 * sig * Math.sqrt(sig))), q = Math.log(1 - F) - haze * Math.max(h - 2 * wave, 0) / ci;
      d = Math.max(Math.min(d, Math.max(to(tone, y, q), to(tint, y, q))), 0);
    }
    sieve.deep[k] = d;
  }
}
/* What objectNear needs of the frame, F.sieve, made by its first question: low — height of the lowest troughs, m: what is higher may stick out; px — the square of the angle of a pixel; dry, wet — the eye sees the
   water from the air, from the water; side — the square of the distance at which anything may be noticed from the water, m²; end — that of the end of the picture: the edge of the sea, from the water
   the range of sight; calm — objects may rest (objectRests); tx, ty, kx, ky — of the wider view, for ballInFrame; dropped — how many boxes the sieve has dropped. The depths are counted anew only when something in them has changed by SIEVE_MOVED of itself */
const SIEVE_MOVED = 0.02;
function sieveOf(F){
  const { v, env, P } = F, wave = troughs(), px = 2 * v.th / v.H;
  const s = sightThings(env, P, F.time), dry = !F.under || F.nearSurf;
  if (dry){
    const h = Math.max(v.eye[1] + wave, 0.2), sig = Math.sqrt(0.5 * (rippleRest(P) + sightLost(1e4))), by = [h, wave, sig, env.haze, s.tone.B, s.tone.c, s.tone.K, s.tint.B, s.tint.c, s.tint.K];
    if (!sieve.by || sightMoved(by, sieve.by, SIEVE_MOVED)){ sieveDepths(s, h, wave, sig, env.haze); sieve.by = by; }
  }
  const w = restWas, [x, y, z] = v.eye, calm = F.time !== w.time && F.under === w.under && Math.abs(x - w.x) + Math.abs(y - w.y) + Math.abs(z - w.z) < 1;
  if (F.sees && !w.sees) for (const q of known.values()) q.rest = 0;   /* the water comes into the frame: what rested was not asked about it */
  Object.assign(w, { time: F.time, under: F.under, sees: F.sees, x, y, z });
  const [tx, ty] = F.views.wide, end = dry ? RAD_RMAX : F.range;
  return { low: -wave, px: px * px, dry, wet: F.under || F.nearSurf, side: s.side * s.side, end: end * end, calm, dropped: 0, tx, ty, kx: Math.hypot(1, tx), ky: Math.hypot(1, ty) };
}
/* A coarse test before anything else, for objects and for whole groups of them: may the box { lo, hi }, local coordinates, be seen by the wider camera, straight or mirrored? Then the sieve: is it a pixel large at least, and, if it lies
   wholly under the water, may it be noticed there at all? It never drops what the card would find noticeable (scene/objsee.frag), nor what the light of a lamp may reach. The wire mode has no exception: it shows what the usual picture uses.
   keep — not for the sieve: the box holds something that glows or the lens of a lamp; size — the square of the greatest extent of a thing, m²: of the largest one in a group of separate things, else that of the box, its diagonal;
   least — how many pixels it has to have */
function objectNear(F, { lo, hi }, keep = false, size = 0, least = 1){
  const s = F.sieve || (F.sieve = sieveOf(F)), v = F.v, eye = v.eye;
  let a = Math.max(lo[0] - eye[0], eye[0] - hi[0], 0), b = Math.max(lo[2] - eye[2], eye[2] - hi[2], 0), c = Math.max(lo[1] - eye[1], eye[1] - hi[1], 0), k = 0;
  const flat = a * a + b * b, way = flat + c * c;   /* squares of the distances aside and straight, m² */
  if (way > s.end && !keep) return false;           /* there is no picture so far away */
  const X = hi[0] - lo[0], Y = hi[1] - lo[1], Z = hi[2] - lo[2], R = 0.5 * Math.sqrt(X * X + Y * Y + Z * Z), x = 0.5 * (lo[0] + hi[0]) - eye[0], y = 0.5 * (lo[1] + hi[1]), z = 0.5 * (lo[2] + hi[2]) - eye[2];
  if (!ballInFrame(v, s, x, y - eye[1], z, R) && !ballInFrame(v, s, x, -y - eye[1], z, R)) return false;
  if (keep) return true;
  if ((size || 4 * R * R) < s.px * least * least * way){ s.dropped++; return false; }
  if (hi[1] > s.low || (s.wet && way <= s.side)) return true;
  if (s.dry){
    while (k < SIEVE_N - 1 && flat >= sieve.far[k]) k++;
    if (s.low - hi[1] <= sieve.deep[k]) return true;
  }
  for (const { at, range } of F.sources){
    a = Math.max(lo[0] - at[0], at[0] - hi[0], 0); b = Math.max(lo[1] - at[1], at[1] - hi[1], 0); c = Math.max(lo[2] - at[2], at[2] - hi[2], 0);
    if (a * a + b * b + c * c < range * range) return true;
  }
  s.dropped++;
  return false;
}

/* Brightness of a white matte side turned along each of the axes, in the order of boxTex: by the light that the host lights its objects with, light() of js/api.js, as a lamp with parallel rays and a dome do it. So the top is the
   lightest, the bottom the darkest. In the water an object is drawn with the same light, less what is lost on the way down (underLit, common/lighting.glsl) */
function sideLight({ dir, direct, sky, water }){
  return [0, 1, 2, 3, 4, 5].map(k => {
    const s = k & 1 ? -1 : 1, i = k >> 1, sun = Math.max(s * dir[i], 0), up = 0.5 + (i === 1 ? 0.5 * s : 0);
    return direct.map((v, c) => (v * sun + sky[c] * up + water[c] * (1 - up)) / Math.PI);
  });
}

/* The mean water of the frame for an eye in it, as common/underwater.glsl draws it: what a metre takes from the image, 1/m, and how many times brighter the water is along a horizontal ray than straight down, by colours */
function meanWater(env, P){
  const { a, bp, bbp, K, body, loss } = sightWater(env, P, false);
  return { uLoss: loss, uAhead: body.map((v, i) => sightRay(a[i], bp[i], bbp[i], WATER_BW[i], K[i]) * env.edUp[i] / Math.max(1.7689 * v, 1e-9)) };
}

/* So far from the eye, m, a thing of size m that lies in the water takes a pixel of the height of the frame, by the view of the last frame: farther the host need not make it */
let viewWas = null, thingsDeep = 0;
function objectsReach(size){ return viewWas ? Math.min(viewWas.under ? viewWas.range : Math.sqrt(size * Math.max(viewWas.y, 2) / viewWas.px), RAD_RMAX) : 0; }
/* How deep a thing on the floor is noticed from the air (sightStand, js/scene/sight.js), a tenth more, and by so much more as the eye is under the water: seenDeep of js/api.js. Without a count of the sight there is no floor, and nothing to make */
function objectsDeep(sight, depth){ thingsDeep = sight ? 1.1 * sight.stand + depth : 0; }
const OUTLINE_PART = 0.06;   /* a detail of this share of the size of an object is always kept while the object is twice above the threshold or more: coarser, its outline is that of a box; by eye */
const THROUGH_LEAST = 0.13;   /* finer than so much, m, nothing is drawn for the view through the surface and in it, however near it is: by eye */
/* May the box { lo, hi } be in the frame of the camera itself: is it not wholly beyond one of the planes of its pyramid, VP — its matrix */
function boxInFrame(VP, { lo, hi }){
  for (let k = 0; k < 5; k++){   /* left, right, below, above, behind */
    const r = k >> 1, s = k & 1 ? -1 : 1, p = c => k < 4 ? VP[4 * c + 3] + s * VP[4 * c + r] : VP[4 * c + 3], a = p(0), b = p(1), c = p(2);
    if (a * (a > 0 ? hi : lo)[0] + b * (b > 0 ? hi : lo)[1] + c * (c > 0 ? hi : lo)[2] + p(3) < 0) return false;
  }
  return true;
}
/* items — the objects that passed the coarse test: { id, lo, hi, glow — its own brightness, linear, if it glows; thin — its thickness, m, if it is a rope or a mast; sides — six times [r, g, b, fill], in the order of boxTex: the share of light
     that a side reflects, linear, and the share of its box that the object fills, seen from there; without them color, white if not given, is that of all the sides, and they are full; form — its measured
     shape, if known (js/three/solids.js): axis and half sizes along it and across, an oval seen from above; lamp — the lamp of the host whose lens it is:
     while it shines (F.lamps) the water itself mirrors it and lets it through (scene/watersurface.glsl, lampsOn), and the lens is only seen directly }. Asks for this frame, takes the newest answer and returns the plan:
     looks[i] — { direct, refracted, reflected }: 0 — not seen this way, else the size of the smallest detail worth drawing, m; fade — 0…1 for each way: its size to be drawn with;
     rect — the part of the screen seen directly, [x0, y0, x1, y1] from −1 to 1, or null; water — something is seen in or through the surface; reflected — the reflections are counted at all (REFLECTED);
     out[i] — the object may stick out of the water */
function objectsPlan(F, items){
  const { v, env, P } = F, { eye, VP, th, H } = v, wave = troughs(), wet = F.under || F.nearSurf, dry = !F.under || F.nearSurf;
  if (items.length > OBJ_MAX){
    const far = q => Math.hypot(0.5 * (q.lo[0] + q.hi[0]) - eye[0], 0.5 * (q.lo[1] + q.hi[1]) - eye[1], 0.5 * (q.lo[2] + q.hi[2]) - eye[2]);
    items.sort((a, b) => far(a) - far(b)); items.length = OBJ_MAX;   /* the nearest ones */
  }
  objectsRoom(items.length);
  viewWas = { px: 2 * th / H, y: eye[1] + wave, under: F.under, range: F.range };
  /* the newest answer */
  if (seeAsked && seeRead.poll(seeOut)){
    seeAsked.forEach((id, i) => {
      const q = known.get(id), a = 4 * (i % OBJ_ROW + 2 * OBJ_ROW * Math.floor(i / OBJ_ROW)), b = a + 4 * OBJ_ROW;
      if (!q) return;
      q.n++;
      for (const [w, score, dist, fine] of [[q.down, seeOut[a], seeOut[a + 1], seeOut[b + 1]], [q.up, seeOut[a + 2], seeOut[a + 3], seeOut[b + 2]], [q.direct, seeOut[b], 0, seeOut[b + 3]]]){
        /* no water was in the frame: nothing was asked about what is seen in it and through it; when it comes back all of that is drawn until the first answer */
        if (!seeWater && w !== q.direct){ w.miss = 0; w.score = Math.max(w.score, 1.5); if (w.fine >= 1e3) w.fine = -1; continue; }
        w.score = score;
        if (score < 1) w.fine = 1e3;   /* until it is dropped it is drawn as coarse as can be */
        else if (fine >= 0) w.fine = fine;
        else if (w.fine < 0 || w.fine >= 1e3) fineAt = -FINE_EACH;   /* it has come into sight, its detail is not known yet */
        if (score >= 1){ w.dist = dist; w.miss = 0; } else w.miss++;
      }
      q.back = (seeWater ? q.down.miss >= SEE_MISS && q.up.miss >= SEE_MISS && Math.max(q.down.score, q.up.score) < REST_BELOW : !F.sees) && q.direct.miss >= SEE_MISS && q.direct.score < REST_BELOW;
      q.rest = q.back ? sceneFrameNo + REST + i % 5 : 0;
    });
    seeAsked = null;
  }
  /* the question of this frame. objsee.frag reads the map of the water: scenePrepare (js/scene/render.js) counts it when there were objects in the last frame, for the first of them it is counted here */
  if (items.length){ plannedAt = sceneFrameNo; if (F.sees || F.under) F.waterMap.draw(); }
  const light = sideLight(API.light());
  const d = boxData, asks = !seeAsked && items.length > 0;
  let news = false;
  for (let i = 0; i < items.length; i++){
    const q = items[i], k = known.get(q.id), was = k && k.n > 0 && !k.back, f = q.form, o = 4 * BOX_W * i;
    if (!k || !k.n) news = true;
    for (let c = 0; c < 3; c++){ d[o + c] = q.lo[c]; d[o + 4 + c] = q.hi[c]; }
    d[o + 3] = q.glow || 0; d[o + 7] = q.thin || 0;
    d[o + 8] = f ? f.axis[0] : 1; d[o + 9] = f ? f.axis[1] : 0; d[o + 10] = f ? f.half[0] : 0; d[o + 11] = f ? f.half[1] : 0;
    d[o + 12] = was ? k.down.score : 0; d[o + 13] = was ? k.up.score : 0; d[o + 14] = q.level ?? 0; d[o + 15] = 0;
    for (let n = 0; n < 6; n++){   /* a thing without sides: its colour, white if it has none, and full */
      const side = q.sides ? q.sides[n] : null, e = light[n], p = o + 16 + 4 * n;
      for (let c = 0; c < 3; c++) d[p + c] = (side ? side[c] : q.color ? q.color[c] : 1) * e[c];
      d[p + 3] = side ? side[3] : 1;
    }
  }
  if (items.length) gpuDataSet(boxTex, BOX_W * OBJ_ROW, Math.ceil(items.length / OBJ_ROW), boxData);   /* the shaders read nothing beyond uBoxN, uTreeN */
  const uni = { ...F.fan, uScatB: env.waterBp[1] + env.plkBp[1], uCam: eye, uPixAng: 2 * th / H, uRipR: rippleRest(P), uLostK: LOST_K, uLostVar: GPU.fv(ocean.lostVar), uBoxN: GPU.i(items.length) };
  const fine = asks && (news || !(F.sieve || (F.sieve = sieveOf(F))).calm || sieve.by !== fineBy || sceneFrameNo - fineAt >= FINE_EACH);
  if (fine){ fineAt = sceneFrameNo; fineBy = sieve.by; }
  /* the second pixels are only for the answer that is read; the nodes of this frame (scene/mirror.frag) take the first ones */
  gpuPass({ prog: progObjSee, target: seeFB, scissor: asks ? undefined : [0, 0, OBJ_ROW, objRows], tex: { uBoxes: boxTex, uNodeP: nodeTex[0], uSkyMap: skyMapTex, ...wmRead, uHeights: ocean.heights, uPlume: ocean.plume },
    uni: { ...uni, uFine: fine ? 1 : 0, ...lampUni(F, F.sources), ...whites(env), uSideL: GPU.v4a(light.flatMap(e => [...e, 0])), ...meanWater(env, P), uKdT: env.kdT, uSun: env.sun, uSunB: env.sky.sunB, uSpark: P.glint * (1 - env.storm), uFloorC: env.floorMean, uTan: [th * v.asp, th], uBottom: F.uni.uBottom, uFloorY: 2 - env.floorDepth - env.floorDrop, uFloorMapH: F.uni.uFloorMapH, uMist: env.mist, uHaze: env.haze,
           uSprayOn: F.spray ? 1 : 0, uPlumeManual: ocean.plumeManual, uPlumeEnc: ocean.plumeEnc, uHs: ocean.hs,
           uSide: F.nearSurf ? 2 : F.sees ? (F.under ? 1 : 0) : F.under ? 3 : -1, uVP: GPU.m4(VP) } });
  if (asks){ seeRead.request(); seeAsked = items.map(q => q.id); seeWater = F.sees; }
  const looks = [], out = [], px = 2 * th / H, dot2 = 1.2 * px / F.picture, cMin = Math.min(...env.waterA.map((a, i) => a + env.plkA[i] + WATER_BW[i] + (env.waterBp[i] + env.plkBp[i]) * (1 - 0.924)));
  /* An object of a set vanishes smoothly, but it is never transparent: it shrinks while its image goes down to the threshold of the eye; in the air — while it is down to a pixel and a half. */
  const fade = w => q => q.n === 0 ? 1 : 0.4 + 0.6 * smooth(1, 1.5, q[w].score);
  let rect = null, water = false;
  for (const { id, lo, hi, lamp } of items){
    let q = known.get(id);
    if (!q){ const w = () => ({ score: 1, fine: -1, dist: 0, miss: 0 }); q = { n: 0, used: 0, rest: 0, back: false, down: w(), up: w(), direct: w() }; known.set(id, q); }
    q.used = sceneFrameNo;
    const seen = w => q.n === 0 || w.miss < SEE_MISS;
    const near = Math.max(Math.hypot(Math.max(lo[0] - eye[0], eye[0] - hi[0], 0), Math.max(lo[1] - eye[1], eye[1] - hi[1], 0), Math.max(lo[2] - eye[2], eye[2] - hi[2], 0)), 0.1);
    const size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), sticks = hi[1] > -wave, look = { direct: 0, refracted: 0, reflected: 0, fade: { direct: sticks ? 1 : fade('direct')(q), refracted: fade('down')(q), reflected: fade('up')(q) } };
    /* directly: it may rise above a trough, or the camera is in the water */
    if (size / near > 1.5 * px && boxInFrame(VP, { lo, hi }) && (sticks || (wet && near < F.range && seen(q.direct)))){
      const r = [9, 9, -9, -9];
      for (let k = 0; k < 8; k++){
        const x = k & 1 ? hi[0] : lo[0], y = k & 2 ? hi[1] : lo[1], z = k & 4 ? hi[2] : lo[2], w = VP[3] * x + VP[7] * y + VP[11] * z + VP[15];
        if (w < 0.05){ r[0] = r[1] = -1; r[2] = r[3] = 1; break; }   /* a corner beside or behind the camera: the whole screen */
        const a = (VP[0] * x + VP[4] * y + VP[8] * z + VP[12]) / w, b = (VP[1] * x + VP[5] * y + VP[9] * z + VP[13]) / w;
        r[0] = Math.min(r[0], a); r[1] = Math.min(r[1], b); r[2] = Math.max(r[2], a); r[3] = Math.max(r[3], b);
      }
      const c = [Math.max(r[0], -1), Math.max(r[1], -1), Math.min(r[2], 1), Math.min(r[3], 1)];
      if (c[0] < c[2] && c[1] < c[3]){
        look.direct = px * near / Math.sqrt(F.under ? Math.max(Math.exp(-cMin * near), 0.03) : 1) * softCoarse(near);   /* what is blurred by the water needs fewer triangles */
        if (!sticks) look.direct = Math.max(look.direct, q.direct.score >= 2 ? Math.min(q.direct.fine, OUTLINE_PART * size) : q.direct.fine);   /* what the eye tells there, scene/objsee.frag */
        rect = rect ? [Math.min(rect[0], c[0]), Math.min(rect[1], c[1]), Math.max(rect[2], c[2]), Math.max(rect[3], c[3])] : c;
      }
    }
    /* Through and in the surface: a detail is worth drawing if it is larger than 1.2 pixels of the picture (F.picture — its side by that of the canvas, js/three/adapter.js) and is noticed there at all (fine, scene/objsee.frag) */
    const under = lo[1] < wave, shines = !!lamp && F.lamps.some(q => q.of === lamp), coarse = w => w.score >= 2 ? Math.min(w.fine, OUTLINE_PART * size) : w.fine, way = w => Math.max(dot2 * (w.dist || near), w.fine >= 0 ? coarse(w) : 0.25 * size, THROUGH_LEAST);   /* the first frames, without an answer, by its size */
    if (F.sees && !shines && seen(q.down) && ((dry && under) || (wet && sticks))) look.refracted = way(q.down);
    if (F.sees && REFLECTED && !shines && seen(q.up) && (F.under ? under : sticks)) look.reflected = F.under ? Math.max(size, way(q.up)) : way(q.up);   /* from the water always the coarsest level: the waves tear this image anyway */   /* the picture is of one side, that of the camera (scene/objpack.frag) */
    if (look.refracted > 0 || look.reflected > 0) water = true;
    looks.push(look); out.push(sticks);
  }
  if (dry && !wet && F.sees){
    const dot = 2 * F.views.wide[1] / (F.picture * H);   /* angle of a pixel of the picture */
    let least = Infinity;
    looks.forEach((l, i) => { const { fine, dist } = known.get(items[i].id).down; if (l.refracted > 0 && fine >= 0 && dist > 0) least = Math.min(least, 0.5 * fine / (dot * dist)); });
    throughCoarse += 0.15 * (Math.min(Math.max(least < Infinity ? least : 1, 1), SOFT_COARSE) - throughCoarse);
  } else throughCoarse = 1;
  /* where the waves of this frame may show the objects: marks for both rays at the nodes of the water */
  if (F.sees){
    const { w, h } = nodeFB, entries = objectsTree(items, looks);
    if (entries) gpuDataSet(treeTex, TREE_W * OBJ_ROW, Math.ceil(entries / OBJ_ROW), treeData);
    if (mirrorFB && (mirrorFB.w !== w || mirrorFB.h !== h)){ gpuFree(mirrorFB); mirrorFB = null; }
    if (!mirrorFB) mirrorFB = gpuTarget([gpuTex(mipRGBAKey, { filter: 'nearest', size: [w, h], clamp: true })], w, h);
    gpuPass({ prog: progMirror, target: mirrorFB, viewport: [0, 0, F.fan.uGrid[0] + 1, F.fan.uGrid[1] + 1], tex: { uNodeP: nodeTex[0], uNodeS: nodeTex[3], uBoxes: boxTex, uTree: treeTex, uSeen: seeFB.tex[0] },
      uni: { uCam: eye, uGrid: F.fan.uGrid, uFanG: F.fan.uFanG, uTreeN: GPU.i(entries), uSide: F.under ? -1 : 1 } });
  }
  if (sceneFrameNo % 64 === 0) for (const [id, q] of known) if (q.used < sceneFrameNo - 120) known.delete(id);
  return { looks, out, rect, water, reflected: REFLECTED === 1 };
}

/* Passes and parts. o: { color, depth } — picture of the objects for objects.frag; { colorA, depthA, colorB, depthB } — for the refracted and the reflected rays, by the cameras of
   objectViews; picA, picB — the same made ready for the shaders by objectsPack, which (0, 1, scene/objpack.frag), 16-bit floats with mips; panel — size of picA and of picB; plan — of objectsPlan */
function objectsUni(F){ const p = F.v.projection; return { ...F.uni, uF: F.v.Fw, uR: F.camR, uU: F.camU, uCam: F.v.eye, uObjQ: [p[10], p[14]] }; }
function objectsPack(F, o, which){
  const [color, depth] = [[o.colorA, o.depthA], [o.colorB, o.depthB]][which];
  return { name: 'pack', prog: progObjPack, state: { depthMask: false }, uni: { ...objectsUni(F), uWhich: GPU.i(which), uWide: F.views.wide, uPanel: o.panel, ...F.fan, uSide: F.under ? -1 : 1 },
    tex: { uNodeP: nodeTex[0], uObjA: color, uDepA: depth } };
}
function objectsPart(F, o){   /* rects: the part of the frame it covers */
  return { name: 'objects', prog: progObjects, state: { depth: true }, uni: objectsUni(F), rects: [o.plan.rect],
    tex: { uObjC: o.color, uObjD: o.depth, uShaft: F.shaftTex, uWaterline: wlTex, uCloudTex: cloudTex, uWaves: ocean.waves } };
}
