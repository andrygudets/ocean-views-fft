/* The buoy on an anchor for the page of WebGPU: its forms are those of buoy.js, its physics runs on the card (physics.wgsl), so it stands on the water of the very frame. The sunken one does not move and stays as it is.
   A leaf of the tree gets pose: { body, index, bones } — it stands in that pose of the body, or bends along so many of them (js/webgpu/objects/sea.js); a lamp gets pose: { body, index, at — in its axes } */
const buoyText = () => {
  const { N, R, DRAFT, HULL, AREA, EYE, MASS, SAIL, ROPE, EA, GIVE, RING, HAUL, GLIDE } = BuoyPhysics, f = v => Number.isInteger(v) ? v.toFixed(1) : String(v);
  const numbers = { R, DRAFT, HULL, AREA, EYE, MASS, SAIL, ROPE_R: ROPE.r, ROPE_LEN: ROPE.len, ROPE_AWAY: ROPE.away, ROPE_RHO: ROPE.rho, EA, GIVE, HAUL, GLIDE };
  return `const ROPE_N: i32 = ${N}; const ROPE_K: i32 = ${BuoyRope.K}; const RING: vec2f = vec2f(${RING.map(f)});\n` + Object.entries(numbers).map(([n, v]) => `const ${n}: f32 = ${f(v)};\n`).join('') + kit.shaders.PHYSICS;
};
function afloat(object, params){
  const { THREE, core } = kit, [tree] = object.trees, [hull, rope, anchor] = tree.parts, lens = hull.parts[2], { S, K } = BuoyRope, rings = BuoyPhysics.N * K, body = core.bodies(buoyText(), { states: 8 + 2 * (BuoyPhysics.N + 1), poses: 3 + rings + 1 });
  const lantern = new Lantern({ ...params, state: params.lantern }), L = rings / rope.parts.length;
  let glass = null;
  lens.object.traverse(o => { if (o.isMesh) glass = o.material; });
  object.free();   /* what the physics of the processor asks of the sea */
  for (const p of hull.parts) p.pose = { body, index: 1, bones: 1 };
  anchor.pose = { body, index: 2, bones: 1 };
  /* a piece of the rope: rings of S corners, each in the axes of its own pose */
  rope.parts.forEach((p, i) => {
    const g = p.object.geometry, at = g.attributes.position.array, n = g.attributes.normal.array, bone = new Float32Array((L + 1) * S);
    for (let k = 0; k < bone.length; k++){ const t = 2 * Math.PI * (k % S) / S; n.set([Math.cos(t), Math.sin(t), 0], 3 * k); at.set([BuoyPhysics.ROPE.r * Math.cos(t), BuoyPhysics.ROPE.r * Math.sin(t), 0], 3 * k); bone[k] = Math.floor(k / S); }
    g.setAttribute('bone', new THREE.BufferAttribute(bone, 1));
    p.object.userData.moves = false;
    p.pose = { body, index: 3 + i * L, bones: L + 1 };
  });
  tree.lamps = [lantern.lamp]; lens.lampOf = lantern.lamp;
  lantern.lamp.pose = { body, index: 0, at: [0, LENS_Y, 0] };
  const [x, z] = params.at, [state, reach] = object.rows;
  tree.physics = {
    update(node, { P, time, dt }){
      body.step({ home: params.at, P, dt });
      lantern.step(time, [x, LENS_Y, z]);   /* about where it is: enough to choose the lamps of a frame */
      lens.glow = glass.emissiveIntensity = LENS_GLOW * lantern.shine;
    },
    stop(){ body.stop(); lantern.lamp.power = 0; },
  };
  return { ...object, free(){ body.free(); }, rows: [
    { ...state, get: () => Lantern.STATES.indexOf(lantern.state), set(v){ lantern.state = Lantern.STATES[v]; } },
    { ...reach, get: () => lantern.lamp.reach, set(v){ lantern.lamp.reach = v; }, shown: () => lantern.state !== 'off' },
  ] };
}
create = (made => (params, id) => params.sunk ? made(params, id) : afloat(made(params, id), params))(create);
