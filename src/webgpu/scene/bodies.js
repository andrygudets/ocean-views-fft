/* Bodies that the card moves by the waves of the very frame, as a buoy: their physics is a compute shader of the module, their state stays on the card. What a shader gets and gives is written in webgpu/shaders/common/bodies.wgsl; besides that it has its state,
   array<vec4f>, all zeros at first, the waves (waterHeightAt) and the ground (floorHc). Of these numbers nothing comes back to JavaScript */
const BODY = gpuStruct('Body', { home: 'vec2f', current: 'vec2f', dt: 'f32', rho: 'f32', air: 'f32', gravity: 'f32', depth: 'f32', first: 'u32', born: 'u32' });
const bodies = new Set(), bodyPrograms = new Map(), POSE_BYTES = 48, AFLOAT_BYTES = 944;   /* of Pose and Afloat in the shaders */
let poseRoom = 64, bodyBorn = 0;
gpuThings.poses = gpuBuffer('poses', POSE_BYTES * poseRoom, 'storage from');
/* A body. text — its shader with the entry main; states — how many vec4f it remembers; poses — how many it writes; hull — null or its shape, sections from below (common/objects/hull.js): its shader reads there how much of it is under the water (hullWet), and the water around it, where its line stands on it (afloat; webgpu/shaders/common/hull.wgsl, webgpu/scene/flow.js); wake — what its waves are like, only what differs from WAKE_USUAL there. step({ home: [x, z] in the world, P, dt }) — once a frame while it is in the water; stop() — it is taken out: next time it begins
   anew; first — number of its first pose */
function bodyNew(text, { states, poses, hull = null, wake = {} }){
  if (!bodyPrograms.has(text)){ bodyPrograms.set(text, gpuCompute('a body', NUMBERS + NOISE + SCENE + CUBIC + BREAKFIELD + WATERHEIGHT + BODIES + HULLS + text)); gpuBuilt(); }
  /* the first free row of poses */
  const taken = [...bodies].sort((a, b) => a.first - b.first);
  let first = 0;
  for (const b of taken){ if (b.first - first >= poses) break; first = b.first + b.poses; }
  while (first + poses > poseRoom) poseRoom *= 2;
  if (POSE_BYTES * poseRoom > gpuThings.poses.bytes){ gpuDrop(gpuThings.poses); gpuThings.poses = gpuBuffer('poses', POSE_BYTES * poseRoom, 'storage from'); }
  const shape = hull && hullOf(hull);
  const b = { first, poses, wake: { ...WAKE_USUAL, ...wake }, prog: bodyPrograms.get(text), now: null, born: 0, state: gpuBuffer('state of a body', 16 * states, 'storage'), numbers: gpuParams(BODY, 'body'),
    hull: shape && gpuBuffer('hull', shape.numbers, 'storage'), widest: shape && shape.widest, above: shape && shape.above, afloat: shape && gpuBuffer('afloat', AFLOAT_BYTES, 'storage'),
    step(now){ if (!b.born) b.born = ++bodyBorn; b.now = now; },
    stop(){ b.born = 0; b.now = null; },
    free(){ bodies.delete(b); gpuDrop(b.state); gpuDrop(b.numbers); if (shape){ gpuDrop(b.hull); gpuDrop(b.afloat); } } };
  bodies.add(b);
  return b;
}
/* Right after the camera: the bodies take their steps, each with a hull finds the line of the water on it, then the lamps find their places on them */
const progAfloat = gpuCompute('line of the water', NUMBERS + CUBIC + BREAKFIELD + WATERHEIGHT + BODIES + HULLS, 'mainLine');
const progLampPlace = gpuCompute('lamps, places', NUMBERS + CUBIC + BREAKFIELD + WATERHEIGHT + BODIES + LAMPS_NOW + LAMPPLACE_CS), lampsNow = gpuBuffer('lamps', 2 * 16 * 3 * LAMPS_MAX, 'storage uniform');
gpuThings.lampsNow = lampsNow;
function bodiesRun(P){
  const steps = [];
  for (const b of bodies) if (b.now && b.prog.pipeline){
    const { home: [x, z], dt } = b.now;
    b.numbers.set({ home: [x - world.ox, z - world.oz], current: P.current, dt, rho: P.rho, air: AIR_RHO, gravity: G, depth: P.depth, first: b.first, born: b.born });
    steps.push({ prog: b.prog, bind: { body: b.numbers, state: b.state, posesOut: gpuThings.poses, hullShape: b.hull }, size: [1, 1, 1] });
    if (b.hull) steps.push({ prog: progAfloat, bind: { hullBody: b.numbers, hullShape: b.hull, hullPoses: gpuThings.poses, afloatOut: b.afloat }, size: [1, 1, 1] });
  }
  gpuRun('bodies and lamps', [...steps, { prog: progLampPlace, bind: { lampsOut: lampsNow }, size: [1, 1, 1] }]);
}
