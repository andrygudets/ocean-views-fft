/* Which things of a host stand in the view, how fine each of them is drawn, and the lists for the calls that draw them: straight, for the refracted rays of the water and for the reflected ones. Everything is judged on the card in the frame it is drawn in.
   First by the frame and by the size in pixels. Then the rule of the eye: how many times the image of the thing is above the threshold, through the surface or straight in the water; below 1 it is not drawn. A thing that reaches out of the water is judged by its size only.
     contrast — by how much the sides of the object that the eye sees, each in the light it is drawn in (sideLight, common/scene/frame.js) and in that of the lamps of the host, differ from what is behind it there, after the real water
       along the ray (scene/watermap.wgsl), by the law of the picture; over all the light that comes from that place: the reflected sky, the water, the haze, the flying spray;
     smear — the slopes finer than the image spread an image of size W over S, S² = W² + 2π·smear², and it pales as many times as its area grows;
     blur — the particles of the water scatter a part of the light of the object to aside, and the smaller it is and the longer the way in the water, the less of its contrast is left (imageKeep). So do they in the picture
       (scene/watersurface.wgsl, softOf; webgl/scene/soften.js);
     threshold — that of the eye, by luminance or as another tint (common/noticed.wgsl), for a small spot of S pixels 1 + (SPOT/S)² times higher: the smaller, the stronger it must be. A chaos of rays so raises the smallest size
       that is seen;
     variegation — waves of the size of the spot change the brightness of the water by themselves, and a spot weaker than maskAt times that is lost among them: a large one is seen on motley water, a small one is not.
   The sea is taken flat here with the mean reflection of its waves; where exactly the rays meet the object is found by the nodes */
struct Thing { m0: vec4f, m1: vec4f, m2: vec4f, lo: vec3f, shape: u32, hi: vec3f, base: u32, form: vec4f, glow: vec3f, thin: f32, size: f32, born: u32, flags: u32, pose: u32, }
struct Shape { side: array<vec4f, 6>, err: array<vec4f, 2>, first: u32, levels: u32, list: u32, cap: u32, }
struct Look { way: array<vec4f, 3>, level: vec4i, }   /* for each picture: times above the threshold, way of the light, m, the smallest detail that is noticed, m, −1 — not known, how far the change of the level is, 0…1; level now + 256 · (the one before + 1); w — born of the thing it is about */
struct Sieve { n: u32, meshes: u32, lists: u32, marks: u32, dt: f32, dot2: f32, }   /* places for things; meshes; places in the lists of one picture; places for marks; step of time, s; m a pixel of the picture takes a metre away */
@group(0) @binding(AUTO) var<uniform> sieve: Sieve;
@group(0) @binding(AUTO) var<uniform> bases: Bases;
@group(0) @binding(AUTO) var<storage, read> things: array<Thing>;
@group(0) @binding(AUTO) var<storage, read> shapes: array<Shape>;
@group(0) @binding(AUTO) var<storage, read> poses: array<Pose>;
@group(0) @binding(AUTO) var<storage, read_write> looksOut: array<Look>;
@group(0) @binding(AUTO) var<storage, read_write> listsOut: array<vec4u>;
@group(0) @binding(AUTO) var<storage, read_write> calls: array<atomic<u32>>;
@group(0) @binding(AUTO) var<storage, read_write> marksOut: array<vec4f>;
var<private> gThing: Thing;
var<private> gFine: bool = false;
/* Place of the node of the water nearest to at, 0…1 over the mesh, and the height of the ground under it */
fn nodeAt(at: vec2f) -> vec4f { let q = vec2u(at * cam.grid + 0.5); return nodes[5u * (q.y * u32(cam.nodesW) + q.x)]; }
const SPOT: f32 = 3.0;                      /* by eye */
/* A spot must differ from the water around it as many times more than the water itself does, by the distance: near the camera the eye follows a rock and finds it early, far away it is one of many specks.
   On frames without the threshold rocks at 1.25 changed a pixel by 13 of 255, less than the ripples beside them; from 2.5 they are plain */
fn maskAt(way: f32) -> f32 { return mix(0.4, 2.0, smoothstep(30.0, 250.0, way)); }
const STEP: f32 = 0.1;                      /* the waves rock the estimate: it goes to the new value by this share per answer, or what is near the threshold would blink */

