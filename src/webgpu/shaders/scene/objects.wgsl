/* The things of a host: vertices, light and what the air and the water do to them. One light for all, the same as for the sea: the sun or the moon, the sky above, the water below, the lamps; a matte body with a dull shine (GGX, 4 % straight on).
   What a material has of its own stands in the chunk before this one (ownMove, ownLook): scene/objplain.wgsl, or a file of the module (src/objects/<name>/).
   A vertex takes 9 words: place, 3 numbers; normal, snorm8x4; colour and roughness, unorm16x4; four numbers for the motion, unorm8x4; four for the skin, snorm16x4 */
struct Thing { m0: vec4f, m1: vec4f, m2: vec4f, lo: vec3f, shape: u32, hi: vec3f, base: u32, form: vec4f, glow: vec3f, thin: f32, size: f32, born: u32, flags: u32, pose: u32, }
struct ListAt { first: u32, }
@group(0) @binding(AUTO) var<uniform> list: ListAt;
@group(0) @binding(AUTO) var<uniform> bases: Bases;
@group(0) @binding(AUTO) var<storage, read> corners: array<u32>;
@group(0) @binding(AUTO) var<storage, read> things: array<Thing>;
@group(0) @binding(AUTO) var<storage, read> lists: array<vec4u>;
@group(0) @binding(AUTO) var<storage, read> poses: array<Pose>;   /* of the bodies that the card moves; a thing in one of them, t.pose from 1 on, has in place of the motion of each vertex the number of its pose from there on */
struct Corner { @invariant @builtin(position) at: vec4f, @location(0) world: vec3f, @location(1) normal: vec3f, @location(2) colour: vec4f, @location(3) skin: vec4f, @location(4) own: vec3f, @location(5) bent: vec3f, @location(6) @interpolate(flat) glow: vec3f, @location(7) @interpolate(flat) share: vec2f, }
fn cornerAt(v: u32, i: u32) -> Corner {
  let e = lists[list.first + i]; let t = things[e.x]; let base = bases.at[t.base].xyz; let o = 9u * v; let part = unpack2x16snorm(e.y); var c: Corner;
  let p = vec3f(bitcast<f32>(corners[o]), bitcast<f32>(corners[o + 1u]), bitcast<f32>(corners[o + 2u])); let n = unpack4x8snorm(corners[o + 3u]).xyz;
  var w = vec3f(dot(t.m0, vec4f(p, 1.0)), dot(t.m1, vec4f(p, 1.0)), dot(t.m2, vec4f(p, 1.0)));
  c.colour = vec4f(unpack2x16unorm(corners[o + 4u]), unpack2x16unorm(corners[o + 5u])); c.skin = vec4f(unpack2x16snorm(corners[o + 7u]), unpack2x16snorm(corners[o + 8u]));
  if (t.pose > 0u){
    let q = poses[t.pose - 1u + corners[o + 6u]]; let n1 = vec3f(dot(t.m0.xyz, n), dot(t.m1.xyz, n), dot(t.m2.xyz, n));
    c.world = posePoint(q, w); c.normal = poseTurn(q, n1); c.own = n; c.glow = t.glow; c.share = vec2f(part.x, bitcast<f32>(e.z));
    return c;
  }
  w = ownMove(w, unpack4x8unorm(corners[o + 6u]), vec3f(t.m0.w, t.m1.w, t.m2.w), length(vec3f(t.m0.x, t.m1.x, t.m2.x)), base);
  let foot = vec3f(0.5 * (t.lo.x + t.hi.x), t.lo.y, 0.5 * (t.lo.z + t.hi.z));
  c.world = foot + part.y * (w - foot) + base; c.normal = vec3f(dot(t.m0.xyz, n), dot(t.m1.xyz, n), dot(t.m2.xyz, n)); c.own = n; c.glow = t.glow; c.share = vec2f(part.x, bitcast<f32>(e.z));
  return c;
}
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Corner { var c = cornerAt(v, i); c.at = cam.vp * vec4f(c.world, 1.0); return c; }
/* In the wire mode (scene/wire.wgsl) the numbers of the corners are read by the shader. Straight, at the level of detail that this frame shows: of what lies in the water, for an eye in the air, that of the picture for the water; one that is seen straight as well is drawn once.
   While one level gives way to another the new one is drawn */
