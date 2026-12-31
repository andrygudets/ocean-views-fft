/* The floor. Two entries of vertices: vs — as it is seen in the water, vsBent — bent as by flat water (common/bend.wgsl), for the picture that the water looks into from the air; two of pixels, fs and fsBent, for the same.
   The triangles are found by scene/floorsplit.wgsl for each of the two views; there stand the heights of their corners */
@group(0) @binding(AUTO) var<storage, read> floorBits: array<Bit>;
@group(0) @binding(AUTO) var<storage, read> floorSeen: array<u32>;   /* which of them stay */
struct Ground { @invariant @builtin(position) at: vec4f, @location(0) world: vec3f, @location(1) bent: vec3f }
fn groundAt(v: u32) -> vec3f { let t = floorBits[floorSeen[v / 3u]]; var p = bitCorners(t.at); let q = p[v % 3u]; return vec3f(q.x, t.h[v % 3u], q.y); }
@vertex fn vs(@builtin(vertex_index) v: u32) -> Ground { let w = groundAt(v); return Ground(cam.vp * vec4f(w, 1.0), w, vec3f(0.0)); }
/* The wire mode (scene/wire.wgsl). The floor is drawn straight, by the triangles that this frame shows: those of the picture for the water for an eye in the air, else its own; the others fall out of the frame */
override WIRE_BENT: bool = false;
struct Wire { @builtin(position) at: vec4f, @location(0) q: vec3f, @location(1) world: vec3f }
@vertex fn vsWire(@builtin(vertex_index) v: u32) -> Wire {
  if (WIRE_BENT == (cam.isUnder > 0.5)) { return Wire(vec4f(0.0, 0.0, -1.0, 1.0), vec3f(0.0), vec3f(0.0)); }
  let w = groundAt(v); return Wire(cam.vp * vec4f(w, 1.0), CORNERS[v % 3u], w);
}
@fragment fn fsWire(q: Wire) -> @location(0) vec4f { let c = vec3f(0.62, 0.52, 0.33); return vec4f(toneOf(mix(c * 0.32 * wireFacet(q.world), c, wireShare(q.q))), 1.0); }
@vertex fn vsBent(@builtin(vertex_index) v: u32) -> Ground {
  let w = groundAt(v); let b = oceanBend(w - cam.eye, cam.bendH); let p = cam.vPa * vec4f(cam.eye + b, 1.0);
  return Ground(vec4f(p.x, -p.y, p.zw), w, b);   /* the lowest row first, as in every frame */
}
var<private> vWorld: vec3f;
var<private> frag: vec4f;
fn paint() {
  let dist = length(cam.eye - vWorld);
  var fw = length(fwidth(vWorld.xz));   /* take derivatives before any branches */
  gFloorX = dpdx(vWorld.xz); gFloorY = dpdy(vWorld.xz);
  var col: vec3f; let dir = normalize(vWorld - cam.eye);
  let wet = rayStartsUnder(dir);
  if (wet) { underInit(dist); }   /* first of all the density of the plankton on the way: it takes part in the losses */
  /* The pattern of the floor gives way to its mean colour only where the water has left 3 to 1 % of it, little by little: at a tenth, all at once, a dark patch turned into sand at a line. Before that a reduced
     computation, from 5 %. By the way in the water alone: how dark it is at that depth changes nothing in the contrast. Seen from the air the floor is under the water, which draws it itself */
  let cW = waterCt(0.5);
  let lost = min(cW.r, min(cW.g, cW.b)) * dist; let even = select(1.0, max(smoothstep(3.5, 4.6, lost), smoothstep(130.0, 160.0, dist)), wet);
  let LIT = LAMPS;   /* the light of a lamp on the floor is no pattern: at night it is seen where nothing is left of that, so it is counted to the end of the range */
  if (wet){ let coarse = min(exp(0.785 * waterBp(0.5).g * dist), 6.0); fw *= coarse; gFloorX *= coarse; gFloorY *= coarse; }   /* the water blurs the pattern (scene/softwide.wgsl): so much coarser it is read. The same numbers as in webgl/scene/soften.js */
  if (even >= 1.0 && !LIT) { col = floorColorFar(vWorld, sea.sun); } else {
    let f = floorAt(vWorld.xz, fw);   /* vertex height is interpolated: the exact one comes from the floor tile */
    col = floorColor(f, vWorld.xz, sea.sun, sea.time, fw, FLOOR_BLUR_K * dist, dist > 90.0 || lost > 3.0);
    if (even > 0.0) { col = mix(col, floorColorFar(vWorld, sea.sun), even); }
    if (LAMPS) { col += gFlAlb * lampsMatte(vec3f(vWorld.x, f.h, vWorld.z), gFlN, max(-f.h, 1e-3)) * 0.31831; }
  }
  if (wet) { col = underFog(col, dir, dist); }   /* the ray starts under water: water body instead of the haze */
  else { col = airFog(col, cam.eye, vWorld, dir, dist); }
  frag = vec4f(frameStep(tone(col), pixel.xy), 1.0);
}
/* First only where it is seen, together with the water and the things (scene/place.wgsl); then its light, at the very same depth */
@fragment fn fsPlace(q: Ground) -> @location(0) vec2u { return vec2u(0u); }
@fragment fn fs(q: Ground) -> @location(0) vec4f { pixel = q.at; vWorld = q.world; paint(); return frag; }
/* For the water: colour in the light of the air, without what the water takes and gives (scene/water.wgsl adds that by the same law for all that lies in it), and 1 / the way to it. From 150 m on it passes into the mean colour, which stands beyond the picture */
@fragment fn fsBent(q: Ground) -> @location(0) vec4f {
  pixel = q.at; vWorld = q.world; gPlain = true;
  let fw = length(fwidth(vWorld.xz)); let away = smoothstep(150.0, 400.0, length(cam.eye - vWorld));
  gFloorX = dpdx(vWorld.xz); gFloorY = dpdy(vWorld.xz);
  var col = floorColorFar(vWorld, sea.sun);
  if (away < 1.0) { col = mix(floorColor(floorAt(vWorld.xz, fw), vWorld.xz, sea.sun, sea.time, fw, 0.0, true), col, away); }
  /* the light of the lamps does not come from above: it is given as many times more as the water will take from it (scene/water.wgsl) */
  if (LAMPS) { let z = max(-vWorld.y, 1e-3); col += gFlAlb * lampsMatte(vWorld, gFlN, z) * 0.31831 * exp(min(sea.kdT * z, vec3f(12.0))); }
  return vec4f(col, 1.0 / max(length(q.bent), 1e-3));
}