fn lostAt(side: f32) -> f32 {
  let lm = clamp(log2(max(side * sea.lostK, 1e-4) / 0.05), 0.0, 15.0);
  let li = i32(lm);
  return mix(lostVar(li), lostVar(min(li + 1, 15)), lm - f32(li));
}
/* Share of the contrast of a detail of D metres that s metres of water leave: a copy of imageKeep of common/lighting.wgsl, change them together */
fn imageKeep(b: f32, s: f32, D: f32) -> f32 {
  let t = max(b * s, 1e-6); let sharp = exp(-t); let th = min(atan2(0.5 * D, s) * sqrt(3.0 / max(t, 1.0)), 3.14159265);
  return sharp + (1.0 - sharp) / (1.0 + pow(0.06 / th, 0.9));
}
fn most(a: vec3f) -> f32 { return max(a.r, max(a.g, a.b)); }
fn schlick(c: f32) -> f32 { let f = 1.0 - clamp(c, 0.0, 1.0); return 0.02 + 0.98 * f * f * f * f * f; }
fn rough(c: f32, sig: f32) -> f32 { return 0.02 + 0.98 * pow(1.0 - clamp(c, 0.0, 1.0), 5.0 * exp(-2.69 * sig)) / (1.0 + 22.7 * sig * sqrt(sig)); }   /* as in water.wgsl */
/* Half of the length of an object along the horizontal direction u */
fn halfAlong(u: vec2f, H: vec2f, form: vec4f) -> f32 { return select(dot(abs(u), H), length(vec2f(dot(u, form.xy) * form.z, (u.y * form.x - u.x * form.y) * form.w)), form.z > 0.0); }
/* w — size of the image, b — smear on each axis, thin — thickness of a thin object: all in pixels. Returns the sides of the spot and what is left of the contrast in it; 0 — thinner than a pixel */
fn spotOf(w: vec2f, b: vec2f, thin: f32) -> vec3f {
  if (thin > 0.0){
    let m = min(b.x, b.y); let t = max(sqrt(thin * thin + 6.2832 * m * m), 1.0);
    return vec3f(t, max(w.x, w.y), thin / t);
  }
  if (min(w.x, w.y) < 1.0) { return vec3f(max(w, vec2f(0.01)), 0.0); }
  let S = sqrt(w * w + 6.2832 * b * b);
  return vec3f(S, w.x * w.y / (S.x * S.y));
}
/* Times above the threshold, by luminance or as another tint, whichever is more: x — by how much the spot differs from what is behind it, there — all the light of that place, q — of spotOf, v — variegation of the water at the size
   of the spot, times maskAt; all of them brightness on the way to the screen, by colours */
fn judge(x0: vec3f, there: vec3f, q: vec3f, v: vec3f) -> f32 {
  var x = x0;
  let small = 1.0 + SPOT * SPOT / (q.x * q.y);
  let t = small * vec3f(tintOver(there.r), tintOver(there.g), tintOver(there.b));
  x *= q.z;
  return max(dot(LUMA, x) / length(vec2f(small * leastOver(dot(LUMA, there)), dot(LUMA, v))), most(x / sqrt(t * t + v * v)));
}
/* The three sides of object i that are seen along v, the unit direction from it to the eye: lit — their brightness in the air, own — their colours, part — the share of each in the picture; fill — the share of its box that
   the object fills */
struct Sides { lit: mat3x3f, own: mat3x3f, part: vec3f, fill: f32, }
fn sidesOf(v: vec3f) -> Sides {
  var o: Sides;
  o.part = v * v; o.fill = 0.0;
  let m = array<vec4f, 3>(gThing.m0, gThing.m1, gThing.m2); let far = vec3f(length(vec3f(m[0].x, m[1].x, m[2].x)), length(vec3f(m[0].y, m[1].y, m[2].y)), length(vec3f(m[0].z, m[1].z, m[2].z)));
  for (var k = 0; k < 3; k++){   /* the sides of the world from the sides of the thing, by how much each of its axes looks there */
    let s = select(1.0, -1.0, v[k] < 0.0); let a = s * m[k].xyz / max(far, vec3f(1e-9)); var q = vec4f(0.0);
    for (var n = 0; n < 3; n++) { q += a[n] * a[n] * shapes[gThing.shape].side[2 * n + select(0, 1, a[n] < 0.0)]; }
    o.own[k] = q.rgb; o.lit[k] = q.rgb * sea.sideL[2 * k + select(0, 1, s < 0.0)].rgb; o.fill += o.part[k] * q.a;
  }
  return o;
}
/* By how much they differ from the brightness behind them, by colours. Each side by itself: a light top on light sand does not hide a dark flank. fade — what is left of the light of the day there, lamp — brightness of a white
   surface in the light of the lamps, glow — its own */
fn unlike(o: Sides, fade: vec3f, lamp: vec3f, glow: f32, behind: vec3f) -> vec3f {
  var x = vec3f(0.0);
  for (var k = 0; k < 3; k++) { x += o.part[k] * abs(o.lit[k] * fade + o.own[k] * lamp + glow - behind); }
  return x;
}
/* The smallest detail of an object that is still noticed, m: by it the host draws the object coarser (webgl/scene/objects.js). The same judge as for the whole of it, so all that hides the object hides its details too: the light at its depth and of the
   lamps, the water with all that floats in it, the reflection, the glints, the foam, the spray and the haze. x — by how much a large detail would differ from what is around it, there — all the light of that place, v — variegation of the water,
   pixel — m that a pixel takes on the object, b — smear on each axis, pixels, wet — way in the water, m, shrunk — size of the image of a metre there for the blur of the water, size — of the object, m. None is noticed — the size itself */
const INNER: f32 = 0.35; const EDGE_PART: f32 = 1.0;   /* by how much its parts differ among themselves, a share of its brightness; the share of its difference from what is behind it that a bump of its outline has: all of it, a coarse outline against bright water is seen as
   far as the object itself. The first by frames where one rock was drawn coarser */