@group(0) @binding(AUTO) var<storage, read> tri: array<u32>;
override WIRE_BENT: bool = false;
struct Wire { @builtin(position) at: vec4f, @location(0) q: vec3f, @location(1) world: vec3f, @location(2) colour: vec3f }
@vertex fn vsWire(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Wire {
  let c = cornerAt(tri[v], i); let t = things[lists[list.first + i].x]; let twice = WIRE_BENT && (cam.isUnder > 0.5 || (t.pose == 0u && t.hi.y + bases.at[t.base].y > c.share.y - 0.25));
  if (twice || c.share.x < 0.0) { return Wire(vec4f(0.0, 0.0, -1.0, 1.0), vec3f(0.0), vec3f(0.0), vec3f(0.0)); }
  return Wire(cam.vp * vec4f(c.world, 1.0), CORNERS[v % 3u], c.world, c.colour.rgb + c.glow);
}
@fragment fn fsWire(q: Wire) -> @location(0) vec4f {
  let m = max(q.colour.r, max(q.colour.g, max(q.colour.b, 0.02))); let c = mix(vec3f(0.85), pow(q.colour / m, vec3f(0.45)), 0.75);   /* its own tint, all as light as each other */
  return vec4f(toneOf(mix(c * 0.4 * wireFacet(q.world), c * 0.9, wireShare(q.q))), 1.0);
}
/* For the pictures that the water looks into, the lowest row first: refracted, bent as by flat water, and reflected, by the mirrored camera */
@vertex fn vsBent(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Corner {
  var c = cornerAt(v, i); c.bent = oceanBend(c.world - cam.eye, cam.bendH); let p = cam.vPa * vec4f(cam.eye + c.bent, 1.0); c.at = vec4f(p.x, -p.y, p.zw); return c;
}
@vertex fn vsMirror(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Corner {
  var c = cornerAt(v, i); c.bent = c.world - cam.eyeB; let p = cam.vPb * vec4f(c.world, 1.0); c.at = vec4f(p.x, -p.y, p.zw); return c;
}
fn shareSeen(q: Corner) {   /* one level gives way to another by the points of the picture */
  let point = fract(52.9829189 * fract(dot(q.at.xy, vec2f(0.06711056, 0.00583715)))); let s = q.share.x;
  if (select(point >= s, point < -s, s < 0.0)) { discard; }
}
fn shine(rough: f32, n: vec3f, l: vec3f, v: vec3f) -> f32 {
  let nl = max(dot(n, l), 0.0); let nv = max(dot(n, v), 1e-3); let h = normalize(l + v); let nh = max(dot(n, h), 0.0); let a = max(rough * rough, 2e-3); let a2 = a * a; let k = nh * nh * (a2 - 1.0) + 1.0; let f = 1.0 - max(dot(v, h), 0.0);
  return (0.04 + 0.96 * f * f * f * f * f) * a2 / (3.1416 * k * k) * 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2) + 1e-6);
}
fn dayOn(o: Own, v: vec3f) -> vec3f {
  let E = sea.sunB * max(dot(o.normal, sea.sun), 0.0);
  return o.colour * 0.31831 * (E + mix(sea.litWater, sea.litSky, 0.5 + 0.5 * o.normal.y)) + E * shine(o.rough, o.normal, sea.sun, v);
}
fn lampsOnThing(o: Own, p: vec3f, v: vec3f, z: f32) -> vec3f {
  var c = vec3f(0.0); var l: vec3f;
  for (var i = 0; i < lampN(); i++){
    let near = distance(lampP(i).xyz, p); let E = lampTo(i, p, z, &l) * min(near * near / 0.01, 1.0) * max(dot(o.normal, l), 0.0);
    c += E * (o.colour * 0.31831 + shine(o.rough, o.normal, l, v));
  }
  return c;
}
/* First only where it is seen, together with the water and the floor (scene/place.wgsl); then its light, at the very same depth. The look is asked for its gaps: a material may leave pixels out (discard in ownLook) */
@fragment fn fsPlace(q: Corner) -> @location(0) vec2u { pixel = q.at; shareSeen(q); _ = ownLook(q, cam.eye - q.world, 1.0); return vec2u(0u); }
@fragment fn fs(q: Corner) -> @location(0) vec4f {
  pixel = q.at; let to = cam.eye - q.world; let dist = length(to); let d = -to / dist; let wet = rayStartsUnder(d);
  if (wet) { underInit(dist); }
  let o = ownLook(q, to, 1.0); shareSeen(q);
  let deep = max(cam.depth - d.y * dist, 0.0); var col = dayOn(o, -d);
  if (wet) { col = underLit(col, q.world, deep, FLOOR_BLUR_K * dist, 1.0); }
  col += o.glow; if (LAMPS) { col += lampsOnThing(o, q.world, -d, select(min(-q.world.y, -1e-3), max(deep, 1e-3), wet)); }
  if (wet) { col = underFog(col, d, dist); } else { col = airFog(col, cam.eye, q.world, d, dist); }
  return vec4f(frameStep(tone(col), pixel.xy), 1.0);
}
/* Where a thing is seen in the frame: drawn once more at the very same depth */
@fragment fn fsMask(q: Corner) -> @location(0) vec4f { return vec4f(1.0); }
/* The colour in the light of the air: the water takes from it, by one law for all that lies in it, what is lost down there (scene/water.wgsl). The light of the lamps and the own light do not come from above: they are given as many times more */
fn forWater(q: Corner, underneath: bool) -> vec4f {
  let to = -q.bent; let dist = max(length(to), 1e-3); let z = q.share.y - q.world.y; let o = ownLook(q, to, 1.0); shareSeen(q);
  if (select(z > 0.25, z < -0.25, underneath)) { discard; }   /* only what stands on that side of the water */
  var more = o.glow; if (LAMPS) { more += lampsOnThing(o, q.world, normalize(cam.eye - q.world), select(min(z, -1e-3), max(z, 1e-3), underneath)); }
  return vec4f(dayOn(o, to / dist) + more * select(vec3f(1.0), exp(min(sea.kdT * max(z, 0.0), vec3f(12.0))), underneath), 1.0 / dist);
}
@fragment fn fsBent(q: Corner) -> @location(0) vec4f { pixel = q.at; return forWater(q, cam.isUnder < 0.5); }
@fragment fn fsMirror(q: Corner) -> @location(0) vec4f { pixel = q.at; return forWater(q, cam.isUnder > 0.5); }
