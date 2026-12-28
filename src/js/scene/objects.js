/* Solid objects of a host in the water. The host draws them (js/three/adapter.js), the shaders lay them into the frame. An object may be seen in three ways, each with a picture of its own:
     direct    — by the camera itself: scene/objects.frag, full size of the frame;
     refracted — through the surface: from the air — under the water, from the water — above it;
     reflected — in the surface: from the air — above the water, from the water — under it. The last two are found by the water shader (scene/water.frag).
   What the frame cannot show, what is smaller than a pixel and what nobody could notice under water is dropped on the processor, by boxes: whole groups first (objectNear). Whether any other object is noticed at all decides one pass on the graphics card, a pixel per object (scene/objsee.frag): the colours of the sides that the eye sees, in the light they are drawn in, its size, the real water along the ray,
   the reflection, the chaos of the rays in the waves; by the same rule as for the floor (common/noticed.glsl). The seen ones are drawn into two pictures, each as the water shows it, and marks at the nodes of the water tell where to look for them at all (scene/objpack.frag, mirror.frag). What to draw is known here 1–3 frames later, so a new object
   is drawn at once and dropped only after several answers without it: nothing flickers. */
const OBJ_MAX = 256, SEE_MISS = 4;
/* boxTex, a row per object, BOX_W texels: 0 — lo, glow; 1 — hi, thin; 2 — form: axis, half sizes, 0 — not known; 3 — the last two answers, the height of the water at it; 4…9 — its sides, outward along +x, −x, +y, −y, +z, −z:
   their brightness in the air, colour × sideLight, and w — the share of its box that it fills, seen from there */
const BOX_W = 10;
const boxData = new Float32Array(4 * BOX_W * OBJ_MAX), seeOut = new Float32Array(8 * OBJ_MAX);
let boxTex = null, seeFB = null, seeRead = null, markFB = null, markMesh = null, mirrorFB = null;
if (host.engine){   /* a page that draws alone has no such objects */
  boxTex = gpuData(BOX_W, OBJ_MAX);
  seeFB = gpuTarget([gpuTex('rgba32f', { filter: 'nearest', size: [OBJ_MAX, 2], clamp: true })], OBJ_MAX, 2); seeRead = gpuReadback(seeFB, OBJ_MAX, 2);
}
/* Markers of all the objects in one mesh: a dome of three rings and a top each; what stands where the vertex shader reads from boxTex */
function markersMesh(){
  const R = 12, V = 3 * R + 1, v = new Float32Array(2 * V * OBJ_MAX), t = [];
  for (let i = 0; i < OBJ_MAX; i++){
    for (let k = 0; k < V; k++){ v[2 * (V * i + k)] = i; v[2 * (V * i + k) + 1] = k; }
    for (let a = 0; a < R; a++){
      const b = (a + 1) % R, o = V * i;
      for (let r = 0; r < 2; r++) t.push(o + r * R + a, o + r * R + b, o + (r + 1) * R + a, o + (r + 1) * R + a, o + r * R + b, o + (r + 1) * R + b);
      t.push(o + 2 * R + a, o + 2 * R + b, o + 3 * R);
    }
  }
  return gpuMesh(v, 2, new Uint32Array(t), new Uint32Array(2));
}
let plannedAt = -2;   /* number of the last frame with objects that passed the coarse test */
const objectsLately = () => plannedAt >= sceneFrameNo - 1;   /* in this frame or in the one before */
const known = new Map();   /* by the id of an object: { n — answers, used — frame it was last asked for, down, up, direct: { score — times above the threshold, share — contrast, dist, miss }, rest — the frame until which it is not asked for again, back — it has been left out: its
   next answer is taken as it is, not led there from the one before } */
let seeAsked = null;
/* An object that the card has found far from noticeable, below REST_BELOW of the threshold in every way, is left out for REST frames and a few more, so that they do not all come back at once: nearly all the objects of a deep place
   are such. Not while the time stands or the eye jumps: then every object is asked for in every frame (F.sieve.calm) */
