/* For every node of the water mesh: 1 — the light of a lamp of the host (common/scene/lamps.js) may be seen on the water there or through it, 0 — it is not. The cells at the marked nodes are drawn by the program of the water with lamps, all others
   by the usual one (scene/cells.wgsl, fromMesh in scene/watermesh.wgsl): so the light costs nothing where nobody sees it. For the eye in the air; with the lens in the surface all are marked.
   Seen — the lamps change the colour on the screen by SEEN or more on top of the darkest that the place can be, the body of its water. What they add is an estimate from above by the formulas of lampsOn, glintOf, throughOf, of the light on the
   floor and on the things (scene/water.wgsl, scene/watersurface.wgsl) and of lampRay (common/lamps.wgsl): they change together. A node left out where the light is seen would show the edge of its cell. The twin of webgl/shaders/scene/lampmark.frag */
@group(0) @binding(AUTO) var<storage, read_write> lampMarksOut: array<u32>;
const SEEN: f32 = 2.0 / 255.0; const WHITE: f32 = 0.92; const TILT: f32 = 3.5;   /* TILT — how far from the wave a facet may be tilted, in shares of the spread of the slopes */
fn nodeAt(p: vec2i, k: i32) -> vec4f { return nodes[5 * (p.y * i32(cam.nodesW) + p.x) + k]; }
/* The slope between the unit directions n and h */
fn slopeOf(n: vec3f, h: vec3f) -> f32 { let c = dot(n, h); return select(1e4, length(cross(n, h)) / max(c, 1e-4), c > 0.0); }
/* The largest density of the facets (GGX) that miss the direction needed by the slope s, over all the roughness that a pixel may have, a0 … v: x; y — that roughness */
fn lobeMost(s: f32, a0: f32, v: f32) -> vec2f { let s2 = s * s / (1.0 + s * s); let a = clamp(s2, a0, v); let r = a * (1.0 - s2) + s2; return vec2f(a / (3.14159265 * r * r), a); }
/* Brightness of a white matte surface turned to lamp i at the point p, z metres under the water, 0 and below — in the air. The waves may shift it by off metres: it is taken as much nearer to the lamp.
   thing — a thing: it may be lit straight and without the water, and what is larger counts */
