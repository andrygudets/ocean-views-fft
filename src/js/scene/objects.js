/* Solid objects of a host in the water. The host draws them (js/three/adapter.js), the shaders lay them into the frame. An object may be seen in three ways, each with a picture of its own:
     direct    — by the camera itself: scene/objects.frag, full size of the frame;
     refracted — through the surface: from the air — under the water, from the water — above it;
     reflected — in the surface: from the air — above the water, from the water — under it. The last two are found by the water shader (scene/water.frag).
   Whether an object is seen at all decides one pass on the graphics card, a pixel per object (scene/objsee.frag): its colour and size, the real water along the ray, the reflection, the chaos of the
   rays in the waves. The seen ones are drawn into two pictures, each as the water shows it, and marks at the nodes of the water tell where to look for them at all (scene/objpack.frag, mirror.frag). What to draw is known here 1–3 frames later, so a new object
   is drawn at once and dropped only after several answers without it: nothing flickers. */
const OBJ_MAX = 256, SEE_MISS = 4;
const boxData = new Float32Array(20 * OBJ_MAX), seeOut = new Float32Array(8 * OBJ_MAX);
let boxTex = null, seeFB = null, seeRead = null, markFB = null, markMesh = null, mirrorFB = null;
if (host.engine){   /* a page that draws alone has no such objects */
  boxTex = gpuData(5, OBJ_MAX);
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
const known = new Map();   /* by the id of an object: { n — answers, used — frame it was last asked for, down, up, direct: { score — times above the threshold, share — contrast, dist, miss } } */
let seeAsked = null;

/* The cameras of the two pictures, matrices column-major: the eye with a wider view, for a ray bent at the edge of the frame meets objects outside it (numpy: 1.1 times at 60 m above the
   water, 2.1 times at 0.7 m); and the same mirrored in the plane y = 0. bend — height of the eye above the plane at which the rays to the first picture are broken (common/bend.glsl), below 0 —
   the eye is in the water: the mean level, and near the surface a little beyond the eye, or it would be on the wrong side */
function objectViews(F){
  const { eye, Fw, Rt, Ut, th, asp, projection } = F.v, k = 1 + 1.3 / (1 + 0.25 * Math.abs(eye[1])), p = [...projection];
  p[0] /= k; p[5] /= k;
  const look = (e, r, u, f) => [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, e), -dot(u, e), dot(f, e), 1];
  const m = a => [a[0], -a[1], a[2]], a = look(eye, Rt, Ut, Fw), b = look(m(eye), m(Rt).map(q => -q), m(Ut), m(Fw));
  const y = eye[1], level = F.under ? Math.max(0, y + 0.5) : Math.min(0, y - 0.5);
  return { wide: [k * th * asp, k * th], projection: p, refracted: { view: a, VP: mul(p, a), eye, bend: y - level }, reflected: { view: b, VP: mul(p, b), eye: m(eye) } };
}

/* A coarse test before anything else, for objects and for branches of the scene tree: a box { lo, hi } in local coordinates — may it be seen by the wider camera, straight or mirrored? */
function objectNear(F, { lo, hi }){
  const { eye, Fw, Rt, Ut, th, asp } = F.v, V = F.views, tx = V.wide[0], ty = V.wide[1], kx = Math.hypot(1, tx), ky = Math.hypot(1, ty);
  const X = 0.5 * (lo[0] + hi[0]) - eye[0], Z = 0.5 * (lo[2] + hi[2]) - eye[2], c = 0.5 * (lo[1] + hi[1]);
  const R = 0.5 * Math.sqrt((hi[0] - lo[0]) ** 2 + (hi[1] - lo[1]) ** 2 + (hi[2] - lo[2]) ** 2);
  for (const s of [1, -1]){
    const Y = s * c - eye[1], f = X * Fw[0] + Y * Fw[1] + Z * Fw[2];
    if (f > -R && Math.abs(X * Rt[0] + Y * Rt[1] + Z * Rt[2]) < Math.max(f, 0) * tx + R * kx && Math.abs(X * Ut[0] + Y * Ut[1] + Z * Ut[2]) < Math.max(f, 0) * ty + R * ky) return true;
  }
  return false;
}