fn innerOf(o: Sides, fade: vec3f, lamp: vec3f) -> vec3f { var x = vec3f(0.0); for (var k = 0; k < 3; k++) { x += o.part[k] * (o.lit[k] * fade + o.own[k] * lamp); } return x; }
fn detailOf(x: vec3f, there: vec3f, v: vec3f, pixel: f32, b: vec2f, wet: f32, shrunk: f32, size: f32) -> f32 {
  var lo = log2(pixel); var hi = log2(max(size, 1.01 * pixel));
  for (var i = 0; i < 8; i++){
    let m = select(0.5 * (lo + hi), hi, i == 0); let D = exp2(m);
    let seen = judge(select(x, x * imageKeep(sea.seen[2].x, wet, D * shrunk), wet > 0.0), there, spotOf(vec2f(max(D / pixel, 1.0)), b, 0.0), v) >= 1.0;
    if (i == 0){ if (!seen) { return size; } } else if (seen) { hi = m; } else { lo = m; }
  }
  return exp2(hi);
}
/* Slope variance of all the waves shorter than l, m: those of the FFT and the ripples, 1.5–40 cm, equal per octave */
fn slopesBelow(l: f32) -> f32 { return lostAt(0.5 * l / sea.lostK) + sea.ripR * clamp(log2(max(l, 1e-3) / 0.015) / 4.74, 0.0, 1.0); }
/* Glint of the sun on water whose mean slope is m and whose finer slopes have the variance a: the same lobe as in watersurface.wgsl. w — density of the slopes that shine, Gaussian, for the sparkles */
fn glintAt(V: vec3f, m: vec2f, a0: f32) -> vec4f {
  var a = a0;
  if (sea.sun.y <= 0.0) { return vec4f(0.0); }
  let N = normalize(vec3f(-m.x, 1.0, -m.y)); let h = normalize(V + sea.sun); let x = cross(N, h);
  a = min(a + 0.0005, 0.5);
  let s2 = dot(x, x); let g = a / (a * (1.0 - s2) + s2); let nl = max(dot(N, sea.sun), 1e-3); let nv = max(dot(N, V), 1e-3);
  return vec4f(sea.sunB * schlick(dot(h, V)) * g * g / (3.1416 * a) * nl * 0.5 / (nl * sqrt(nv * nv * (1.0 - a) + a) + nv * sqrt(nl * nl * (1.0 - a) + a)), exp(-s2 / (max(1.0 - s2, 1e-4) * a)) / (3.1416 * a));
}
/* Brightness of the water where it is tilted by m: the sky and the sun in it and the water below */
fn tilted(V: vec3f, m: vec2f, a: f32, below: vec3f) -> vec3f {
  let u = normalize(V.xz + 1e-5);
  let e = asin(clamp(V.y, 0.0, 1.0)) - dot(m, u); let f = rough(sin(max(e, 0.02)), sqrt(0.5 * a)); let r = sin(clamp(e - dot(m, u), 0.03, 1.5708));
  return f * skyAt(vec3f(-u.x * sqrt(1.0 - r * r), r, -u.y * sqrt(1.0 - r * r))).rgb + (1.0 - f) * below + glintAt(V, m, a).rgb;
}
/* Variegation of the water at E in the eye of one who looks for a spot of q pixels: how much the brightness of such a spot differs from that of the water around it, by colours; way — from the eye, m.
     waves — only those about as long as the spot: the shorter ones are averaged in it, over the longer ones it is seen as over a slope. They tilt the mirror of the sky and the path of the sun. Weights — of the
       difference of two Gaussians, the spot and twice as wide, squared, for the lengths 1.4, 2.8, 5.7 and 11 of its size;
     sparkles — their number in the spot is random, as in glintCount of watersurface.wgsl;
     patches — foam, bubbles, particles and plankton of the map of the water: the place against the ring around it */
fn variegation(V: vec3f, E: vec3f, way: f32, q: vec2f, below: vec3f, here: WaterHere) -> vec3f {
  let px = way * sea.pixAng / sqrt(max(V.y, 0.02)); let D = px * sqrt(q.x * q.y); var a = slopesBelow(D); let all = a; var v = 0.0;
  const G = vec4f(0.042, 0.218, 0.053, 0.005);
  for (var k = 0; k < 4; k++){ let b = slopesBelow(D * exp2(f32(k + 1))); v += G[k] * (b - a); a = b; }
  let m = sqrt(0.5 * v);
  let u = normalize(V.xz + 1e-5) * m; let n = vec2f(-u.y, u.x);
  let p = 0.5 * (tilted(V, u, all, below) - tilted(V, -u, all, below)); let s = 0.5 * (glintAt(V, n, all).rgb - glintAt(V, -n, all).rgb); var r = vec3f(0.0);
  let fine = slopesBelow(2.0 * sea.lostK * way * sea.pixAng / max(V.y, 0.02)); let oct = max(log2(2.2 * px / 0.017), 1.0);   /* what a pixel does not show */
  if (sea.spark > 0.0){
    let g = glintAt(V, vec2f(0.0), fine);
    let lam = 2.4 * g.w * fine / oct;
    if (lam > 1e-3 && lam < 50.0) { r = g.rgb * sea.spark * fine / (fine + 0.0005) / oct * sqrt(0.225 / (lam * q.x * q.y)); }
  }
  var ring = vec3f(0.0); var hid = 0.0;
  for (var k = 0; k < 4; k++){
    let w = waterAtFan(fanOf(E.xz + 1.5 * D * vec2f(select(-1.0, 1.0, k < 2), select(-1.0, 1.0, (k & 1) == 0))));
    ring += 0.25 * w.body; hid += 0.25 * w.hidden;
  }
  let w = (1.0 - schlick(V.y)) * abs(ring - here.body) + abs(hid - here.hidden) * 0.6 * sea.whiteA;
  return sqrt(p * p + s * s + r * r + w * w);
}
/* The same for an object in the water seen from the air, where the angle at which the ray meets the surface decides. V — unit direction to the eye, E — the place on the surface, s0, s — the way in the air and in the water, m, ci, ct — cosines of
   the ray to the vertical there, below, here — of the light of the water there, e — what the air leaves.
     size — across a detail takes the angle D / way; up and down the refraction squeezes it: J — m of the ground for a radian of the tilt of the view;
     smear — not only by the waves that a pixel hides: all those shorter than the detail, D · s0 / way on the surface, twice for the half that rises, tear its image. A tilt of the surface turns the ray the more, the lower the view;
     variegation — the detail is lost among the ripples, the glints and the patches of its size, as the whole object is.
   Checked by a model with real rays through waves and by frames where one rock was drawn coarser */
