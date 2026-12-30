/* The outlines of far things in the water, for a camera in it: the light scattered forward by the particles is spread around its place (common/soft.glsl). Four passes, after all that is solid, the surface and the body of the water, and before
   the spray and the particles, which float before the lens: how much is scattered in a pixel; that light at a quarter of the width and height with its mips; the same spread; laid over the frame. About 10 MB at 2880×1620, only under water.
   Nothing behind a solid thing is mixed into it, only what is seen beside it, and only what the water has scattered as well: a far rock gets soft edges and stays solid, a near one stays sharp and gives nothing to the far one */
const SOFT = { share: program('soft: share', SKY_VS, SOFTSHARE_FS), small: program('soft: small', SKY_VS, SOFTSMALL_FS), wide: program('soft: wide', SKY_VS, SOFTWIDE_FS), lay: program('soft: lay', SKY_VS, SOFTLAY_FS) };
const SOFT_STEPS = ['share', 'small', 'wide', 'lay'], SOFT_LATE = ['spray', 'snow', 'rays'];   /* SOFT_LATE — parts of the frame that come after it */
function softOn(F){ return F.wet || F.warm; }
/* Contrast that the water leaves of a fine detail, 30 periods in a radian, about 2°: exp(−softRate·s) after s metres, by the law of scene/softwide.frag. By it far things are drawn with fewer triangles (webgl/scene/objects.js) and with coarser textures (webgl/api.js,
   scene/floor.frag: change the number together). 1/m by the water at the camera; 0 — the camera is in the air */
const SOFT_FINE = 0.785, SOFT_COARSE = 6;   /* SOFT_COARSE — so many times coarser at most: a margin, by eye */
let softRate = 0;
function softStep(env, wet){ softRate = wet ? SOFT_FINE * (env.waterBp[1] + env.plkBp[1]) : 0; }
const softCoarse = s => Math.min(Math.exp(softRate * s), SOFT_COARSE);
const softSize = (step, W, H) => step === 'share' ? [W, H] : [Math.ceil(W / 4), Math.ceil(H / 4)];
/* One step as a part of the frame. t — textures: frame and depth of the frame, share, small, wide — of the steps before */
function softPart(F, step, t){
  const q = F.VP === F.v.VP ? F.v.projection : withFar(F.v.projection, F.v.projection[14] / (F.v.projection[10] - 1), F.range);   /* that of the depth of this frame */
  const see = { ...objectsUni(F), uObjQ: [q[10], q[14]], uSoftTop: -troughs() }, line = { uWaterline: wlTex, uShaft: F.shaftTex, uFloorA: F.floorTex[0] };
  return { name: 'soft', prog: SOFT[step], state: step === 'lay' ? { blend: 'premul', depthMask: false } : { depthMask: false },
    ...{ share: { tex: { uDepthT: t.depth, ...line }, uni: see }, small: { tex: { uFrame: t.frame, uDepthT: t.depth, ...line }, uni: see },
         wide: { tex: { uSmall: t.small, uDepthT: t.depth, ...line }, uni: { ...see, uTexels: F.v.H / (8 * F.v.th) } }, lay: { tex: { uShare: t.share, uWide: t.wide }, uni: {} } }[step] };
}
/* By our own means, into the target of the frame */
let softFB = null;
function softDrop(){ if (softFB) for (const k in softFB) if (softFB[k].fb) gpuFree(softFB[k]); softFB = null; }
function softDraw(F, target){
  const { W, H } = F.v;
  if (softFB && (softFB.W !== W || softFB.H !== H)) softDrop();
  if (!softFB){
    const [w, h] = softSize('small', W, H), of = (key, o) => gpuTarget([gpuTex(key, { clamp: true, ...o })], ...o.size);
    softFB = { W, H, share: of('r8', { size: [W, H] }), small: of(mipRGBAKey, { size: [w, h], mips: true }), wide: of(mipRGBAKey, { size: [w, h] }) };
    softFB.flat = gpuTarget([target.tex[0]], W, H); softFB.flat.tex = [];   /* the frame without its depth */
  }
  const t = { frame: target.tex[0], depth: target.depth, share: softFB.share.tex[0], small: softFB.small.tex[0], wide: softFB.wide.tex[0] };
  for (const step of SOFT_STEPS){
    gpuPass({ ...softPart(F, step, t), target: step === 'lay' ? softFB.flat : softFB[step] });
    if (step === 'small') gpuMips(t.small);
  }
}
