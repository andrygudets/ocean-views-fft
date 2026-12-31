/* Which of the solid objects in the water are seen, and how finely: the things of the sea (webgl/scene/things.js) and what the engine of a host draws itself (webgl/three/adapter.js). An object may be seen in three ways, the last two each with a picture of its own:
     direct    — by the camera itself;
     refracted — through the surface: from the air — under the water, from the water — above it;
     reflected — in the surface: from the air — above the water, from the water — under it. The last two are found by the water shader (scene/watersurface.glsl, objMeet).
   What the frame cannot show, what is smaller than a pixel and what nobody could notice under water is dropped on the processor, by boxes: whole groups first (objectNear). Whether any other thing is noticed at all decides one pass on the graphics card, a pixel per thing
   (scene/objsee.frag): the colours of the sides that the eye sees, in the light they are drawn in, its size, the real water along the ray, the reflection, how motley the water is; by the same rule as for the floor (common/noticed.glsl). The vertices of the things
   read its answer in the same frame and have the last word, so nothing comes or goes late (scene/objects.vert), and rectangles around the seen ones tell the nodes of the water where to look for them (scene/objmarks.vert, nodemarks.frag). JavaScript knows
   the answer 1–3 frames later: by it only the lists are made, with a margin (SEEN_LEAST), and the levels of detail are chosen. What the engine of a host draws itself has no such last word: it is dropped after several answers without it */
const SEE_MISS = 4, OBJ_MAX = 8192, SEEN_LEAST = 0.8;   /* OBJ_MAX — things in a frame at most, the nearest ones; SEEN_LEAST — a thing is in the lists from so many times the threshold on */
/* The answers, a pixel by the number of a thing (THING_ROW in a row): two targets in turn, for the new answer is led there from the last one; three textures each (scene/objsee.frag). seeOut — two of them read back, the times with the ways and the details */
let seeFB = null, seeFlat = null, seeRead = null, seeOut = null, seeNow = 0, marksFB = null, mirrorFB = null;
function objectsRoom(){
  const rows = thingBox.rows;
  if (seeFB && seeFB[0].h === rows) return;
  if (seeFB) for (const k of [0, 1]){ gpuFree(seeFB[k]); gpuFree({ fb: seeFlat[k].fb, tex: [] }); for (const r of seeRead[k]) r.free(); }
  const of = () => gpuTex('rgba32f', { filter: 'nearest', size: [THING_ROW, rows], clamp: true });
  seeFB = [0, 1].map(() => gpuTarget([of(), of(), of()], THING_ROW, rows));
  seeFlat = seeFB.map(t => gpuTarget([t.tex[1]], THING_ROW, rows));   /* a card reads only the first texture of a target back */
  seeRead = seeFB.map((t, k) => [gpuReadback(t, THING_ROW, rows), gpuReadback(seeFlat[k], THING_ROW, rows)]);
  seeOut = [0, 1].map(() => new Float32Array(4 * THING_ROW * rows));
  for (const t of seeFB) gpuClear(t, [0, 0, 0, 0]);
  seeAsked = null; askedAt.clear();   /* an answer on its way is dropped, and nothing stands in the new targets */
}
const askedAt = new Map();   /* number of a thing → the frame it was last asked about in: after a pause the last answer says nothing */
let plannedAt = -2;   /* number of the last frame with objects that passed the coarse test */
const objectsLately = () => plannedAt >= sceneFrameNo - 1;   /* in this frame or in the one before */
const known = new Map();   /* by the id of an object: { n — answers, used — frame it was last asked for, down, up, direct: { score — times above the threshold, dist, fine, miss }, rest — the frame until which it is not asked for again } */
let seeAsked = null;   /* the question whose answer is on its way: ids — [id, number of the thing]; water — there was water in its frame (F.sees, webgl/scene/render.js); got — which of the two textures has come */
const FINE_EACH = 6;   /* the smallest details of a thing, by which its level is chosen, change slowly: they are asked for once in so many frames, and at once when the thing has just come or the time stands */
/* An object that the card has found far from noticeable, below REST_BELOW of the threshold in every way, is left out for REST frames and a few more, so that they do not all come back at once: nearly all the objects of a deep place
   are such. Not while the time stands or the eye jumps: then every object is asked for in every frame (F.sieve.calm) */
const REST = 10, REST_BELOW = 0.5, restWas = { time: -1, under: false, sees: true, x: 0, y: 0, z: 0 };
/* How many times coarser than by the pixels of their picture the textures of what lies in the water may be read for an eye in the air: the waves and the water blur more than that picture. By the finest detail that is noticed on any thing seen there now
   (fine, scene/objsee.frag), two texels to it; no more than SOFT_COARSE. It goes over in some frames; 1 — nothing is known yet, or the eye is at the water */