fn detailAir(x: vec3f, there: vec3f, V: vec3f, E: vec3f, s0: f32, s: f32, ci: f32, ct: f32, size: f32, below: vec3f, here: WaterHere, e: f32) -> f32 {
  let tot = s0 + s; let J = s0 / ci + s * ci / (1.33 * ct * ct * ct); let pixel = tot * sea.pixAng; var lo = log2(pixel); var hi = log2(max(size, 1.01 * pixel));
  let turn = vec2f(abs(ct - 0.75 * ci) / tot, abs(1.0 - 0.75 * ci / ct) / (ct * J)) * s / sea.pixAng;
  for (var i = 0; i < 8; i++){
    let m = select(0.5 * (lo + hi), hi, i == 0); let D = exp2(m);
    let w = vec2f(D / tot, D / (ct * J)) / sea.pixAng; let b = sqrt(0.5 * slopesBelow(2.0 * s0 * max(D / tot, sea.pixAng / ci))) * turn; let S = max(sqrt(w * w + 6.2832 * b * b), vec2f(1.0));
    let seen = judge(x * imageKeep(sea.seen[2].x, s, D), there, vec3f(S, w.x * w.y / (S.x * S.y)), variegation(V, E, s0, S, below, here) * e * maskAt(s0)) >= 1.0;
    if (i == 0){ if (!seen) { return size; } } else if (seen) { hi = m; } else { lo = m; }
  }
  return exp2(hi);
}
/* Where on the surface the ray between heights h and d on its two sides, L apart, turns: n — ratio of the sines, first to second */
fn turnAt(h: f32, d: f32, L: f32, n: f32) -> f32 {
  var a = 0.0; var b = L;
  for (var i = 0; i < 14; i++){
    let m = 0.5 * (a + b);
    if (m / sqrt(m * m + h * h) > n * (L - m) / sqrt((L - m) * (L - m) + d * d)) { b = m; } else { a = m; }
  }
  return 0.5 * (a + b);
}
/* Is a place of the surface in the frame, with a margin m in shares of its half? */
fn inFrame(p: vec3f, m: f32) -> bool {
  let q = cam.vp * vec4f(p, 1.0);
  return q.w > 0.0 && max(abs(q.x), abs(q.y)) < (1.15 + m) * q.w;
}
/* Light of the lamps on an object: brightness of a white matte surface in it. The lamps are here at their full power, also those dark now (F.sources, common/scene/lamps.js): a flash must not switch objects on and off.
   lo, hi — the box of the object, y0 — height of the water, wet — the object is looked for in the water: only the part of the box on that side counts. The light is taken at its middle, in a long box — at the point
   of its axis nearest to the lamp; a lamp inside the object lights it as from its surface */
