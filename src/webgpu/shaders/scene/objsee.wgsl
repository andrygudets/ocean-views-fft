/* Which things of a host stand in the view, how fine each of them is drawn, and the lists for the calls that draw them: straight, for the refracted rays of the water and for the reflected ones. Everything is judged on the card in the frame it is drawn in.
   First by the frame and by the size in pixels. Then the rule of the eye: how many times the image of the thing is above the threshold, through the surface or straight in the water; below 1 it is not drawn. A thing that reaches out of the water is judged by its size only.
     What the eye notices is asked of common/noticed.wgsl, which has the whole rule; here is found what it asks for: by how much the sides of the object that the eye sees, each in the light it is drawn in (sideLight, common/scene/frame.js) and in that
     of the lamps of the host, differ from what is behind it, after the real water along the ray (scene/watermap.wgsl), by the law of the picture; all the light that comes from that place; the size of the image and its smear.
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
/* Half of the length of an object along the horizontal direction u */
fn halfAlong(u: vec2f, H: vec2f, form: vec4f) -> f32 { return select(dot(abs(u), H), length(vec2f(dot(u, form.xy) * form.z, (u.y * form.x - u.x * form.y) * form.w)), form.z > 0.0); }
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
fn innerOf(o: Sides, fade: vec3f, lamp: vec3f) -> vec3f { var x = vec3f(0.0); for (var k = 0; k < 3; k++) { x += o.part[k] * (o.lit[k] * fade + o.own[k] * lamp); } return x; }
/* Where on the surface the ray between heights h and d on its two sides, L apart, turns: n — ratio of the sines, first to second */
fn turnAt(h: f32, d: f32, L: f32, n: f32) -> f32 {
  var a = 0.0; var b = L;
  for (var i = 0; i < 14; i++){
    let m = 0.5 * (a + b);
    if (m / sqrt(m * m + h * h) > n * (L - m) / sqrt((L - m) * (L - m) + d * d)) { b = m; } else { a = m; }
  }
  return 0.5 * (a + b);
}
/* Is a place of the surface in the frame, with a margin of m pixels on each axis? */
fn inFrame(p: vec3f, m: vec2f) -> bool {
  let q = cam.vp * vec4f(p, 1.0);
  return q.w > 0.0 && all(abs(q.xy) < (1.05 + m * sea.pixAng / vec2f(sea.th * sea.asp, sea.th)) * q.w);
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
  let tot = s0 + s; let lat = 2.0 * halfAlong(vec2f(-u.y, u.x), H.xz, form); let lon = 2.0 * halfAlong(u, H.xz, form); let hgt = hi.y - max(lo.y, min(yF, hi.y)); let tan1 = sqrt(max(1.0 - ct * ct, 0.0)) / max(ct, 0.05);
  let cut = max(lat, lon); let sig = sqrt(0.5 * (sea.ripR + lostAt(cut))); let all = sqrt(0.5 * (sea.ripR + lostAt(1e4)));   /* waves longer than the object move its image, they do not tear it */
  let nr = select(0.75, 1.33, under); let turn = select(2.0, min(abs(1.0 - nr * ci / max(ct, 0.05)), 4.0), down); let side = select(2.0 * ci, abs(ct - nr * ci), down); let b1 = sig * turn * s; let b2 = sig * side * s;
  let w = vec2f(lat / tot, select((lon * ct + hgt * sqrt(max(1.0 - ct * ct, 0.0))) / tot, (lon + hgt * min(tan1, 1.2)) * ci / s0, down && !under)) / sea.pixAng;
  var b = vec2f(b2 / tot, b1 * (select(1.0 / tot, ci / (max(ct, 0.05) * s0), down && !under))) / sea.pixAng;
  let spot = 2.0 * s0 * sea.pixAng / max(ci, 0.05); let sigF = sqrt(0.5 * (lostAt(spot) + sea.ripR * smoothstep(0.01, 0.3, spot)));   /* the slopes that a pixel of the surface hides */
  if (down && !under) {   /* the water reads the picture of what lies in it from a mip whose texel is as large as this smear, at least from its finest one (objMeet, scene/watersurface.wgsl): alike across and up, so what is flat on the screen is lost */
    b = max(b, vec2f(0.4 * max(sieve.dot2, (s0 * sea.pixAng + max(sea.pixAng, (1.0 - 0.75 * ci / max(ct, 0.05)) * sigF) * s) / tot) / sea.pixAng));
  }
  if (s0 > cut && !inFrame(E, 0.5 * w + 2.0 * b * all / max(sig, 1e-4))) { return vec4f(0.0); }   /* half of the image and as far as the waves throw it, on each axis */
  let q = spotOf(w * sqrt(o.fill), b, thin / (tot * sea.pixAng)); var mask = vec3f(0.0); var place: Place;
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
    let glint = glintAt(V, vec2f(0.0), 2.0 * all * all).rgb; let sun = glint * pathDense(s0 * sea.pixAng / sqrt(max(ci, 0.02)));
    e0 = e;
    if (down){
      /* The light and the water are those of the middle of what is seen of the object: at its top the red is still alive, and the whole of it was promised a tint. Behind it — the water farther along the ray and the floor */
      let zm = max(y0 - 0.5 * (min(hi.y, y0) + max(lo.y, min(yF, hi.y))), 0.05); let sm = s * zm / d;
      let rest = select(1e3, max(y0 - zm - yF, 0.0) / max(ct, 0.05), sea.bottom > 0.5);
      var k = c + kd * ct; let lit = exp(-kd * zm); let t = exp(-k * rest); let behind = body * (1.0 - t) + (select(vec3f(0.0), sea.floorMean * sea.whiteW / 1.7689, sea.bottom > 0.5)) * t;
      let left = exp(-c * sm) * (1.0 - F) * (1.0 - w0.hidden) * e / 1.7689;
      diff = unlike(o, lit, lamp, glow, 1.7689 * behind * lit) * left;
      in3 = innerOf(o, lit, lamp) * left;
      below = behind * exp(-k * sm) + body * (1.0 - exp(-k * sm));
    } else {
      diff = unlike(o, vec3f(1.0), lamp, glow, sky) * F * (1.0 - w0.hidden) * e;
      in3 = innerOf(o, vec3f(1.0), lamp) * F * (1.0 - w0.hidden) * e;
    }
    place = Place(F * sky + glint + (1.0 - F) * below, (1.0 - F) * below, glint, w0.hidden); bg = (F * sky + sun + place.inside) * e + veil;
    mask = motley(place, sizeOn(s0, ci, q.xy)) * e;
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
  bg = max(bg, vec3f(1e-7));
  let keep = select(1.0, imageKeep(sea.seen[2].x, inWater, select(min(lat, lon * ct + hgt * sqrt(max(1.0 - ct * ct, 0.0))) * (select(1.0, inWater / tot, under)), thin, thin > 0.0)), inWater > 0.0);
  let times = judge(diff * keep, bg, q, mask); var fine = -1.0;
  if (!gFine || times < 1.0) { return vec4f(times, tot, fine, sqrt(q.x * q.y)); }   /* the details of what is not drawn are not looked for */
  if (down && !under) { fine = detailAir(detailDiff(in3, diff), bg, s0, s, ci, max(ct, 0.05), length(hi - lo), place, e0); }
  else if (under && !down) { fine = length(hi - lo); }   /* the reflection in the surface from below is torn by the waves: always the coarsest */
  else {   /* from the water and in the surface only the slopes that a pixel of the surface hides are a smear */
    fine = detailOf(detailDiff(in3, diff), bg, vec3f(0.0), tot * sea.pixAng, b * sigF / max(sig, 1e-4), inWater, select(1.0, inWater / tot, under), length(hi - lo));
  }
  return vec4f(times, tot, fine, sqrt(q.x * q.y));
}
/* The object straight through the water, against the water behind it and against the mean floor right behind it, whichever it differs from more */
fn direct(lo: vec3f, hi: vec3f, glow: f32, thin: f32) -> vec2f {   /* times above the threshold; the smallest detail */
  let p = clamp(cam.eye, lo, hi); var H = hi - lo; var v = cam.eye - 0.5 * (lo + hi);
  let s = max(distance(p, cam.eye), 0.1); var yF = sea.floorY;
  v /= max(length(v), 1e-3);
  let at = fanOf(p.xz);
  let w0 = waterAtFan(at);
  if (sea.floorMapH.w > 0.5 && all((at > vec2f(0.0))) && all((at < vec2f(1.0)))) { yF = nodeAt(at).w; }
  H.y = hi.y - max(lo.y, min(yF, hi.y));   /* the foot in the sand is not seen */
  let o = sidesOf(v);
  let lit = exp(-w0.light * max(-p.y, 0.0)); let lamp = lampsUpon(lo, hi, 0.0, true); let e = exp(-min(w0.low, sea.loss) * s) * imageKeep(sea.seen[2].x, s, select(min(max(H.x, H.z), max(H.y, 0.5 * min(H.x, H.z))), thin, thin > 0.0));   /* the picture hazes it by the mean water, with the plankton along the ray (underFog): where the water of the place is clearer, by that */
  let water = 1.7689 * w0.body * lit * mix(sea.ahead, vec3f(1.0), clamp(v.y, 0.0, 1.0));   /* the brighter the nearer the ray is to the horizon */
  let q = spotOf(vec2f(max(H.x, H.z), max(H.y, 0.5 * min(H.x, H.z))) * sqrt(o.fill) / (s * sea.pixAng), vec2f(0.0), thin / (s * sea.pixAng));
  var a = judge(unlike(o, lit, lamp, glow, water) * e, max(water, vec3f(1e-7)), q, vec3f(0.0));
  if (sea.bottom > 0.5) {
    let ground = sea.floorMean * sea.whiteW * exp(-w0.light * max(-yF, 0.0));
    a = max(a, judge(unlike(o, lit, lamp, glow, ground) * e, max(ground * e + water * (1.0 - e), vec3f(1e-7)), q, vec3f(0.0)));
  }
  if (!gFine || a < 1.0) { return vec2f(a, -1.0); }
  let left = exp(-min(w0.low, sea.loss) * s); let in3 = innerOf(o, lit, lamp) * left;
  return vec2f(a, detailOf(detailDiff(in3, unlike(o, lit, lamp, glow, water) * left), max(in3 + water * (1.0 - left), vec3f(1e-7)), vec3f(0.0), s * sea.pixAng, vec2f(0.0), s, 1.0, length(H)));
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
  if (was.x > 0.0 && q.x > 0.0) { o.x = mix(was.x, q.x, SPOT_EASE); }
  if (q.z < 0.0) { o.z = was.z; }
  looksOut[i].way[v] = vec4f(o, was.w);
  return o;
}
fn mark(v: u32, lo: vec3f, hi: vec3f, score: f32, level: f32) {
  let o = 5u * 3u * sieve.meshes + 4u * (v - 1u) + 1u; let n = atomicAdd(&calls[o], 1u); let at = 2u * ((v - 1u) * sieve.marks + n);
  marksOut[at] = vec4f(lo, score); marksOut[at + 1u] = vec4f(hi, level);
}
/* A thing that is looked for in the water needs the floor beside it, whether that is noticed or not: marks of the first kind there are */
@group(0) @binding(AUTO) var<storage, read_write> floorAsked: atomic<u32>;
@compute @workgroup_size(1) fn mainAsked() { if (atomicLoad(&calls[15u * sieve.meshes + 1u]) > 0u) { atomicStore(&floorAsked, 1u); } }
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
  if (base.w < 0.5 || size < SPOT_PIXELS * sea.pixAng * near || near > sea.fanR) { for (var v = 0u; v < 3u; v++) { drop(v, i); } return; }
  lampFrom = LAMPS_MAX;   /* a lamp that flashes counts in full: what it lights does not come and go with it */
  let at = fanOf(0.5 * (lo.xz + hi.xz)); var level = 0.0;
  if (all(at > vec2f(0.0)) && all(at < vec2f(1.0))) { level = clamp(nodeAt(at).y, -2.0 * sea.hs, 2.0 * sea.hs); }
  let sticks = hi.y > level - 0.25; let sinks = lo.y < level + 0.25; let turn = (u32(sea.jit) + i) % 6u == 0u;
  /* straight */
  if (ballSeen(c, r, 1.0) && (sticks || (wet && near < sea.range))){
    var detail = detailStraight(near, wet, under); var show = true; var small = 1.0;
    if (!sticks){
      gFine = turn || looksOut[i].way[0].z < 0.0 || looksOut[i].way[0].x < 1.0;
      let d = direct(lo, hi, glow, gThing.thin); let q = judged(0u, i, vec3f(d.x, 0.0, d.y));
      show = q.x >= 1.0; detail = max(detail, coarse(q, size)); small = drawnAs(q.x);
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
    var detail = max(max(sieve.dot2 * max(q.y, near), select(0.25 * size, coarse(q, size), q.z >= 0.0)), DETAIL_WATER);
    if (!down && under) { detail = max(detail, size); }
    lay(v, i, detail, select(drawnAs(q.x), 1.0, sticks), level);
    mark(v, lo, hi, q.x, level);
  }
}