const REST = 10, REST_BELOW = 0.5, restWas = { time: -1, under: false, x: 0, y: 0, z: 0 };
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
    const h = Math.max(v.eye[1] + wave, 0.2), sig = Math.sqrt(0.5 * (rippleRest(P) * P.rip * P.rip + sightLost(1e4))), by = [h, wave, sig, env.haze, s.tone.B, s.tone.c, s.tone.K, s.tint.B, s.tint.c, s.tint.K];
    if (!sieve.by || sightMoved(by, sieve.by, SIEVE_MOVED)){ sieveDepths(s, h, wave, sig, env.haze); sieve.by = by; }
  }
  const w = restWas, [x, y, z] = v.eye, calm = F.time !== w.time && F.under === w.under && Math.abs(x - w.x) + Math.abs(y - w.y) + Math.abs(z - w.z) < 1;
  Object.assign(w, { time: F.time, under: F.under, x, y, z });
  const [tx, ty] = F.views.wide, end = dry ? RAD_RMAX : F.range;
  return { low: -wave, px: px * px, dry, wet: F.under || F.nearSurf, side: s.side * s.side, end: end * end, calm, dropped: 0, tx, ty, kx: Math.hypot(1, tx), ky: Math.hypot(1, ty) };
}
/* A coarse test before anything else, for objects and for whole groups of them: may the box { lo, hi }, local coordinates, be seen by the wider camera, straight or mirrored? Then the sieve: is it a pixel large at least, and, if it lies
   wholly under the water, may it be noticed there at all? It never drops what the card would find noticeable (scene/objsee.frag), nor what the light of a lamp may reach. The wire mode has no exception: it shows what the usual picture uses.
   keep — not for the sieve: the box holds something that glows or the lens of a lamp; size — the square of the greatest extent of a thing, m²: of the largest one in a group of separate things, else that of the box, its diagonal */
