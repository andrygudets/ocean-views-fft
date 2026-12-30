/* A solid object in the water that may be made of parts, and the parts of parts: a tree. Each node:
     object — of three.js; the objects of its parts are inside it, as usual there;
     parts — nodes of the same kind. Only a node without parts is drawn, and each has a box of its own, so that a long or a hollow whole does not take more place than it fills: a few compact parts, not too many;
     physics — not needed for what stands still. update(node, world) moves the node and changes its shape, once a frame, before its parts do the same; world: { P — frame parameters, time, dt, s, eye — the camera,
       world coordinates, m, light — the light of the frame, light() (webgl/api.js) }; stop(node), if given, — it was taken out of the water: next time it starts anew;
     thin — thickness of a rope or a mast, m: its box says nothing of it; glow — its own brightness, linear, if it gives light itself: then it is seen farther;
     color — [r, g, b] the share of light it reflects, linear, the same from all its sides: for a material without a color of its own, as a ShaderMaterial, which else counts as white. When not given, its sides are taken from
       pictures of it, once, when it may first be seen (webgl/three/cube.js); until the images of its textures have come it counts as the brightest colour of its materials, white if they have textures. By these it is known where
       a part is seen at all;
     lampOf — the lamp whose lens it is, null — of none: while that lamp shines, the glint of the lamp on the water stands for the image of the lens in it;
     lamps — the light it gives to what is around it: [{ at, color, power, peak, reach, on }], at — [x, y, z] in the axes of object, m; color — [r, g, b], linear; power — the irradiance at 1 m, in the units of
       light() (webgl/api.js): at d metres it is power/d²; peak — its power at full brightness, power when not given: by it, not by the moment of a flash, it is known what is seen in its light; reach — 0…1, 1 when not given: how far its light goes, 1 — while it adds 2/255 to the screen, 0 — it lights nothing around (common/scene/lamps.js); on — true
       when not given, false — it is switched off: at once, and nothing is counted for it. Plain numbers, no lights of three.js. physics may change them from frame to frame; power 0 — it is dark now, as
       between two flashes; one that flashes gives its peak. The list is live: a host may push a lamp into it or take one out at any time, also after addObject. A lamp is known by its object, which stays the same while its numbers change.
   A mesh whose vertices change from frame to frame has userData.moves = true: its box is counted anew.
   sea.addObject(node) puts it into the water (webgl/three/adapter.js); node.object is added to the scene as usual */
class SeaObject {
  constructor({ object, parts = [], physics = null, thin = 0, glow = 0, color = null, lampOf = null, lamps = [] }){
    Object.assign(this, { object, parts, physics, thin, glow, color, lampOf, lamps, on: true, box: null, bright: false, level: 0, cube: null, turn: null, sides: null });
    for (const p of parts) if (p.object.parent === null) object.add(p.object);
  }
  /* One step of it and of its parts; on — it is in the water at all */
  update(world, on = true){
    if (!on){
      if (this.on) this.each(n => { if (n.physics && n.physics.stop) n.physics.stop(n); });
      this.on = this.object.visible = false;
      return;
    }
    this.on = this.object.visible = true;
    this.step(world);
  }
  step(world){   /* the physics of the whole may hide a part */
    if (this.physics) this.physics.update(this, world);
    for (const p of this.parts) p.step(world);
  }
  each(f){ f(this); for (const p of this.parts) p.each(f); }
  /* Boxes of the whole tree, world coordinates; boxOf(object) — { lo, hi } or null. Hidden parts have none. bright — it or a part of it glows or is the lens of a lamp */
  measure(boxOf){
    if (!this.object.visible) return this.box = null;
    this.bright = this.glow > 0 || !!this.lampOf;
    if (!this.parts.length) return this.box = boxOf(this.object);
    let b = null;
    for (const p of this.parts){
      const q = p.measure(boxOf);
      if (q && p.bright) this.bright = true;
      if (q) b = b ? { lo: b.lo.map((v, i) => Math.min(v, q.lo[i])), hi: b.hi.map((v, i) => Math.max(v, q.hi[i])) } : { lo: [...q.lo], hi: [...q.hi] };
    }
    return this.box = b;
  }
  /* The parts to draw that may be seen; near(box, keep) — the coarse test (nearObject, webgl/api.js): first of the whole, then of its parts */
  gather(near, out){
    if (!this.box || !near(this.box, this.bright)) return;
    if (this.parts.length) for (const p of this.parts) p.gather(near, out);
    else out.push(this);
  }
}
