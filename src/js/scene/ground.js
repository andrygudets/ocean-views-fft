/* The picture of what lies in the water, for an eye in the air: the floor and the objects of a host in one texture with one depth, drawn as they are seen through flat water (common/bend.glsl) by a camera with a wider view. In it is only the thing
   itself: its colour, light and shade as in the air, and 1 / distance (scene/objpack.frag). All that the water does — the loss of the light on the way down and back, plankton, silt, blur, the veins of light — is added by the shader of the
   water, by one law for the floor and for the things; it takes the point that its ray, turned by the waves, meets (objMeet, scene/watersurface.glsl).
   A page that draws alone makes the picture itself (groundDraw); a host with an engine draws groundPart into its own picture, with its objects (js/three/adapter.js) */
const GROUND_STEP = 128;   /* the sides of the picture are multiples of it: whole blocks of the memory of a card, for 4 and for 8 bytes a pixel */
/* Sides of the pictures, pixels, by those of the frame: a share of them, rounded up. In a large window the waves tear the image more finely than the eye tells, and the picture may be coarse; in a small one every pixel of it is seen: 0.3 from 1620 pixels
   of the height on, 0.5 up to 800, even between them (by eye). F.picture — the share, for the choice of the levels of detail (js/scene/objects.js) */
function pictureSize(F){
  F.picture = 0.5 - 0.2 * Math.min(Math.max((F.v.H - 800) / 820, 0), 1);
  return [F.v.W, F.v.H].map(n => Math.max(Math.ceil(F.picture * n / GROUND_STEP), 1) * GROUND_STEP);
}
/* Not for an eye in the water, which sees the floor straight, nor while no water is in the frame (waterSeen, js/scene/render.js), nor in the wire mode */
const groundOn = F => !!F.uni.uBottom && !F.under && F.sees && !F.wire;
/* How deep under the troughs anything at all may be noticed at a distance aside of at least flat metres, by the same table as for the objects (sieveOf, js/scene/objects.js) */
function deepAt(flat){ let k = 0; while (k < SIEVE_N - 1 && flat * flat >= sieve.far[k]) k++; return sieve.deep[k]; }
/* The pieces of the floor for the picture. How far they are drawn, m: as far as anything at the highest places of the floor may be noticed, and as far as a lamp lights it; no farther than FL_RANGE_DRY. A floor with a map has banks and deeps in one
   piece: so each has uDeep too, the height, m, under which nothing of it is noticed, and there the shader counts only the mean colour (scene/floor.frag) */
function groundPieces(F){
  const { env, v } = F, { eye } = v, s = F.sieve || (F.sieve = sieveOf(F)), span = floorSpan(env), top = span[1] + 2, up = Math.max(eye[1] - span[1], 0), [tx, ty] = F.views.wide;
  let k = 0;
  while (k < SIEVE_N - 1 && s.low - top <= sieve.deep[k + 1]) k++;
  let far = Math.hypot(k < SIEVE_N - 1 ? Math.sqrt(sieve.far[k]) : RAD_RMAX, up);
  for (const { at, range } of F.sources) if (at[1] - range < top) far = Math.max(far, Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]) + range);
  const list = floorPieces({ ...v, th: ty, asp: tx / ty }, env.floor.look, span, Math.min(far, FL_RANGE_DRY), F.views.refracted.bend);
  for (const q of list) q.uni.uDeep = s.low - deepAt(Math.sqrt(Math.max(q.d * q.d - up * up, 0)));
  return list;
}
/* The floor as a part of that picture; in the first frame, when there is none to draw, one pixel of it, to build the pipeline */
function groundPart(F){
  const { v, env } = F, { eye } = v, on = groundOn(F), V = F.views;
  if (!on && !F.warm) return null;
  const sand = floorSand(F.uni.uBottom && env.floor.look);
  return { name: 'ground', prog: progGround, state: { depth: true }, scissor: on ? null : WARM,
    draws: on ? groundPieces(F) : [{ mesh: floorKit({ heads: false })[0][0], uni: { uPiece: [eye[0], eye[2]], uDeep: -1e4 } }],
    tex: { uWaves: ocean.waves, uFloorA: F.floorTex[0], uFloorB: F.floorTex[1], uNoiseT: noiseTex, ...sand.tex },
    uni: { ...F.uni, ...sand.uni, uVP: GPU.m4(V.refracted.VP), uCam: eye, uBendH: V.refracted.bend, uCoarse: throughCoarse, uWire: 0 } };
}
let groundFB = null, groundPic = null;
function groundDrop(){ if (groundFB){ gpuFree(groundFB); gpuFree(groundPic); } groundFB = groundPic = null; }
/* The whole picture, for a page without a host: { picA, panel } or null */
function groundDraw(F){
  if (!groundOn(F)){ if (!F.uni.uBottom) groundDrop(); return null; }
  const [w, h] = pictureSize(F);
  if (!groundFB || groundFB.w !== w || groundFB.h !== h){
    groundDrop();
    groundFB = gpuTargetDepth(gpuTex('rgba16f', { filter: 'nearest', size: [w, h], clamp: true }), w, h);
    groundPic = gpuTarget([gpuTex(mipRGBAKey, { mips: true, size: [w, h], clamp: true })], w, h);
  }
  gpuClear(groundFB, [0, 0, 0, 0], true);
  gpuPass({ ...groundPart(F), target: groundFB });
  gpuPass({ ...objectsPack(F, { colorA: groundFB.tex[0], depthA: groundFB.depth, panel: [w, h] }, 0), target: groundPic });
  gpuMips(groundPic.tex[0]);
  return { picA: groundPic.tex[0], panel: [w, h] };
}
