/* What of the floor is seen at the nodes of the water mesh, for an eye in the air. How far the pattern of the floor and its even tone are seen in the water of the frame is counted before (common/scene/sight.js): until s = B / (c + K·|y|) metres of a ray
   with the vertical part y. Here they are carried to the place: the image is lost in its own water (scene/watermap.wgsl); less of it comes through the surface; and it must be brighter to be noticed over the light of the place, the mirror of the
   sky, the haze of the air, the flying spray and the path of the sun or the moon, than over calm mean water seen straight down (leastOver, common/noticed.wgsl). The glow of the plankton is left out.
   The picture goes by the answer (scene/water.wgsl): 0 — the floor is not looked for, 1 — it is seen, between them it fades away */
@group(0) @binding(AUTO) var<storage, read_write> nodesOut: array<vec4f>;
/* Metres of a ray with the vertical part y to which something is seen, by its limit l; q — logarithm of what the surface leaves of the contrast; k — loss of the image here to that of the mean water */
fn seenTo(l: vec3f, q: f32, k: f32, y: f32) -> f32 { return max((l.x + q) / (l.y * k + l.z * abs(y)), 0.0); }
/* What of it is left at way metres: all up to 0.8 of the limit far, nothing from the limit on */
fn seenAt(way: f32, far: f32) -> f32 { return smoothstep(0.0, 1.0, (far - way) / max(0.2 * far, 1e-3)); }
fn schlick(c: f32) -> f32 { let f = 1.0 - clamp(c, 0.0, 1.0); return 0.02 + 0.98 * f * f * f * f * f; }
/* Glint of the sun or the moon on the wave N, V — to the eye, all the finer slopes, of the variance a0, as its roughness: the lobe of glintOf in watersurface.wgsl */
fn glintHere(V: vec3f, N: vec3f, a0: f32) -> vec3f {
  let nl = dot(N, sea.sun); let nv = max(dot(N, V), 1e-3);
  if (nl <= 0.0) { return vec3f(0.0); }
  let h = normalize(V + sea.sun); let x = cross(N, h); let a = min(a0 + 0.0005, 0.5);
  let s2 = dot(x, x); let g = a / (a * (1.0 - s2) + s2);
  return sea.sunB * schlick(dot(h, V)) * g * g / (3.1416 * a) * nl * 0.5 / (nl * sqrt(nv * nv * (1.0 - a) + a) + nv * sqrt(nl * nl * (1.0 - a) + a));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) q: vec3u) {
  if (any(q.xy > vec2u(cam.grid)) || (cam.isUnder > 0.5 && cam.nearSurf < 0.5)) { return; }
  let o = 5u * (q.y * u32(cam.nodesW) + q.x); let place = nodesOut[o]; let P = place.xyz; let p0 = nodesOut[o + 1u].xy; let s = nodesOut[o + 4u].y;
  if (cam.eye.y <= P.y) { return; }   /* seen from the water */
  let lod = log2(max(s * 256.0 / vec3f(TILE1_M, TILE2_M, TILE3_M), vec3f(1.0)));
  /* The slope of the waves that the cell of the mesh shows */
  let g = textureSampleLevel(wavesT, wrapS, p0 / sea.l1, 0, lod.x).xy + textureSampleLevel(wavesT, wrapS, tile2(p0), 1, lod.y).xy + textureSampleLevel(wavesT, wrapS, tile3(p0), 2, lod.z).xy;
  let I = normalize(P - cam.eye); var N = normalize(vec3f(-g.x, 1.0, -g.y));
  let lm = clamp(log2(max(s * sea.lostK, 1e-4) / 0.05), 0.0, 15.0); let li = i32(lm);
  let sig = sqrt(0.5 * (sea.ripR + mix(lostVar(li), lostVar(min(li + 1, 15)), lm - f32(li))));   /* slope spread on each axis that the node does not show */
  /* The ray through the surface. On the top of a crest the normal turns away from the camera; it is bent back, as in water.wgsl: the pixels between a node before the crest and one behind it look for the floor too */
  var c = -dot(I, N); let low = max(0.35 * abs(I.y), 0.02); let dist = distance(P, cam.eye);
  if (c < low) { N = normalize(N - I * (low - c)); c = -dot(I, N); }
  let T = refract(I, N, 0.75); let R = reflect(I, N);
  let w = waterAtFan(vec2f(q.xy) / cam.grid);
  /* The way to the ground: first by its height under the node; over a map of heights two steps more by the height at the end of the ray, and the shortest of the ways found */
  let ty = max(-T.y, 0.1); var way = max(P.y - place.w, 0.0) / ty;
  if (sea.floorMapH.w > 0.5) {
    var len = way;
    for (var i = 0; i < 2; i++) { len = max(P.y - floorHc(P.xz + T.xz * len, s), 0.0) / ty; way = min(way, len); }
  }
  /* The mean Fresnel of a rough surface, as in water.wgsl; of it and of the smooth one — what shows more. The sky: also higher than the ray, where the facets look */
  let Fd = min(schlick(c), 0.02 + 0.98 * pow(1.0 - min(c, 1.0), 5.0 * exp(-2.69 * sig)) / (1.0 + 22.7 * sig * sqrt(sig)));
  let sky = min(skyAt(R).rgb, skyAt(normalize(vec3f(R.x, abs(R.y) + sig, R.z))).rgb);
  /* the haze of the air and of the spray before the water (applyHaze, common/lighting.wgsl) */
  let hC = max(cam.eye.y - P.y, 0.1); var e = exp(-dist * (sea.haze + 0.005 * sea.mist * (1.0 - exp(-hC / 4.0)) * 4.0 / hC));
  if (sea.sprayOn > 0.5) { e *= sprayLeft(heightsT, cam.eye, P, sea.hs); }   /* and its flying plumes */
  var all_ = Fd * sky + (1.0 - Fd) * w.body;
  let dense = pathDense(dist * sea.pixAng / sqrt(max(-I.y, 0.02)));
  if (dense > 0.0 && sea.sunB.g > 0.0) { all_ += dense * glintHere(-I, N, 2.0 * sig * sig); }
  /* all the light of the place, and how much of what is under the surface comes through */
  let there = max(e * all_ + skyAt(vec3f(I.x, 0.0, I.z)).rgb * (1.0 - e), vec3f(1e-7)); let loss = 0.5 * (w.up + w.low);
  let show = (1.0 - Fd) * (1.0 - w.hidden) * e;
  var m = log(clamp(show * sea.seeMean.y / leastOver(dot(LUMA, there)), 1e-6, 1.0)); var k = dot(LUMA, loss) / sea.seeMean.x;
  let far = max(seenTo(sea.seePattern, m, k, T.y), seenTo(sea.seeTone, m, k, T.y));
  m = log(clamp(show * sea.tintMean.y / tintOver(dot(sea.tintBy, there)), 1e-6, 1.0)); k = dot(sea.tintBy, loss) / sea.tintMean.x;
  var shown = seenAt(way, max(far, seenTo(sea.seeTint, m, k, T.y)));
  /* What the lamps light, at the end of the ray, or over a map of heights in the brightest place between the highest and the lowest level; at their full power, also those dark now: a flash must not switch the floor on and off */
  lampFrom = LAMPS_MAX;
  if (lampN() > 0){
    let ends = max(vec2f(P.y + sea.floorDepth + sea.floorDrop - 2.0) - min(vec2f(sea.floorMapH.x + sea.floorMapH.y, sea.floorMapH.x), vec2f(sea.floorMapH.z)), vec2f(0.0)) / ty; var sum = vec3f(0.0); var l: vec3f;
    for (var i = 0; i < lampN(); i++) { let end = P + T * clamp(dot(lampP(i).xyz - P, T), ends.x, max(ends.x, ends.y)); sum += 0.31831 * lampTo(i, end, max(-end.y, 1e-3), &l); }
    let x = show * sea.floorMean / 1.7689 * sum * exp(-loss * way);
    shown = max(shown, smoothstep(1.0, 2.0, min(dot(LUMA, x) / (SEE_MIN * dot(LUMA, there)), dot(LUMA, toneCurve(there + x) - toneCurve(there)) / SEE_STEP)));
  }
  nodesOut[o + 3u].w = shown;
}