/* items — the objects that passed the coarse test: { id, lo, hi, glow — its own brightness, linear, if it glows; thin — its thickness, m, if it is a rope or a mast, color — share of light it reflects, white if not given; form — its measured
     shape, if known (js/three/solids.js): axis and half sizes along it and across, an oval seen from above, and fill, the share of its box that its silhouette fills; lamp — the lamp of the host whose lens it is:
     while it shines (F.lamps) the water itself mirrors it and lets it through (scene/water.frag, lampsOn), and the lens is only seen directly }. Asks for this frame, takes the newest answer and returns the plan:
     looks[i] — { direct, refracted, reflected }: 0 — not seen this way, else the size of the smallest detail worth drawing, m; fade — 0…1 for each way: its size to be drawn with;
     rect — the part of the screen seen directly, [x0, y0, x1, y1] from −1 to 1, or null; water — something is seen in or through the surface; reflected — the reflections are counted at all (REFLECTED);
     out[i] — the object may stick out of the water */
function objectsPlan(F, items){
  const { v, env, P } = F, { eye, VP, th, H } = v, wave = 0.75 * ocean.hs + 0.3, wet = F.under || F.nearSurf, dry = !F.under || F.nearSurf;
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
    });
    seeAsked = null;
  }
  /* the question of this frame */
  items.forEach((q, i) => {
    const k = known.get(q.id), was = k && k.n > 0 ? [k.down.score, k.up.score] : [0, 0];
    boxData.set([...q.lo, q.glow || 0, ...q.hi, q.thin || 0, ...(q.color || [1, 1, 1]), q.form ? q.form.fill : 1, ...(q.form ? [...q.form.axis, ...q.form.half] : [1, 0, 0, 0]), ...was, q.level ?? 0, 0], 20 * i);
  });
  gpuDataSet(boxTex, 5, OBJ_MAX, boxData);
  const uni = { ...F.fan, uCam: eye, uPixAng: 2 * th / H, uRipR: rippleRest(P) * P.rip * P.rip, uLostK: LOST_K, uLostVar: GPU.fv(ocean.lostVar), uBoxN: GPU.i(items.length) };
  gpuPass({ prog: progObjSee, target: seeFB, tex: { uBoxes: boxTex, uNodeP: nodeTex[0], uSkyMap: skyMapTex, ...wmRead, uAux1: ocean.aux1, uAux2: ocean.aux2, uPlume: ocean.plume },
    uni: { ...uni, ...lampUni(F, F.sources), ...whites(env), uKdT: env.kdT, uSun: env.sun, uSunB: env.sky.sunB, uSpark: P.glint * (1 - env.storm), uFloorC: FLOOR_ALB[env.floorKind] || [0, 0, 0], uTan: [th * v.asp, th], uBottom: env.bottom, uFloorY: 2 - env.floorDepth - env.floorDrop, uMist: env.mist,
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
    if (!mirrorFB) mirrorFB = gpuTarget([gpuTex(mipRGBAKey, { filter: 'nearest', size: [NODES_W, NODES_H], clamp: true })], NODES_W, NODES_H);
    gpuPass({ prog: progMirror, target: mirrorFB, viewport: [0, 0, F.fan.uGrid[0] + 1, F.fan.uGrid[1] + 1], tex: { uNodeP: nodeTex[0], uNodeS: nodeTex[3], uBoxes: boxTex, uSeen: seeFB.tex[0] },
      uni: { uCam: eye, uGrid: F.fan.uGrid, uFanG: F.fan.uFanG, uBoxN: GPU.i(items.length), uSide: F.under ? -1 : 1 } });
  }

  const looks = [], out = [], px = 2 * th / H, slope = Math.sqrt(0.003 + 0.00512 * Math.min(P.U, 14)), cMin = Math.min(...env.waterA.map((a, i) => a + env.plkA[i] + WATER_BW[i] + (env.waterBp[i] + env.plkBp[i]) * (1 - 0.924)));
  /* An object vanishes smoothly: one with a marker melts in the water (water.frag), another shrinks while its image goes down to the threshold; in the air — while it is down to a pixel and a half */
  const fade = w => q => q.n === 0 ? 1 : 0.4 + 0.6 * smooth(1, 1.5, q[w].score);
  let rect = null, water = false;
  for (const { id, lo, hi, form, lamp } of items){
    let q = known.get(id);
    if (!q){ const w = () => ({ score: 1, share: 1, dist: 0, miss: 0 }); q = { n: 0, used: 0, down: w(), up: w(), direct: w() }; known.set(id, q); }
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
