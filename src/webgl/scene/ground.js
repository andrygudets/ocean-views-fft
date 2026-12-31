/* The picture of what lies in the water, for an eye in the air: the floor and the objects of a host in one texture with one depth, drawn as they are seen through flat water (common/bend.glsl) by a camera with a wider view. In it is only the thing
   itself: its colour, light and shade as in the air, and 1 / distance (scene/objpack.frag). All that the water does — the loss of the light on the way down and back, plankton, silt, blur, the veins of light — is added by the shader of the
   water, by one law for the floor and for the things; it takes the point that its ray, turned by the waves, meets (objMeet, scene/watersurface.glsl).
   The objects that the engine of a host draws itself come into the same picture before them (webgl/three/adapter.js) */
/* Sides of the pictures, pixels. F.picture — their share of the frame, for the choice of the levels of detail (webgl/scene/objects.js) */
function pictureSize(F){
  F.picture = pictureShare(F.v.H);
  return pictureSides(F.v.W, F.v.H);
}
/* Not for an eye in the water, which sees the floor straight, nor while no water is in the frame (waterSeen, webgl/scene/render.js), nor in the wire mode */
const groundOn = F => !!F.uni.uBottom && !F.under && F.sees && !F.wire;
/* How deep under the troughs anything at all may be noticed at a distance aside of at least flat metres, by the same table as for the objects (sieveOf, webgl/scene/objects.js) */
function deepAt(flat){ let k = 0; while (k < SIEVE_N - 1 && flat * flat >= sieve.far[k]) k++; return sieve.deep[k]; }
/* The mesh of the floor for the picture. How far it goes, m: as far as anything at the highest places of the floor may be noticed, and as far as a lamp lights it; no farther than FL_RANGE. Each triangle has the height, m, under which nothing of it is noticed: there the
   shader counts only the mean colour (scene/floor.frag). In the wire mode the same triangles are drawn straight (floorPart, webgl/scene/render.js) */
function groundMesh(F){
  const { env, v } = F, { eye } = v, s = F.sieve || (F.sieve = sieveOf(F)), span = floorSpan(env), top = span[1] + 2, up = Math.max(eye[1] - span[1], 0), wide = F.views.wide;
  let k = 0;
  while (k < SIEVE_N - 1 && s.low - top <= sieve.deep[k + 1]) k++;
  let far = Math.hypot(k < SIEVE_N - 1 ? Math.sqrt(sieve.far[k]) : RAD_RMAX, up);
  for (const { at, range } of F.sources) if (at[1] - range < top) far = Math.max(far, Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]) + range);
  return floorFind(1, env, v, { range: Math.min(far, FL_RANGE), pix: 2 * wide[1] / pictureSides(v.W, v.H)[1], bend: F.views.refracted.bend, wide, deep: flat => s.low - deepAt(flat) });
}
/* The floor as a part of that picture; in the first frame, when there is none to draw, one pixel of it, to build the pipeline */
function groundPart(F){
  const { v, env } = F, { eye } = v, on = groundOn(F), V = F.views;
  if (!on && !F.warm) return null;
  const sand = floorSand(F.uni.uBottom && env.floor.look), mesh = on ? groundMesh(F) : floorWarm();
  return { name: 'ground', prog: progGround, state: { depth: true }, scissor: on ? null : WARM, draws: mesh ? [{ mesh }] : [],
    tex: { uWaves: ocean.waves, uFloorA: F.floorTex[0], uFloorB: F.floorTex[1], uNoiseT: noiseTex, ...sand.tex },
    uni: { ...F.uni, ...sand.uni, uVP: GPU.m4(V.refracted.VP), uCam: eye, uBendH: V.refracted.bend, uCoarse: throughCoarse, uWire: 0 } };
}
/* The pictures that the water looks into: a — for the refracted rays, b — for the reflected ones. Each is drawn into a target with a depth and made ready for the shaders with mips (objectsPack) */
let picturesFB = {};
function pictureDrop(k){ const q = picturesFB[k]; if (q){ gpuFree(q.to); gpuFree(q.pic); delete picturesFB[k]; } }
function pictureRoom(k, w, h){
  const q = picturesFB[k];
  if (q && q.to.w === w && q.to.h === h) return;
  pictureDrop(k);
  picturesFB[k] = { to: gpuTargetDepth(gpuTex('rgba16f', { filter: 'nearest', size: [w, h], clamp: true }), w, h), pic: gpuTarget([gpuTex(mipRGBAKey, { mips: true, size: [w, h], clamp: true })], w, h) };
}
/* What stands in the water and is not the water, once a frame after scenePrepare: what of it is seen (solidsPlan, webgl/scene/things.js), and room for its pictures. own — items of the objects that the engine of the host draws itself.
   F.pics — { picA, picB — null: nothing is mirrored, floor — the floor lies in the first of them, panel }, null — there is none */