let throughCoarse = 1;
function objectRests(F, id){ const q = F.sieve.calm ? known.get(id) : null; return !!q && q.rest > sceneFrameNo; }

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

/* The sieve: how deep under the troughs anything at all may be noticed from the air, m, by its distance aside from the eye. SIEVE_N steps, each SIEVE_K times farther than the one before, from SIEVE_NEAR m to the edge of the mesh, the
   first from 0; far — the squares of their far ends, m², the last has none; a step has the depth of its near end, for with the distance it only falls */
const SIEVE_N = 14, SIEVE_NEAR = 4, SIEVE_K = Math.pow(RAD_RMAX / SIEVE_NEAR, 1 / (SIEVE_N - 1));
const sieve = { far: Float64Array.from({ length: SIEVE_N - 1 }, (_, k) => Math.pow(SIEVE_NEAR * Math.pow(SIEVE_K, k), 2)), deep: new Float64Array(SIEVE_N), by: null };
/* For the limits tone and tint (sightThings, common/scene/sight.js), an eye h metres over the lowest troughs, wave — troughs(), sig — spread of all the slopes on an axis, as all in scene/objsee.frag, haze — of the clear air, 1/m. For the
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


/* The mean water of the frame for an eye in it, as common/underwater.glsl draws it: what a metre takes from the image, 1/m, and how many times brighter the water is along a horizontal ray than straight down, by colours */
function meanWater(env, P){
  const { a, bp, bbp, K, body, loss } = sightWater(env, P, false);
  return { uLoss: loss, uAhead: body.map((v, i) => sightRay(a[i], bp[i], bbp[i], WATER_BW[i], K[i]) * env.edUp[i] / Math.max(1.7689 * v, 1e-9)) };
}

/* So far from the eye, m, a thing of size m that lies in the water takes a pixel of the height of the frame, by the view of the last frame: farther the host need not make it */
let viewWas = null, thingsDeep = 0;
function objectsReach(size){ return viewWas ? Math.min(viewWas.under ? viewWas.range : Math.sqrt(size * Math.max(viewWas.y, 2) / viewWas.px), RAD_RMAX) : 0; }
/* How deep a thing on the floor is noticed from the air (sightStand, common/scene/sight.js), a tenth more, and by so much more as the eye is under the water: seenDeep of webgl/api.js. Without a count of the sight there is no floor, and nothing to make */
function objectsDeep(sight, depth){ thingsDeep = sight ? 1.1 * sight.stand + depth : 0; }
/* May the box { lo, hi } be in the frame of the camera itself: is it not wholly beyond one of the planes of its pyramid, VP — its matrix */
function boxInFrame(VP, { lo, hi }){
  for (let k = 0; k < 5; k++){   /* left, right, below, above, behind */
    const r = k >> 1, s = k & 1 ? -1 : 1, p = c => k < 4 ? VP[4 * c + 3] + s * VP[4 * c + r] : VP[4 * c + 3], a = p(0), b = p(1), c = p(2);
    if (a * (a > 0 ? hi : lo)[0] + b * (b > 0 ? hi : lo)[1] + c * (c > 0 ? hi : lo)[2] + p(3) < 0) return false;
  }
  return true;
}
/* items — the objects that passed the coarse test: { id, lo, hi, glow — its own brightness, linear, if it glows; thin — its thickness, m, if it is a rope or a mast; sides — six times [r, g, b, fill], outward along +x, −x, +y, −y, +z, −z: the share of light
     that a side reflects, linear, and the share of its box that the object fills, seen from there; without them color, white if not given, is that of all the sides, and they are full; form — its measured
     shape, if known: axis and half sizes along it and across, an oval seen from above; lamp — the lamp of the host whose lens it is:
     while it shines (F.lamps) the water itself mirrors it and lets it through (scene/watersurface.glsl, lampsOn), and the lens is only seen directly }. i — its number in the textures (webgl/scene/things.js); thing — it is drawn by the ocean itself. Takes the newest answer and returns the plan:
     looks[i] — { direct, refracted, reflected }: 0 — not seen this way, else the size of the smallest detail worth drawing, m; fade — 0…1 for each way: its size to be drawn with;
     rect — the part of the screen seen directly, [x0, y0, x1, y1] from −1 to 1, or null; water — something is seen in or through the surface; reflected — the reflections are counted at all (REFLECTED);
     out[i] — the object may stick out of the water */