function objectNear(F, { lo, hi }, keep = false, size = 0){
  const s = F.sieve || (F.sieve = sieveOf(F)), v = F.v, eye = v.eye;
  let a = Math.max(lo[0] - eye[0], eye[0] - hi[0], 0), b = Math.max(lo[2] - eye[2], eye[2] - hi[2], 0), c = Math.max(lo[1] - eye[1], eye[1] - hi[1], 0), k = 0;
  const flat = a * a + b * b, way = flat + c * c;   /* squares of the distances aside and straight, m² */
  if (way > s.end && !keep) return false;           /* there is no picture so far away */
  const X = hi[0] - lo[0], Y = hi[1] - lo[1], Z = hi[2] - lo[2], R = 0.5 * Math.sqrt(X * X + Y * Y + Z * Z), x = 0.5 * (lo[0] + hi[0]) - eye[0], y = 0.5 * (lo[1] + hi[1]), z = 0.5 * (lo[2] + hi[2]) - eye[2];
  if (!ballInFrame(v, s, x, y - eye[1], z, R) && !ballInFrame(v, s, x, -y - eye[1], z, R)) return false;
  if (keep) return true;
  if ((size || 4 * R * R) < s.px * way){ s.dropped++; return false; }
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

/* items — the objects that passed the coarse test: { id, lo, hi, glow — its own brightness, linear, if it glows; thin — its thickness, m, if it is a rope or a mast; sides — six times [r, g, b, fill], in the order of boxTex: the share of light
     that a side reflects, linear, and the share of its box that the object fills, seen from there; without them color, white if not given, is that of all the sides, and they are full; form — its measured
     shape, if known (js/three/solids.js): axis and half sizes along it and across, an oval seen from above; lamp — the lamp of the host whose lens it is:
     while it shines (F.lamps) the water itself mirrors it and lets it through (scene/water.frag, lampsOn), and the lens is only seen directly }. Asks for this frame, takes the newest answer and returns the plan:
     looks[i] — { direct, refracted, reflected }: 0 — not seen this way, else the size of the smallest detail worth drawing, m; fade — 0…1 for each way: its size to be drawn with;
     rect — the part of the screen seen directly, [x0, y0, x1, y1] from −1 to 1, or null; water — something is seen in or through the surface; reflected — the reflections are counted at all (REFLECTED);
     out[i] — the object may stick out of the water */
function objectsPlan(F, items){
  const { v, env, P } = F, { eye, VP, th, H } = v, wave = troughs(), wet = F.under || F.nearSurf, dry = !F.under || F.nearSurf;
  if (items.length > OBJ_MAX){
    const far = q => Math.hypot(0.5 * (q.lo[0] + q.hi[0]) - eye[0], 0.5 * (q.lo[1] + q.hi[1]) - eye[1], 0.5 * (q.lo[2] + q.hi[2]) - eye[2]);
    items.sort((a, b) => far(a) - far(b)); items.length = OBJ_MAX;   /* the nearest ones */
  }
  /* the newest answer */
  if (seeAsked && seeRead.poll(seeOut)){
    seeAsked.forEach((id, i) => {
      const q = known.get(id), a = 4 * i, b = 4 * (OBJ_MAX + i);
      if (!q) return;
      q.n++;
      for (const [w, score, dist, share] of [[q.down, seeOut[a], seeOut[a + 1], seeOut[b + 1]], [q.up, seeOut[a + 2], seeOut[a + 3], seeOut[b + 2]], [q.direct, seeOut[b], 0, 1]]){
        w.score = score;
        if (score >= 1){ w.share = share; w.dist = dist; w.miss = 0; } else w.miss++;
      }
      q.back = q.down.miss >= SEE_MISS && q.up.miss >= SEE_MISS && q.direct.miss >= SEE_MISS && Math.max(q.down.score, q.up.score, q.direct.score) < REST_BELOW;
      q.rest = q.back ? sceneFrameNo + REST + i % 5 : 0;
    });
    seeAsked = null;
  }
  /* the question of this frame. objsee.frag reads the map of the water: scenePrepare (js/scene/render.js) counts it when there were objects in the last frame, for the first of them it is counted here */
  if (items.length){ plannedAt = sceneFrameNo; F.waterMap.draw(); }
  const light = sideLight(API.light());
  items.forEach((q, i) => {
    const k = known.get(q.id), was = k && k.n > 0 && !k.back ? [k.down.score, k.up.score] : [0, 0], all = [...(q.color || [1, 1, 1]), 1];
    const sides = light.flatMap((e, n) => { const [r, g, b, fill] = q.sides ? q.sides[n] : all; return [r * e[0], g * e[1], b * e[2], fill]; });
    boxData.set([...q.lo, q.glow || 0, ...q.hi, q.thin || 0, ...(q.form ? [...q.form.axis, ...q.form.half] : [1, 0, 0, 0]), ...was, q.level ?? 0, 0, ...sides], 4 * BOX_W * i);
  });
  gpuDataSet(boxTex, BOX_W, OBJ_MAX, boxData);
  const uni = { ...F.fan, uCam: eye, uPixAng: 2 * th / H, uRipR: rippleRest(P) * P.rip * P.rip, uLostK: LOST_K, uLostVar: GPU.fv(ocean.lostVar), uBoxN: GPU.i(items.length) };
  gpuPass({ prog: progObjSee, target: seeFB, tex: { uBoxes: boxTex, uNodeP: nodeTex[0], uSkyMap: skyMapTex, ...wmRead, uAux1: ocean.aux1, uAux2: ocean.aux2, uPlume: ocean.plume },
    uni: { ...uni, ...lampUni(F, F.sources), ...whites(env), uSideL: GPU.v4a(light.flatMap(e => [...e, 0])), ...meanWater(env, P), uKdT: env.kdT, uSun: env.sun, uSunB: env.sky.sunB, uSpark: P.glint * (1 - env.storm), uFloorC: env.floorMean, uTan: [th * v.asp, th], uBottom: F.uni.uBottom, uFloorY: 2 - env.floorDepth - env.floorDrop, uFloorMapH: F.uni.uFloorMapH, uMist: env.mist, uHaze: env.haze,
           uSprayOn: F.spray ? 1 : 0, uPlumeManual: ocean.plumeManual, uPlumeEnc: ocean.plumeEnc, uHs: ocean.hs,
           uSide: F.nearSurf ? 2 : F.under ? 1 : 0, uVP: GPU.m4(VP) } });
  if (!seeAsked && items.length){ seeRead.request(); seeAsked = items.map(q => q.id); }
  /* the map of the markers, of the size of a panel of the pictures */
  const mw = Math.max(1, Math.ceil(0.6 * v.W)), mh = Math.max(1, Math.ceil(0.6 * H)), marked = items.filter(q => q.form && !(wet && !dry));
  if (!markFB || markFB.w !== mw || markFB.h !== mh){ if (markFB) gpuFree(markFB); markFB = gpuTarget([gpuTex(mipRGBAKey, { filter: 'nearest', size: [mw, mh], clamp: true })], mw, mh); }
  if (!markMesh) markMesh = markersMesh();
  const marks = { prog: progMarker, target: markFB, mesh: markMesh, tex: { uBoxes: boxTex, uSeen: seeFB.tex[0] }, uni: { uVPa: GPU.m4(F.views.refracted.VP), uCam: eye, uBoxN: GPU.i(items.length), uBendH: F.views.refracted.bend } };
  gpuClear(markFB, [0, 0, 0, 0], false);
  if (marked.length) gpuPass(marks);

  /* where the waves of this frame may show the objects: marks for both rays at the nodes of the water */
  {
    const { w, h } = nodeFB;
    if (mirrorFB && (mirrorFB.w !== w || mirrorFB.h !== h)){ gpuFree(mirrorFB); mirrorFB = null; }
    if (!mirrorFB) mirrorFB = gpuTarget([gpuTex(mipRGBAKey, { filter: 'nearest', size: [w, h], clamp: true })], w, h);
    gpuPass({ prog: progMirror, target: mirrorFB, viewport: [0, 0, F.fan.uGrid[0] + 1, F.fan.uGrid[1] + 1], tex: { uNodeP: nodeTex[0], uNodeS: nodeTex[3], uBoxes: boxTex, uSeen: seeFB.tex[0] },
      uni: { uCam: eye, uGrid: F.fan.uGrid, uFanG: F.fan.uFanG, uBoxN: GPU.i(items.length), uSide: F.under ? -1 : 1 } });
  }

  const looks = [], out = [], px = 2 * th / H, slope = Math.sqrt(0.003 + 0.00512 * Math.min(P.U, 14)), cMin = Math.min(...env.waterA.map((a, i) => a + env.plkA[i] + WATER_BW[i] + (env.waterBp[i] + env.plkBp[i]) * (1 - 0.924)));
  /* An object vanishes smoothly: one with a marker melts in the water (water.frag), another shrinks while its image goes down to the threshold; in the air — while it is down to a pixel and a half */
  const fade = w => q => q.n === 0 ? 1 : 0.4 + 0.6 * smooth(1, 1.5, q[w].score);
  let rect = null, water = false;
  for (const { id, lo, hi, form, lamp } of items){
    let q = known.get(id);
    if (!q){ const w = () => ({ score: 1, share: 1, dist: 0, miss: 0 }); q = { n: 0, used: 0, rest: 0, back: false, down: w(), up: w(), direct: w() }; known.set(id, q); }
    q.used = sceneFrameNo;
    const seen = w => q.n === 0 || w.miss < SEE_MISS;
    const near = Math.max(Math.hypot(Math.max(lo[0] - eye[0], eye[0] - hi[0], 0), Math.max(lo[1] - eye[1], eye[1] - hi[1], 0), Math.max(lo[2] - eye[2], eye[2] - hi[2], 0)), 0.1);
    const size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), sticks = hi[1] > -wave, look = { direct: 0, refracted: 0, reflected: 0, fade: { direct: sticks ? 1 : fade('direct')(q), refracted: form ? 1 : fade('down')(q), reflected: fade('up')(q) } };
    /* directly: it may rise above a trough, or the camera is in the water */
    if (size / near > 1.5 * px && (sticks || (wet && near < F.range && seen(q.direct)))){
      const r = [9, 9, -9, -9];
      for (let k = 0; k < 8; k++){
        const x = k & 1 ? hi[0] : lo[0], y = k & 2 ? hi[1] : lo[1], z = k & 4 ? hi[2] : lo[2], w = VP[3] * x + VP[7] * y + VP[11] * z + VP[15];
        if (w < 0.05){ r[0] = r[1] = -1; r[2] = r[3] = 1; break; }   /* a corner beside or behind the camera: the whole screen */
        const a = (VP[0] * x + VP[4] * y + VP[8] * z + VP[12]) / w, b = (VP[1] * x + VP[5] * y + VP[9] * z + VP[13]) / w;
        r[0] = Math.min(r[0], a); r[1] = Math.min(r[1], b); r[2] = Math.max(r[2], a); r[3] = Math.max(r[3], b);
      }
      const c = [Math.max(r[0], -1), Math.max(r[1], -1), Math.min(r[2], 1), Math.min(r[3], 1)];
      if (c[0] < c[2] && c[1] < c[3]){
        look.direct = px * near / Math.sqrt(F.under ? Math.max(Math.exp(-cMin * near), 0.03) : 1);
        rect = rect ? [Math.min(rect[0], c[0]), Math.min(rect[1], c[1]), Math.max(rect[2], c[2]), Math.max(rect[3], c[3])] : c;
      }
    }
    /* Through and in the surface. A detail is worth drawing if it is larger than a pixel of the half-size picture on the way of the ray and than what the ripples blur, a quarter
       of their slope times the depth; the less light is left, the coarser */
    const under = lo[1] < wave, deep = Math.max(-hi[1], 0), high = Math.max(hi[1], 0);
    const shines = !!lamp && F.lamps.some(q => q.of === lamp);
    const way = (w, blur) => Math.max(2 * px * (w.dist || near), blur) / Math.sqrt(Math.min(Math.max(3 * w.share, 0.05), 1));
    if (!shines && seen(q.down) && ((dry && under) || (wet && sticks))) look.refracted = way(q.down, 0.25 * slope * deep);
    if (REFLECTED && !shines && seen(q.up) && (F.under ? under : sticks)) look.reflected = way(q.up, slope * (F.under ? deep : high));   /* the picture is of one side, that of the camera (scene/objpack.frag) */
    if (look.refracted > 0 || look.reflected > 0) water = true;
    looks.push(look); out.push(sticks);
  }
  if (sceneFrameNo % 64 === 0) for (const [id, q] of known) if (q.used < sceneFrameNo - 120) known.delete(id);
  return { looks, out, rect, water, reflected: REFLECTED === 1 };
}

