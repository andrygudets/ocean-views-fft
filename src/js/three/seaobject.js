/* A solid object in the water that may be made of parts, and the parts of parts: a tree. Each node:
     object — of three.js; the objects of its parts are inside it, as usual there;
     parts — nodes of the same kind. Only a node without parts is drawn, and each has a box of its own, so that a long or a hollow whole does not take more place than it fills: a few compact parts, not too many;
     physics — not needed for what stands still. update(node, world) moves the node and changes its shape, once a frame, before its parts do the same; world: { P — frame parameters, time, dt, s, eye — the camera,
       world coordinates, m }; stop(node), if given, — it was taken out of the water: next time it starts anew;
     thin — thickness of a rope or a mast, m: its box says nothing of it; glow — its own brightness, linear, if it gives light itself: then it is seen farther;
     color — [r, g, b] the share of light it reflects, linear: by default the brightest colour of its materials, white if they have textures. By these it is known where a part is seen at all.
   A mesh whose vertices change from frame to frame has userData.moves = true: its box is counted anew.
   sea.addObject(node) puts it into the water (js/three/adapter.js); node.object is added to the scene as usual */
class SeaObject {
  constructor({ object, parts = [], physics = null, thin = 0, glow = 0, color = null }){
    Object.assign(this, { object, parts, physics, thin, glow, color, on: true, box: null, level: 0 });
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
  /* Boxes of the whole tree, world coordinates; boxOf(object) — { lo, hi } or null. Hidden parts have none */
  measure(boxOf){
    if (!this.object.visible) return this.box = null;
    if (!this.parts.length) return this.box = boxOf(this.object);
    let b = null;
    for (const p of this.parts){
      const q = p.measure(boxOf);
      if (q) b = b ? { lo: b.lo.map((v, i) => Math.min(v, q.lo[i])), hi: b.hi.map((v, i) => Math.max(v, q.hi[i])) } : { lo: [...q.lo], hi: [...q.hi] };
    }
    return this.box = b;
  }
  /* The parts to draw that may be seen; near(box) — the coarse test: first of the whole, then of its parts */
  gather(near, out){
    if (!this.box || !near(this.box)) return;
    if (this.parts.length) for (const p of this.parts) p.gather(near, out);
    else out.push(this);
  }
}