fn whiteBy(i: i32, p: vec3f, z: f32, off: f32, thing: bool) -> vec3f {
  let deep = z > 0.0; var v = lampP(i).xyz - p; var l: vec3f;
  if (deep != (lampC(i).a > 0.0)) { v.y = 0.0; }   /* it stays on its side of the water */
  v *= min(off / max(length(v), 1e-4), 1.0);
  let top = max(min(z, z - v.y), 0.0);
  var E = lampTo(i, p + v, select(min(z - v.y, -1e-3), max(z - v.y, 1e-3), deep), &l);
  if (thing) { let d = max(distance(lampP(i).xyz, p + v), 0.1); E = max(E, lampC(i).rgb * (lampWin(d, lampP(i).w) / (d * d)) * exp(-sea.kdT * top)); }
  return WHITE * 0.31831 * E;
}
/* The same for a thing that the ray from o along d may meet between the metres r: at the place nearest to the lamp. turn — metres of its shift by the waves per metre of the ray */
fn thingBy(i: i32, o: vec3f, d: vec3f, r: vec2f, turn: f32, up: bool) -> vec3f {
  let s = clamp(dot(lampP(i).xyz - o, d), r.x, r.y);
  return whiteBy(i, o + d * s, select(max(-d.y * s, 1e-3), min(-d.y * s, -1e-3), up), turn * s, true);
}
/* The most brightness that the lamps add at the node o for a wave with the normal n (xz) and the spread sig of the finer slopes on it, on an axis. look — of the node, foam — the largest share of foam in a pixel here */
fn lampsAdd(o: vec4f, I: vec3f, n: vec2f, sig: f32, look: vec4f, w: WaterHere, foam: f32) -> vec3f {
  var N = vec3f(n.x, sqrt(max(1.0 - dot(n, n), 0.0)), n.y); let V = -I; var sum = vec3f(0.0);
  let low = max(0.35 * abs(V.y), 0.02); var c = dot(N, V);
  if (c < low) { N = normalize(N + V * (low - c)); c = dot(N, V); }   /* on the top of a crest, as in water.wgsl */
  let reach = TILT * sig; let v = min(2.0 * sig * sig + 0.0005, 0.5); let cn = max(c - reach, low);   /* cn — of the facet seen at the lowest angle */
  let T = refract(I, N, 0.75); let R = reflect(I, N); let ct = min(w.up, w.low);
  let turn = reach * abs(1.0 - 0.75 * c / max(-dot(T, N), 0.2)); let f = 1.0 - cn; let F = 0.02 + 0.98 * f * f * f * f * f;   /* turn — of the refracted ray by such a facet; F — mirrored by it at most */
  for (var i = 0; i < lampN(); i++){
    let wet = lampC(i).a > 0.0; var l: vec3f; var d: f32;
    var E = lampRay(i, o.xyz, select(-1e-3, 1e-3, wet), &l, &d); let G = E * lampWin(d, lampG(i));
    E *= lampWin(d, lampP(i).w);
    let lV = dot(l, V);
    if (!wet){
      /* mirrored, and what enters the water and comes back from its body: straight down it answers as to the light of the day, aside up to 3 times stronger (waterRad, common/lighting.wgsl) */
      let h = l + V; let D = lobeMost(max(slopeOf(N, h / max(length(h), 1e-4)) - reach, 0.0), 0.0005, v); let x = 1.0 - sqrt(max(0.5 + 0.5 * lV, 0.0)); let x2 = x * x;
      sum += G * (D.x * (0.02 + 0.98 * x2 * x2 * x) * 0.5 / sqrt(cn * cn * (1.0 - D.y) + D.y)) + 3.0 * w.body / max(sea.edUp, vec3f(1e-6)) * E * (max(l.y, 0.0) * 0.97);
    } else if (lV < -1.0 / 1.33){
      /* through the surface */
      var h = -normalize(1.33 * l + V);
      if (dot(h, N) > 0.0) { h = -h; }
      let D = lobeMost(max(slopeOf(-N, h) - reach, 0.0), 0.002, max(v, 0.002)).x; let oH = abs(dot(V, h)); let iH = abs(dot(l, h)); let den = oH - 1.33 * iH;
      sum += G * (smoothstep(1.0 / 1.33, 1.0 / 1.33 + 0.08, -lV) * min(oH * iH * 0.97 * D / (max(den * den, 0.01) * (cn + 0.08)), 400.0));
    }
    sum += E * (foam * WHITE * 0.55 * clamp((dot(N, l) + reach + 0.4) / 1.4, 0.0, 1.0));
    /* through the surface: the floor where the refracted ray meets it, in places twice as light as its mean colour, and the things in the water */
    if (sea.bottom > 0.5 && o.y > o.w){
      let ty = max(-T.y, 0.1); var len = (o.y - o.w) / ty; var z = max(-o.w, 1e-3); var way = len;
      if (sea.floorMapH.w > 0.5){   /* on the slopes of a map the ray may meet the ground anywhere between its levels: the place nearest to the lamp counts, seen from the highest one */
        let to = max(vec2f(o.y + sea.floorDepth + sea.floorDrop - 2.0) - min(vec2f(sea.floorMapH.x + sea.floorMapH.y, sea.floorMapH.x), vec2f(sea.floorMapH.z)), vec2f(0.0)) / ty;
        len = clamp(dot(lampP(i).xyz - o.xyz, T), to.x, max(to.x, to.y)); z = max(ty * len - o.y, 1e-3); way = to.x;
      }
      sum += min(2.0 / WHITE * sea.floorMean, vec3f(1.0)) * whiteBy(i, o.xyz + T * len, z, turn * len, false) * exp(-ct * way) / 1.7689;
    }
    if (look.z <= look.w) { sum += thingBy(i, o.xyz, T, look.zw, turn, false) * exp(-ct * look.z) / 1.7689; }
    if (look.x <= look.y) { sum += F * thingBy(i, o.xyz, R, look.xy, 2.0 * reach, true); }   /* and in it */
  }
  return sum;
}
/* The slope of the waves that a cell of the mesh at the node shows: xz of the normal, turned to the eye */
fn slopeAt(p: vec2i) -> vec2f {
  let q = nodeAt(p, 1).xy; let l = log2(max(nodeAt(p, 4).y * TEX_N / vec3f(TILE1_M, TILE2_M, TILE3_M), vec3f(1.0)));
  let g = textureSampleLevel(wavesT, wrapS, q / TILE1_M, 0, l.x).xy + textureSampleLevel(wavesT, wrapS, tile2(q), 1, l.y).xy + textureSampleLevel(wavesT, wrapS, tile3(q), 2, l.z).xy;
  let N = normalize(vec3f(-g.x, 1.0, -g.y)); return select(N.xz, -N.xz, dot(nodeAt(p, 0).xyz - cam.eye, N) > 0.0);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy > vec2u(cam.grid))) { return; }
  let at = vec2i(id.xy); let to = at.y * i32(cam.nodesW) + at.x;
  if (cam.nearSurf > 0.5) { lampMarksOut[to] = 1u; return; }
  let o = nodeAt(at, 0); var look = vec4f(1.0, 0.0, 1.0, 0.0); if (sea.objOn > 0.5) { look = nodeAt(at, 2); }
  let I = normalize(o.xyz - cam.eye); let g = vec2f(at) / cam.grid; let one = 1.0 / (sea.wmN - 1.0); let w = waterAtFan(g);
  /* Foam at the node and around it. The map holds the mean of a patch, and the foam may lie in a small part of it; foam thinner than 0.04 is not drawn at all (scene/waterfoam.wgsl) */
  var hid = w.hidden;
  for (var k = 0; k < 4; k++) { hid = max(hid, waterAtFan(g + one * vec2f(select(1.0, -1.0, k < 2), select(1.0, -1.0, (k & 1) == 0))).hidden); }
  let foam = smoothstep(0.01, 0.05, hid);
  let lm = clamp(log2(max(nodeAt(at, 4).y * sea.lostK, 1e-4) / 0.05), 0.0, 15.0); let li = i32(lm);
  let sig = sqrt(0.5 * (sea.ripR + mix(lostVar(li), lostVar(min(li + 1, 15)), lm - f32(li))));   /* slope spread on each axis that the node does not show */
  /* by the wave at the node itself and by the larger one it stands on */
  var m = vec2f(0.0); var d = vec2f(0.0);
  for (var j = -2; j <= 2; j++) { for (var i = -2; i <= 2; i++) { let n = slopeAt(clamp(at + vec2i(i, j), vec2i(0), vec2i(cam.grid))); m += n / 25.0; d += n * n / 25.0; } }
  let most = max(lampsAdd(o, I, slopeAt(at), sig, look, w, foam), lampsAdd(o, I, m, sqrt(sig * sig + 0.5 * max(d.x + d.y - dot(m, m), 0.0)), look, w, foam));
  let more = toneCurve(w.body + most) - toneCurve(w.body);
  lampMarksOut[to] = select(0u, 1u, max(more.r, max(more.g, more.b)) >= SEEN);
}