/* Passes and parts. o: { color, depth } — picture of the objects for objects.frag; { colorA, depthA, colorB, depthB } — for the refracted and the reflected rays, by the cameras of
   objectViews; packed — target of four panels side by side, four 16-bit floats, for objectsPack, drawn before the frame; panel — size of a panel; plan — of objectsPlan */
function objectsUni(F){ const p = F.v.projection; return { ...F.uni, uF: F.v.Fw, uR: F.camR, uU: F.camU, uCam: F.v.eye, uObjQ: [p[10], p[14]] }; }
function objectsPack(F, o){
  return { name: 'pack', prog: progObjPack, state: { depthMask: false }, uni: { ...objectsUni(F), uWide: F.views.wide, uPanel: o.panel, ...F.fan, uSide: F.under ? -1 : 1 },
    tex: { uNodeP: nodeTex[0], uObjA: o.colorA, uDepA: o.depthA, uObjB: o.colorB, uDepB: o.depthB, uShaft: F.shaftTex, uMark: markFB.tex[0] } };
}
function objectsPart(F, o){   /* rects: the part of the frame it covers */
  return { name: 'objects', prog: progObjects, state: { depth: true }, uni: objectsUni(F), rects: [o.plan.rect],
    tex: { uObjC: o.color, uObjD: o.depth, uShaft: F.shaftTex, uWaterline: wlTex, uCloudTex: cloudTex, uNrm1: ocean.nrm1, uNrm2: ocean.nrm2, uNrm3: ocean.nrm3 } };
}
