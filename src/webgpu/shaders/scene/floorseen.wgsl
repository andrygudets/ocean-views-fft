/* What of the floor is seen at the nodes of the water mesh, for an eye in the air. How far the pattern of the floor and its even tone are seen in the water of the frame is counted before (common/scene/sight.js): until s = B / (c + K·|y|) metres of a ray
   with the vertical part y. Here they are carried to the place: the image is lost in its own water (scene/watermap.wgsl); less of it comes through the surface; and it must be brighter to be noticed over the light of the place, the mirror of the
   sky, the haze of the air, the flying spray and the path of the sun or the moon, than over calm mean water seen straight down (leastOver, common/noticed.wgsl). The glow of the plankton is left out.
   The picture goes by the answer (scene/water.wgsl): 0 — the floor is not looked for, 1 — it is seen, between them it fades away */
@group(0) @binding(AUTO) var<storage, read_write> nodesOut: array<vec4f>;
@group(0) @binding(AUTO) var<storage, read_write> floorAsked: atomic<u32>;   /* 1 — somebody needs the floor in the picture for the water: a node here, or a thing (mainAsked, scene/objsee.wgsl); else it gets no triangles (scene/floorsplit.wgsl) */
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) q: vec3u) {
  if (any(q.xy > vec2u(cam.grid)) || (cam.isUnder > 0.5 && cam.nearSurf < 0.5)) { return; }
  let o = 5u * (q.y * u32(cam.nodesW) + q.x); let place = nodesOut[o]; let P = place.xyz; let p0 = nodesOut[o + 1u].xy; let s = nodesOut[o + 4u].y;
  if (cam.eye.y <= P.y) { return; }   /* seen from the water */
  let lod = log2(max(s * 256.0 / vec3f(TILE1_M, TILE2_M, TILE3_M), vec3f(1.0)));
  /* The slope of the waves that the cell of the mesh shows */
  let g = textureSampleLevel(wavesT, wrapS, p0 / sea.l1, 0, lod.x).xy + textureSampleLevel(wavesT, wrapS, tile2(p0), 1, lod.y).xy + textureSampleLevel(wavesT, wrapS, tile3(p0), 2, lod.z).xy;
  let I = normalize(P - cam.eye); var N = normalize(vec3f(-g.x, 1.0, -g.y));
  let sig = sqrt(0.5 * (sea.ripR + lostAt(s)));   /* slope spread on each axis that the node does not show */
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
  let Fd = min(schlick(c), rough(c, sig));
  let sky = min(skyAt(R).rgb, skyAt(normalize(vec3f(R.x, abs(R.y) + sig, R.z))).rgb);
  /* the haze of the air and of the spray before the water (applyHaze, common/lighting.wgsl) */
  let hC = max(cam.eye.y - P.y, 0.1); var e = exp(-dist * (sea.haze + 0.005 * sea.mist * (1.0 - exp(-hC / 4.0)) * 4.0 / hC));
  if (sea.sprayOn > 0.5) { e *= sprayLeft(heightsT, cam.eye, P, sea.hs); }   /* and its flying plumes */
  var all_ = Fd * sky + (1.0 - Fd) * w.body;
  let dense = pathDense(dist * sea.pixAng / sqrt(max(-I.y, 0.02)));
  if (dense > 0.0 && sea.sunB.g > 0.0 && dot(N, sea.sun) > 0.0) { all_ += dense * glintOn(-I, N, 2.0 * sig * sig).rgb; }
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
    shown = max(shown, smoothstep(1.0, 2.0, addedTimes(x, there)));
  }
  nodesOut[o + 3u].w = shown;
  if (shown > 0.0) { atomicStore(&floorAsked, 1u); }
}