function objectsPlan(F, items){
  const { v, env, P } = F, { eye, VP, th, H } = v, wave = troughs(), wet = F.under || F.nearSurf, dry = !F.under || F.nearSurf, px = 2 * th / H, dot2 = 1.2 * px / F.picture;
  viewWas = { px, y: eye[1] + wave, under: F.under, range: F.range };
  objectsAnswer(F);
  if (items.length) plannedAt = sceneFrameNo;
  const looks = [], out = [], cMin = Math.min(...env.waterA.map((a, i) => a + env.plkA[i] + WATER_BW[i] + (env.waterBp[i] + env.plkBp[i]) * (1 - 0.924)));
  const fade = (q, w) => q.n === 0 ? 1 : SPOT_LEAST + (1 - SPOT_LEAST) * smooth(1, SPOT_WHOLE, w.score);   /* only of what the engine of the host draws; of the things: drawnAs, scene/objects.vert */
  let rect = null, water = false;
  for (const { id, lo, hi, lamp, shines: lens, thing } of items){
    let q = known.get(id);
    if (!q){ const w = () => ({ score: 1, fine: -1, dist: 0, miss: 0 }); known.set(id, q = { n: 0, used: 0, rest: 0, down: w(), up: w(), direct: w() }); }
    q.used = sceneFrameNo;
    const seen = w => q.n === 0 || (thing ? w.score >= SEEN_LEAST : w.miss < SEE_MISS);
    const near = Math.max(Math.hypot(Math.max(lo[0] - eye[0], eye[0] - hi[0], 0), Math.max(lo[1] - eye[1], eye[1] - hi[1], 0), Math.max(lo[2] - eye[2], eye[2] - hi[2], 0)), 0.1);
    const size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), sticks = hi[1] > -wave, look = { direct: 0, refracted: 0, reflected: 0, fade: { direct: sticks ? 1 : fade(q, q.direct), refracted: fade(q, q.down), reflected: fade(q, q.up) } };
    looks.push(look); out.push(sticks);
    if (size < SPOT_PIXELS * px * near) continue;
    const coarse = w => w.score >= 2 ? Math.min(w.fine, DETAIL_OUTLINE * size) : w.fine;
    /* directly: it may rise above a trough, or the camera is in the water */
    if (boxInFrame(VP, { lo, hi }) && (sticks || (wet && near < F.range && seen(q.direct)))){
      const r = thing ? [-1, -1, 1, 1] : [9, 9, -9, -9];   /* the part of the frame is needed only for what the engine of the host draws */
      if (!thing) for (let k = 0; k < 8; k++){
        const x = k & 1 ? hi[0] : lo[0], y = k & 2 ? hi[1] : lo[1], z = k & 4 ? hi[2] : lo[2], w = VP[3] * x + VP[7] * y + VP[11] * z + VP[15];
        if (w < 0.05){ r[0] = r[1] = -1; r[2] = r[3] = 1; break; }   /* a corner beside or behind the camera: the whole screen */
        const a = (VP[0] * x + VP[4] * y + VP[8] * z + VP[12]) / w, b = (VP[1] * x + VP[5] * y + VP[9] * z + VP[13]) / w;
        r[0] = Math.min(r[0], a); r[1] = Math.min(r[1], b); r[2] = Math.max(r[2], a); r[3] = Math.max(r[3], b);
      }
      const c = [Math.max(r[0], -1), Math.max(r[1], -1), Math.min(r[2], 1), Math.min(r[3], 1)];
      if (c[0] < c[2] && c[1] < c[3]){
        look.direct = px * near / Math.sqrt(F.under ? Math.max(Math.exp(-cMin * near), 0.03) : 1) * softCoarse(near);   /* what is blurred by the water needs fewer triangles */
        if (!sticks && q.direct.fine >= 0) look.direct = Math.max(look.direct, coarse(q.direct));   /* what the eye tells there, scene/objsee.frag */
        if (!thing) rect = rect ? [Math.min(rect[0], c[0]), Math.min(rect[1], c[1]), Math.max(rect[2], c[2]), Math.max(rect[3], c[3])] : c;
      }
    }
    /* Through and in the surface: a detail is worth drawing if it is larger than 1.2 pixels of the picture (F.picture — its side by that of the canvas) and is noticed there at all (fine, scene/objsee.frag) */
    const under = lo[1] < wave, shines = lens || (!!lamp && F.lamps.some(q => q.of === lamp)), way = w => Math.max(dot2 * Math.max(w.dist, near), w.fine >= 0 ? coarse(w) : 0.25 * size, DETAIL_WATER);   /* the first frames, without an answer, by its size */
    if (F.sees && !shines && seen(q.down) && ((dry && under) || (wet && sticks))) look.refracted = way(q.down);
    if (F.sees && REFLECTED && !shines && seen(q.up) && ((dry && sticks) || (wet && under))) look.reflected = F.under ? Math.max(size, way(q.up)) : way(q.up);   /* from the water always the coarsest level: the waves tear this image anyway; the picture is of one side, that of the camera (scene/objpack.frag) */
    if (look.refracted > 0 || look.reflected > 0) water = true;
  }
  if (dry && !wet && F.sees){
    const dot = 2 * F.views.wide[1] / (F.picture * H);   /* angle of a pixel of the picture */
    let least = Infinity;
    looks.forEach((l, i) => { const { score, fine, dist } = known.get(items[i].id).down; if (l.refracted > 0 && score >= 1 && fine >= 0 && dist > 0) least = Math.min(least, 0.5 * fine / (dot * dist)); });
    throughCoarse += 0.15 * (Math.min(Math.max(least < Infinity ? least : 1, 1), SOFT_COARSE) - throughCoarse);
  } else throughCoarse = 1;
  if (sceneFrameNo % 64 === 0) for (const [id, q] of known) if (q.used < sceneFrameNo - 120) known.delete(id);
  return { looks, out, rect, water, reflected: REFLECTED === 1 };
}
/* The newest answer of the card */
function objectsAnswer(F){
  if (!seeAsked) return;
  const { ids, water, read, got } = seeAsked;
  read.forEach((r, k) => { got[k] = got[k] || r.poll(seeOut[k]); });
  if (!got[0] || !got[1]) return;
  const [a, b] = seeOut;
  ids.forEach(([id, i], n) => {
    const q = known.get(id), o = 4 * i;
    if (!q) return;
    q.n++;
    for (const [w, score, dist, fine] of [[q.down, a[o], a[o + 1], b[o + 1]], [q.up, a[o + 2], a[o + 3], b[o + 2]], [q.direct, b[o], 0, b[o + 3]]]){
      /* no water was in the frame: nothing was asked about what is seen in it and through it; when it comes back all of that is drawn until the first answer */
      if (!water && w !== q.direct){ w.miss = 0; w.score = Math.max(w.score, SPOT_WHOLE); continue; }
      w.score = score;
      if (fine >= 0) w.fine = fine;
      if (score >= 1){ w.dist = dist; w.miss = 0; } else w.miss++;
    }
    const rests = (water ? q.down.miss >= SEE_MISS && q.up.miss >= SEE_MISS && Math.max(q.down.score, q.up.score) < REST_BELOW : !F.sees) && q.direct.miss >= SEE_MISS && q.direct.score < REST_BELOW;
    q.rest = rests ? sceneFrameNo + REST + n % 5 : 0;
  });
  seeAsked = null;
}
/* The numbers of the things to be asked about in this frame, for the list of the copies (scene/objsee.vert) */
function objectsAsks(F, items){
  const calm = (F.sieve || (F.sieve = sieveOf(F))).calm;
  return items.flatMap(({ i }) => { const was = askedAt.get(i); askedAt.set(i, sceneFrameNo); return [i, was >= sceneFrameNo - REST ? 0 : 1, !calm || (sceneFrameNo + i) % FINE_EACH === 0 ? 1 : 0, 0]; });
}
/* The question of this frame, first … first + items.length in the list of the copies: after the nodes of the water and before anything is drawn */
function objectsSee(F, items, first){
  const { v, env, P } = F, { eye, VP, th, H } = v, light = sideLight(lightOf(env)), was = seeFB[seeNow], now = seeFB[seeNow = 1 - seeNow];
  if (F.sees || F.under) F.waterMap.draw();
  gpuPass({ prog: progObjSee, target: now, mesh: thingBox.copies.points(first, items.length), tex: { uThings: thingBox.tex, uShapes: thingBox.sides, uWasA: was.tex[0], uWasB: was.tex[1], uNodeP: nodeTex[0], uSkyMap: skyMapTex, ...wmRead, uHeights: ocean.heights, uPlume: ocean.plume },
    uni: { ...F.fan, ...lampUni(F, F.sources), ...whites(env), ...meanWater(env, P), uBases: thingBases(), uSeenN: [now.w, now.h], uScatB: env.waterBp[1] + env.plkBp[1], uCam: eye, uPixAng: 2 * th / H, uRipR: rippleRest(P), uLostK: LOST_K, uLostVar: GPU.fv(ocean.lostVar),
           uDot2: 2.4 * th / (H * F.picture), uSideL: GPU.v4a(light.flatMap(e => [...e, 0])), uKdT: env.kdT, uSun: env.sun, uSunB: env.sky.sunB, uFloorC: env.floorMean, uTan: [th * v.asp, th], uBottom: F.uni.uBottom, uFloorY: 2 - env.floorDepth - env.floorDrop, uFloorMapH: F.uni.uFloorMapH, uMist: env.mist, uHaze: env.haze,
           uSprayOn: F.spray ? 1 : 0, uPlumeManual: ocean.plumeManual, uPlumeEnc: ocean.plumeEnc, uHs: ocean.hs,
           uSide: F.nearSurf ? 2 : F.sees ? (F.under ? 1 : 0) : F.under ? 3 : -1, uVP: GPU.m4(VP) } });
  if (!seeAsked){ const read = seeRead[seeNow]; for (const r of read) r.request(); seeAsked = { ids: items.map(q => [q.id, q.i]), water: F.sees, read, got: [false, false] }; }
}
/* Where the waves of this frame may show them: marks for both rays at the nodes of the water. down, up — [first, count] in the list of the copies: what is looked for by the refracted and by the reflected rays */
function objectsMark(F, down, up){
  const { w, h } = nodeFB, V = F.views, cams = { uVPa: GPU.m4(V.refracted.VP), uVPb: GPU.m4(V.reflected.VP), uCam: F.v.eye };
  if (mirrorFB && (mirrorFB.w !== w || mirrorFB.h !== h)){ gpuFree(mirrorFB); mirrorFB = null; }
  if (marksFB && (marksFB.w !== wmFB.w || marksFB.h !== wmFB.h)){ gpuFree(marksFB); marksFB = null; }
  const of = size => gpuTarget([gpuTex(mipRGBAKey, { filter: 'nearest', size, clamp: true })], ...size);
  mirrorFB = mirrorFB || of([w, h]); marksFB = marksFB || of([wmFB.w, wmFB.h]);
  gpuClear(marksFB, [0, 0, 0, 0]);
  for (const [k, [first, count]] of [down, up].entries()) if (count) gpuPass({ prog: progObjMarks, target: marksFB, state: { blend: 'most', depthMask: false }, mesh: thingBox.copies.quads(first, count), tex: { uThings: thingBox.tex, uSeenA: seeFB[seeNow].tex[0], uSeenC: seeFB[seeNow].tex[2] },
    uni: { ...cams, uBases: thingBases(), uEyeB: V.reflected.eye, uWide: V.wide, uUp: k, uUnder: F.under ? 1 : 0, uBendH: V.refracted.bend, uRipR: rippleRest(F.P), uLostVar: GPU.fv(ocean.lostVar) } });
  gpuPass({ prog: progNodeMarks, target: mirrorFB, viewport: [0, 0, F.fan.uGrid[0] + 1, F.fan.uGrid[1] + 1], tex: { uNodeP: nodeTex[0], uNodeS: nodeTex[3], uMarksT: marksFB.tex[0] }, uni: cams });
}