fn lampsUpon(lo0: vec3f, hi0: vec3f, y0: f32, wet: bool) -> vec3f {
  var lo = lo0; var hi = hi0;
  if (wet) { hi.y = min(hi.y, y0); } else { lo.y = max(lo.y, y0); }
  lo.y = min(lo.y, hi.y);
  let C = 0.5 * (lo + hi); var H = 0.5 * (hi - lo); var E = vec3f(0.0); var l: vec3f;
  let least = min(H.x, min(H.y, H.z)); let r = max(least, 0.01);
  H = max(H - (H.x + H.y + H.z - least - max(H.x, max(H.y, H.z))), vec3f(0.0));   /* less the middle one of the three sizes: only a long box has something left */
  for (var i = 0; i < lampN(); i++){
    let p = clamp(lampP(i).xyz, C - H, C + H); let v = lampP(i).xyz - p;
    E += lampTo(i, p, select(min(y0 - p.y, -1e-3), max(y0 - p.y, 1e-3), wet), &l) * min(max(dot(v, v), 1e-4) / (r * r), 1.0);
  }
  return E * 0.31831;
}
/* under — the camera is in the water; down — through the surface, else in it. Returns times above the threshold, way, the smallest detail that is noticed, size of the image */
fn through(lo: vec3f, hi: vec3f, glow: f32, thin: f32, form: vec4f, under: bool, down: bool) -> vec4f {
  let C = 0.5 * (lo + hi); let H = 0.5 * (hi - lo);
  let to = clamp(cam.eye.xz, lo.xz, hi.xz) - cam.eye.xz;
  let L = max(length(to), 0.05);
  let u = select(normalize(C.xz - cam.eye.xz + 1e-3), to / L, length(to) > 0.05);
  let wet = under != down;                    /* the object looked for is in the water */
  var y0 = 0.0; var x = 0.0; var h = 1.0; var d = 1.0; var yF = sea.floorY;
  let n = vec2i(cam.grid);
  for (var k = 0; k < 2; k++){                 /* the second time — with the height of the wave where the ray meets it */
    if (select((hi.y < y0 + 0.05), (lo.y > y0 - 0.05), wet)) { return vec4f(0.0); }
    h = max(abs(cam.eye.y - y0), 0.2);
    d = select(max(0.5 * (max(lo.y, y0) + hi.y) - y0, 0.05), max(y0 - min(hi.y, y0), 0.05), wet);
    if (down) { x = turnAt(h, d, L, select(1.33, 0.75, under)); } else { x = L * h / (h + d); }
    let at = fanOf(cam.eye.xz + u * x);
    if (k == 0 && all((at > vec2f(0.0))) && all((at < vec2f(1.0)))){
      let o = nodeAt(at);
      y0 = clamp(o.y, -0.5 * h, 0.5 * h);
      if (sea.floorMapH.w > 0.5) { yF = o.w; }
    }
  }
  let E = vec3f(cam.eye.x + u.x * x, y0, cam.eye.z + u.y * x);
  let s0 = sqrt(h * h + x * x); let s = sqrt(d * d + (L - x) * (L - x)); let ci = h / s0; let ct = d / s;
  let w0 = waterAtFan(fanOf(E.xz)); let w1 = waterAtFan(fanOf(cam.eye.xz + to));
  let c = select(0.5 * (w0.up + (select(w0.up, w1.low, wet))), min(0.5 * (w0.up + w1.low), sea.loss), under); let kd = 0.5 * (w0.light + w1.light); let body = w0.body;
  let o = sidesOf(vec3f(-u.x * (L - x), select(-d, d, wet), -u.y * (L - x)) / s);   /* the ray leaves the object toward the surface */
  /* size of the image and its smear, pixels */
  let tot = s0 + s; let lat = 2.0 * halfAlong(vec2f(-u.y, u.x), H.xz, form); let lon = 2.0 * halfAlong(u, H.xz, form); let hgt = hi.y - lo.y; let tan1 = sqrt(max(1.0 - ct * ct, 0.0)) / max(ct, 0.05);
  let cut = max(lat, lon); let sig = sqrt(0.5 * (sea.ripR + lostAt(cut))); let all = sqrt(0.5 * (sea.ripR + lostAt(1e4)));   /* waves longer than the object move its image, they do not tear it */
  let nr = select(0.75, 1.33, under); let turn = select(2.0, min(abs(1.0 - nr * ci / max(ct, 0.05)), 4.0), down); let side = select(2.0 * ci, abs(ct - nr * ci), down); let b1 = sig * turn * s; let b2 = sig * side * s;
  let w = vec2f(lat / tot, select((lon * ct + hgt * sqrt(max(1.0 - ct * ct, 0.0))) / tot, (lon + hgt * min(tan1, 1.2)) * ci / s0, down && !under)) / sea.pixAng;
  let b = vec2f(b2 / tot, b1 * (select(1.0 / tot, ci / (max(ct, 0.05) * s0), down && !under))) / sea.pixAng;
  if (s0 > cut && !inFrame(E, (max(w.x, w.y) + 3.0 * max(b.x, b.y)) * sea.pixAng / sea.th)) { return vec4f(0.0); }
  let q = spotOf(w * sqrt(o.fill), b, thin / (tot * sea.pixAng)); var mask = vec3f(0.0);
  /* light */
  let dir = vec3f(u.x * sqrt(1.0 - ci * ci), 0.0, u.y * sqrt(1.0 - ci * ci)); let lamp = lampsUpon(lo, hi, y0, wet); var veil: vec3f; var bg: vec3f; var diff: vec3f; var in3: vec3f;
  let V = vec3f(-dir.x, ci, -dir.z); var below = body;
  var F: f32; var e0 = 1.0;
  if (!under){
    var e = exp(-s0 * (sea.haze + 0.005 * sea.mist * (1.0 - exp(-h / 4.0)) * 4.0 / h));
    if (sea.sprayOn > 0.5) { e *= sprayLeft(heightsT, cam.eye, E, sea.hs); }   /* the flying plumes before the water, as in scene/nodes.wgsl */
    let sky = skyAt(normalize(dir + vec3f(0.0, ci + all, 0.0))).rgb;
    F = rough(ci, all);
    veil = skyAt(vec3f(u.x, 0.0, u.y)).rgb * (1.0 - e);
    let sun = glintAt(V, vec2f(0.0), 2.0 * all * all).rgb * pathDense(s0 * sea.pixAng / sqrt(max(ci, 0.02)));
    e0 = e;
    if (down){
      /* behind the object — the water farther along the ray and the floor */
      let rest = select(1e3, max(y0 - d - yF, 0.0) / max(ct, 0.05), sea.bottom > 0.5);
      var k = c + kd * ct; let lit = exp(-kd * d); let t = exp(-k * rest); let behind = body * (1.0 - t) + (select(vec3f(0.0), sea.floorMean * sea.whiteW / 1.7689, sea.bottom > 0.5)) * t;
      diff = unlike(o, lit, lamp, glow, 1.7689 * behind * lit) / 1.7689 * exp(-c * s) * (1.0 - F) * (1.0 - w0.hidden) * e;
      in3 = innerOf(o, lit, lamp) / 1.7689 * exp(-c * s) * (1.0 - F) * (1.0 - w0.hidden) * e;
      below = behind * exp(-k * s) + body * (1.0 - exp(-k * s));
    } else {
      diff = unlike(o, vec3f(1.0), lamp, glow, sky) * F * (1.0 - w0.hidden) * e;
      in3 = innerOf(o, vec3f(1.0), lamp) * F * (1.0 - w0.hidden) * e;
    }
    bg = (F * sky + sun + (1.0 - F) * below) * e + veil;
    mask = variegation(V, E, s0, q.xy, below, w0) * e * maskAt(s0);
  } else {
    let in1 = 1.7689 * body; var e = exp(-c * s0);
    let sa = 1.33 * sqrt(max(1.0 - ci * ci, 0.0));
    if (down) { F = schlick(ct); } else { F = select(schlick(sqrt(1.0 - sa * sa)), 1.0, sa >= 1.0); }
    var sky: vec3f; if (F >= 1.0) { sky = in1; } else { sky = 1.7689 * skyAt(normalize(dir + vec3f(0.0, select(sqrt(max(1.0 - sa * sa, 0.0)) + 0.01, ct, down), 0.0))).rgb; }
    if (down){ diff = 1.7689 * unlike(o, vec3f(1.0), lamp, glow, sky / 1.7689) * (1.0 - F) * (1.0 - w0.hidden) * e; in3 = 1.7689 * innerOf(o, vec3f(1.0), lamp) * (1.0 - F) * (1.0 - w0.hidden) * e; } else { let lit = exp(-kd * d); in3 = innerOf(o, lit, lamp) * F * exp(-c * s) * e; diff = unlike(o, lit, lamp, glow, in1 * lit) * F * exp(-c * s) * e; }
    bg = ((1.0 - F) * sky + F * in1) * e + in1 * (1.0 - e);
  }
  /* the blur of the water between the object and the surface or the eye */
  let inWater = select(select(0.0, s, wet), (select(tot, s0, down)), under);
  var fine = -1.0;
  if (gFine && down && !under) { fine = detailAir(INNER * in3 + EDGE_PART * diff, max(bg, vec3f(1e-7)), V, E, s0, s, ci, max(ct, 0.05), length(hi - lo), below, w0, e0); } else if (gFine && under && !down) { fine = length(hi - lo); }   /* the reflection in the surface from below is torn by the waves: always the coarsest (webgl/scene/objects.js) */
  else if (gFine){   /* from the water and in the surface only the slopes that a pixel of the surface hides are a smear */
    let spot = 2.0 * s0 * sea.pixAng / max(ci, 0.05); let sigF = sqrt(0.5 * (lostAt(spot) + sea.ripR * smoothstep(0.01, 0.3, spot)));
    fine = detailOf(INNER * in3 + EDGE_PART * diff, max(bg, vec3f(1e-7)), vec3f(0.0), tot * sea.pixAng, b * sigF / max(sig, 1e-4), inWater, select(1.0, inWater / tot, under), length(hi - lo));
  }
  if (inWater > 0.0) { diff *= imageKeep(sea.seen[2].x, inWater, select(min(lat, lon * ct + hgt * sqrt(max(1.0 - ct * ct, 0.0))) * (select(1.0, inWater / tot, under)), thin, thin > 0.0)); }
  bg = max(bg, vec3f(1e-7));
  return vec4f(judge(diff, bg, q, mask), tot, fine, sqrt(q.x * q.y));
}
/* The object straight through the water, against the water behind it and against the mean floor right behind it, whichever it differs from more */
fn direct(lo: vec3f, hi: vec3f, glow: f32, thin: f32) -> vec2f {   /* times above the threshold; the smallest detail */
  let p = clamp(cam.eye, lo, hi); let H = hi - lo; var v = cam.eye - 0.5 * (lo + hi);
  let s = max(distance(p, cam.eye), 0.1); var yF = sea.floorY;
  v /= max(length(v), 1e-3);
  let at = fanOf(p.xz);
  let w0 = waterAtFan(at);
  if (sea.floorMapH.w > 0.5 && all((at > vec2f(0.0))) && all((at < vec2f(1.0)))) { yF = nodeAt(at).w; }
  let o = sidesOf(v);
  let lit = exp(-w0.light * max(-p.y, 0.0)); let lamp = lampsUpon(lo, hi, 0.0, true); let e = exp(-min(w0.low, sea.loss) * s) * imageKeep(sea.seen[2].x, s, select(min(max(H.x, H.z), max(H.y, 0.5 * min(H.x, H.z))), thin, thin > 0.0));   /* the picture hazes it by the mean water, with the plankton along the ray (underFog): where the water of the place is clearer, by that */
  let water = 1.7689 * w0.body * lit * mix(sea.ahead, vec3f(1.0), clamp(v.y, 0.0, 1.0));   /* the brighter the nearer the ray is to the horizon */
  let q = spotOf(vec2f(max(H.x, H.z), max(H.y, 0.5 * min(H.x, H.z))) * sqrt(o.fill) / (s * sea.pixAng), vec2f(0.0), thin / (s * sea.pixAng));
  let a = judge(unlike(o, lit, lamp, glow, water) * e, max(water, vec3f(1e-7)), q, vec3f(0.0));
  let left = exp(-min(w0.low, sea.loss) * s); let in3 = innerOf(o, lit, lamp) * left;
  var fine: f32; if (!gFine) { fine = -1.0; } else { fine = detailOf(INNER * in3 + EDGE_PART * unlike(o, lit, lamp, glow, water) * left, max(in3 + water * (1.0 - left), vec3f(1e-7)), vec3f(0.0), s * sea.pixAng, vec2f(0.0), s, 1.0, length(H)); }
  if (sea.bottom < 0.5) { return vec2f(a, fine); }
  let ground = sea.floorMean * sea.whiteW * exp(-w0.light * max(-yF, 0.0));
  return vec2f(max(a, judge(unlike(o, lit, lamp, glow, ground) * e, max(ground * e + water * (1.0 - e), vec3f(1e-7)), q, vec3f(0.0))), fine);
}