function solidsPrepare(F, own){
  const [w, h] = pictureSize(F);
  solidsPlan(F, own);
  const floor = groundOn(F), through = floor || (!F.wire && seenBy(F, 'refracted')), mirrored = !F.wire && seenBy(F, 'reflected');
  F.pics = null;
  if (F.solids && F.rays.length && F.solids.calls.direct.length) F.solids.depth = nearRoom(F).depth;
  if (!through && !mirrored){ if (!F.env.bottom && !F.solids){ pictureDrop('a'); pictureDrop('b'); } return F; }
  pictureRoom('a', w, h);
  if (mirrored) pictureRoom('b', w, h);
  F.pics = { picA: picturesFB.a.pic.tex[0], picB: mirrored ? picturesFB.b.pic.tex[0] : null, floor, through, panel: [w, h] };
  return F;
}
/* The depth of the things alone, of the size of the frame: only while the water glows around a lamp, for the light behind a thing (scene/shaftcomp.frag) */
let nearFB = null;
function nearDrop(){ if (nearFB) gpuFree(nearFB); nearFB = null; }
function nearRoom({ v: { W, H } }){
  if (nearFB && (nearFB.w !== W || nearFB.h !== H)) nearDrop();
  return nearFB = nearFB || gpuTargetDepth(gpuTex('rgba8', { filter: 'nearest', size: [W, H], clamp: true }), W, H);
}
/* Draws the pictures. own — { a, b }: targets of the host (gpuTargetBound, webgl/engine/gpu.js) where it has drawn its own objects of this frame already */
function picturesDraw(F, own = {}){
  const { pics } = F, lamps = THINGS && lampsNear(F, lampFar);
  if (pics) for (const [k, way, seen] of [['a', 'refracted', pics.through], ['b', 'reflected', !!pics.picB]]){
    if (!seen) continue;
    const { to, pic } = picturesFB[k], target = own[k] || to;
    if (!own[k]) gpuClear(target, [0, 0, 0, 0], true);
    else if (F.lamps.length) hostLit(F, target, way);
    thingsDraw(F, way, target, { lamps });
    if (k === 'a' && pics.floor) for (const p of lampParts(F, groundPart(F))) if (p) gpuPass({ ...p, target });
    gpuPass({ ...objectsPack(F, { colorA: target.tex[0], depthA: target.depth, colorB: target.tex[0], depthB: target.depth, panel: pics.panel }, k === 'a' ? 0 : 1), target: pic });
    gpuMips(pic.tex[0]);
    thingsWarm(F, way, target);
  }
}
/* The true light of the lamps for the objects of the host in its picture (scene/hostlit.frag) */
function hostLit(F, target, way){
  const flat = gpuTarget([target.tex[0]], target.w, target.h);   /* the picture without its depth, which is read */
  gpuPass({ prog: progHostLit, target: flat, state: { blend: 'times', depthMask: false }, tex: { uDepA: target.depth },
    uni: { ...objectsUni(F), ...lampUni(F), uKdT: F.env.kdT, uWide: F.views.wide, uPanel: [target.w, target.h], uBendH: way === 'refracted' ? F.views.refracted.bend : 0 } });
  gpuFree({ fb: flat.fb, tex: [] });
}
/* The things and the floor into the frame, before the water: target — ours or that of a host. The nearest first: they hide the others, the floor after them */
function solidsDraw(F, target){
  const viewport = [0, 0, target.w, target.h], lamps = THINGS && !F.wire && lampsNear(F, lampFar);
  if (!F.wire) thingsDraw(F, 'direct', target, { lamps });
  for (const p of [...(F.warm && !(F.pics && F.pics.floor) ? lampParts(F, groundPart(F)) : []), ...lampParts(F, floorPart(F))]) if (p) gpuPass({ ...p, target, viewport });
  if (F.wire) thingsDraw(F, 'wire', target);   /* here the floor comes first: its triangles hide the foot of a rock */
  if (F.solids && F.solids.depth){ gpuClear(nearFB, [0, 0, 0, 0], true); thingsDraw(F, 'direct', nearFB, { VP: F.v.VP }); }
  else if (!F.lampsHeld) nearDrop();
  if (THINGS && !F.wire) thingsWarm(F, 'direct', target);
}