/* Passes and parts. o: { color, depth } — what the engine of a host has drawn of its own objects as the camera sees them, for hostobjects.frag; { colorA, depthA, colorB, depthB } — the pictures for the refracted and for the reflected rays, by the cameras of
   objectViews, which objectsPack makes ready for the shaders of the water, which (0, 1, scene/objpack.frag), 16-bit floats with mips; panel — their size */
function objectsUni(F){ const p = F.v.projection; return { ...F.uni, uF: F.v.Fw, uR: F.camR, uU: F.camU, uCam: F.v.eye, uObjQ: [p[10], p[14]] }; }
function objectsPack(F, o, which){
  const [color, depth] = [[o.colorA, o.depthA], [o.colorB, o.depthB]][which];
  return { name: 'pack', prog: progObjPack, state: { depthMask: false }, uni: { ...objectsUni(F), uWhich: GPU.i(which), uWide: F.views.wide, uPanel: o.panel, ...F.fan, uSide: F.under ? -1 : 1 },
    tex: { uNodeP: nodeTex[0], uObjA: color, uDepA: depth } };
}
function objectsPart(F, o){   /* rects: the part of the frame it covers */
  return { name: 'objects', prog: progHostObjects, state: { depth: true }, uni: objectsUni(F), rects: [F.solids.plan.rect],
    tex: { uObjC: o.color, uObjD: o.depth, uShaft: F.shaftTex, uWaterline: wlTex, uCloudTex: cloudTex, uWaves: ocean.waves } };
}