/* Is a ball at c from the eye in the view: k — how much wider than the frame it is */
fn ballSeen(c: vec3f, r: f32, k: f32) -> bool {
  let f = dot(c, cam.fwd); let d = max(f, 0.0); let t = vec2f(length(cam.right), length(cam.up));
  return f > -r && abs(dot(c, cam.right)) / t.x < d * t.x * k + r * length(vec2f(1.0, t.x * k)) && abs(dot(c, cam.up)) / t.y < d * t.y * k + r * length(vec2f(1.0, t.y * k));
}
fn errorOf(s: u32, k: u32) -> f32 { return shapes[s].err[k >> 2u][k & 3u] * gThing.size; }
fn put(v: u32, k: u32, i: u32, share: f32, size: f32, level: f32) {
  let s = gThing.shape; let n = atomicAdd(&calls[5u * (v * sieve.meshes + shapes[s].first + k) + 1u], 1u);
  listsOut[v * sieve.lists + shapes[s].list + k * shapes[s].cap + n] = vec4u(i, pack2x16snorm(vec2f(share, size)), bitcast<u32>(level), 0u);
}
const FADE: f32 = 0.4;   /* s: one level passes into the next by the points of the picture, never by transparency */
/* Thing i goes into the picture v, no finer than detail, m; size — it is drawn so much smaller */
fn lay(v: u32, i: u32, detail: f32, size: f32, level: f32) {
  let s = gThing.shape; let was = looksOut[i].level[v]; var t = looksOut[i].way[v].w; var old = (was >> 8u) - 1; var k = 0u;
  while (k + 1u < shapes[s].levels && errorOf(s, k + 1u) < detail) { k++; }
  if (was >= 0){
    let now = u32(was & 255);
    if (k < now && errorOf(s, now) < 1.2 * detail) { k = now; }   /* back to a finer one only by a margin */
    if (k != now) { if (t >= 1.0) { old = i32(now); t = 0.0; } else { k = now; } }
  } else { old = -1; t = 1.0; }
  t = select(1.0, min(t + sieve.dt / FADE, 1.0), sieve.dt > 0.0 && old >= 0);
  if (t < 1.0 && u32(old) != k) { put(v, u32(old), i, -t, size, level); } else { t = 1.0; old = -1; }
  put(v, k, i, t, size, level);
  looksOut[i].level[v] = i32(k) + 256 * (old + 1); looksOut[i].way[v].w = t;
}
fn drop(v: u32, i: u32) { looksOut[i].level[v] = -1; looksOut[i].way[v] = vec4f(0.0, 0.0, -1.0, 1.0); }
/* The new judgement q — times above the threshold, metres, detail — over the last one: smoothly, so that a wave does not switch things on and off */
fn judged(v: u32, i: u32, q: vec3f) -> vec3f {
  let was = looksOut[i].way[v]; var o = q;
  if (was.x > 0.0 && q.x > 0.0) { o.x = mix(was.x, q.x, STEP); }
  if (q.z < 0.0) { o.z = was.z; }
  looksOut[i].way[v] = vec4f(o, was.w);
  return o;
}
const OUTLINE_PART: f32 = 0.06; const THROUGH_LEAST: f32 = 0.13;   /* of the size of a thing plainly seen: coarser its outline is noticed; the finest detail that is ever drawn for the water, m */
fn coarse(q: vec3f, size: f32) -> f32 { return select(q.z, min(q.z, OUTLINE_PART * size), q.x >= 2.0); }
fn mark(v: u32, lo: vec3f, hi: vec3f, score: f32, level: f32) {
  let o = 5u * 3u * sieve.meshes + 4u * (v - 1u) + 1u; let n = atomicAdd(&calls[o], 1u); let at = 2u * ((v - 1u) * sieve.marks + n);
  marksOut[at] = vec4f(lo, score); marksOut[at + 1u] = vec4f(hi, level);
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= sieve.n || things[i].born == 0u) { return; }
  gThing = things[i]; let base = bases.at[gThing.base];
  if (looksOut[i].level.w != i32(gThing.born)) { for (var v = 0u; v < 3u; v++) { drop(v, i); } looksOut[i].level.w = i32(gThing.born); }
  var lo = gThing.lo + base.xyz; var hi = gThing.hi + base.xyz;
  if (gThing.pose > 0u){   /* on a body that the card moves: its box, in the axes of each of its poses, turned with them */
    let c = 0.5 * (gThing.lo + gThing.hi); let h = 0.5 * (gThing.hi - gThing.lo); lo = vec3f(1e9); hi = vec3f(-1e9);
    for (var k = 0u; k < (gThing.flags >> 8u); k++) { let q = poses[gThing.pose - 1u + k]; let p = posePoint(q, c); let r = vec3f(dot(abs(q.m0.xyz), h), dot(abs(q.m1.xyz), h), dot(abs(q.m2.xyz), h)); lo = min(lo, p - r); hi = max(hi, p + r); }
    let q = poses[gThing.pose - 1u]; let a = vec3f(gThing.m0.x, gThing.m1.x, gThing.m2.x); let b = vec3f(gThing.m0.y, gThing.m1.y, gThing.m2.y); let d = vec3f(gThing.m0.z, gThing.m1.z, gThing.m2.z);
    let turned = poseOf(vec3f(0.0), poseTurn(q, a), poseTurn(q, b), poseTurn(q, d)); gThing.m0 = turned.m0; gThing.m1 = turned.m1; gThing.m2 = turned.m2; gThing.form = vec4f(1.0, 0.0, 0.0, 0.0);
  }
  let size = length(hi - lo); let r = 0.5 * size; let c = 0.5 * (lo + hi) - cam.eye;
  let near = max(length(max(max(lo - cam.eye, cam.eye - hi), vec3f(0.0))), 0.1); let glow = max(gThing.glow.r, max(gThing.glow.g, gThing.glow.b));
  let under = cam.isUnder > 0.5; let wet = under || cam.nearSurf > 0.5; let dry = !under || cam.nearSurf > 0.5;
  if (base.w < 0.5 || size < 1.5 * sea.pixAng * near || near > sea.fanR) { for (var v = 0u; v < 3u; v++) { drop(v, i); } return; }
  lampFrom = LAMPS_MAX;   /* a lamp that flashes counts in full: what it lights does not come and go with it */
  let at = fanOf(0.5 * (lo.xz + hi.xz)); var level = 0.0;
  if (all(at > vec2f(0.0)) && all(at < vec2f(1.0))) { level = clamp(nodeAt(at).y, -2.0 * sea.hs, 2.0 * sea.hs); }
  let sticks = hi.y > level - 0.25; let sinks = lo.y < level + 0.25; let turn = (u32(sea.jit) + i) % 6u == 0u;
  /* straight */
  if (ballSeen(c, r, 1.0) && (sticks || (wet && near < sea.range))){
    var detail = sea.pixAng * near / sqrt(select(1.0, max(exp(-sea.lossLeast * near), 0.03), under)) * min(exp(select(0.0, 0.785, wet) * sea.seen[2].x * near), 6.0); var show = true; var small = 1.0;
    if (!sticks){
      gFine = turn || looksOut[i].way[0].z < 0.0 || looksOut[i].way[0].x < 1.0;
      let d = direct(lo, hi, glow, gThing.thin); let q = judged(0u, i, vec3f(d.x, 0.0, d.y));
      show = q.x >= 1.0; detail = max(detail, coarse(q, size)); small = 0.4 + 0.6 * smoothstep(1.0, 1.5, q.x);
    }
    if (show) { lay(0u, i, detail, small, level); } else { looksOut[i].level.x = -1; }
  } else { drop(0u, i); }
  /* through the surface: 1 — by the refracted ray, bent as in its picture, 2 — by the reflected one. What shines itself is shown there by its glint */
  let shines = (gThing.flags & 1u) > 0u; let wide = cam.objP.z * cam.objP.y * 0.5 / length(cam.up);
  for (var v = 1u; v < 3u; v++){
    let down = v == 1u; var p = c;
    if (down) { if (p.y + cam.bendH < 0.0 && !under) { p = oceanBend(p, cam.bendH); } } else { p.y = -(c.y + cam.eye.y) - cam.eye.y; }
    let may = select(select(sticks, sinks, under), (dry && sinks) || (wet && sticks), down);
    if (shines || !may || !ballSeen(p, 1.4 * r, wide)) { drop(v, i); continue; }
    let was = looksOut[i].way[v]; gFine = turn || was.z < 0.0 || was.x < 1.0;
    var a = vec4f(0.0, 0.0, -1.0, 0.0);
    if (dry) { a = through(lo, hi, glow, gThing.thin, gThing.form, false, down); }
    if (wet) { let b = through(lo, hi, glow, gThing.thin, gThing.form, true, down); if (b.x > a.x) { a = b; } }
    let q = judged(v, i, a.xyz);
    if (q.x < 1.0) { looksOut[i].level[v] = -1; continue; }
    var detail = max(max(sieve.dot2 * max(q.y, near), select(0.25 * size, coarse(q, size), q.z >= 0.0)), THROUGH_LEAST);
    if (!down && under) { detail = max(detail, size); }
    lay(v, i, detail, select(0.4 + 0.6 * smoothstep(1.0, 1.5, q.x), 1.0, sticks), level);
    mark(v, lo, hi, q.x, level);
  }
}
