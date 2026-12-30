/* Particles in the water near the camera: marine snow and plankton. A point has a fixed place in the water, in a cube of SNOW_BOX m that repeats:
   it is always the copy nearest to the camera, and it fades out before the edge of the cube, so nothing appears or jumps when the camera moves.
   Points after sea.snowN are plankton that is seen only by its flashes at night. */

const SNOW_BOX: f32 = 6.0; const BIO_BOX: f32 = 26.0;   /* the flashes of large plankton are seen farther than the particles: to 8–12 m */
/* Shift of the water by one of them at the height y ≤ 0: a copy of orbitShare (common/ocean/spectrum.js) */
fn orbitAt(o: vec4f, y: f32) -> vec3f {
  let a = exp(o.w * y); let b = exp(-o.w * max(sea.orbH + y, 0.5 * sea.orbH));
  return o.xyz * vec3f(a + b, a - b, a + b);
}
struct Speck { @builtin(position) at: vec4f, @location(0) way: vec2f, @location(1) rel: vec3f, @location(2) k: vec3f, @location(3) lamp: vec3f, }
@vertex fn vs(@builtin(vertex_index) corner: u32, @builtin(instance_index) id: u32) -> Speck {
  var a = hash22Q(vec2u(id * HK1, id * HK2 + 77u)); var b = hash22Q(vec2u(id * HK2 + 1234567u, id * HK1 + 991u));
  let fly = select(0.0, 1.0, f32(id) >= sea.snowN); let box = select(SNOW_BOX, BIO_BOX, fly > 0.5);
  /* the next flash of a point is another organism in another place */
  let T = 4.0 + 6.0 * a.y; let cyc = sea.time / T + b.y;
  if (fly > 0.5){
    let n = u32(i32(cyc)) * HK3;
    a = hash22Q(vec2u(id * HK1 + n, id * HK2 + 77u)); b = hash22Q(vec2u(id * HK2 + 1234567u, id * HK1 + n));
  }
  let sw = 0.004 * sin(sea.time * vec3f(0.5, 0.37, 0.43) + 6.2832 * vec3f(b.x, a.y, b.y) * 3.0);   /* slow wandering */
  var rel = (fract(vec3f(a, b.x) + (select(cam.snowO, cam.bioO, fly > 0.5)) + sw) - 0.5) * box;
  let far = length(rel) / box;   /* by the place before the shift: a point changes its copy of the cube where it is not seen */
  let y = min(cam.eye.y + rel.y, 0.0);
  rel += orbitAt(cam.orb1, y) + orbitAt(cam.orb2, y) - cam.sway;   /* every particle goes as the water at its own depth does */
  let dist = length(rel); let z = cam.depth - rel.y;
  let rad = 0.0004 + 0.0018 * b.y * b.y * b.y;                 /* radius 0.4–2.2 mm, most are small */
  let px = rad / (max(dist, 0.05) * sea.pixAng); var size = max(px, 0.9);
  let fade = smoothstep(0.15, 0.4, dist) * (1.0 - smoothstep(0.32, 0.48, far)) * smoothstep(0.02, 0.2, z);
  var fl = 0.0;
  if (fly > 0.5){
    /* Dim organisms and bright ones, up to 12 times apart; the bright flash longer, 0.1–0.6 s, all rise in 44 ms at most */
    var s = fract(cyc) * T; let big = pow(12.0, -b.y); let tau = mix(0.05, 0.25, sqrt(big));
    /* the shear of the waves is under the surface; deeper only rare flashes, from contact with other particles */
    if (hashQ(id * HK3, u32(i32(cyc)) + 5u) > 0.06 + 0.94 * exp(-max(z, 0.0) / sea.bioH)) { s = 1.0; }
    /* The light falls with the square of the distance, compressed by the power 0.45 as all the brightness of the night (common/scene/env.js): the brightest is full to 2.5 m and at 10 m 3.5 times weaker */
    fl = smoothstep(0.0, 0.2 * tau, s) * exp(-s / tau) * step(s, 0.6) * sea.flash * min(pow(6.0 * big / max(dist * dist, 0.01), 0.45), 1.0);
    size = 1.3 + 0.7 * big;
  }
  let vRel = rel;   /* place from the camera, m */
  /* cover; flash; brightness of the particle */
  let vK = vec3f(fade * (1.0 - fly) * min(px * px / (size * size), 1.0) * (0.35 + 0.5 * a.x), fade * min(fl, 1.0), 0.6 + 0.8 * a.y);
  /* a square of so many pixels around the point */
  let way = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0), vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0))[corner];
  if (fade <= 0.0 || (fly > 0.5 && fl < 0.01)) { return Speck(vec4f(2.0, 2.0, 2.0, 1.0), way, vRel, vK, vec3f(0.0)); }
  var lamp = vec3f(0.0);   /* the light of the lamps at the particle, with its share scattered to the eye: brighter against the lamp, by the law of the sun (snow.wgsl) */
  if (LAMPS && fly < 0.5){
    var l: vec3f;
    for (var i = 0; i < lampN(); i++) { let E = lampTo(i, cam.eye + rel, max(z, 1e-3), &l); let f = 0.5 + 0.5 * max(dot(rel / dist, l), 0.0); lamp += E * (0.6 + 2.2 * f * f * f * f); }
  }
  let p = cam.vp * vec4f(cam.eye + rel, 1.0);
  return Speck(vec4f(p.xy + way * 0.5 * min(2.0 * size + 1.0, 32.0) * sea.pxS * p.w, p.zw), way, vRel, vK, lamp);
}
