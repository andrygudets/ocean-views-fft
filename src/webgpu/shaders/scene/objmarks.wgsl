/* Where the water has to look for things (scene/objsee.wgsl has found them noticeable): each is drawn as a rectangle into a small picture of the wider view, as wide as the slopes of the waves throw the rays about. It holds how near and how far the rays may meet
   it; what lies one over another gives the nearest and the farthest (blend: the larger). Then every node of the water takes from there what lies at its own direction */
struct Mark { up: f32, first: u32, }   /* 1 — the reflected rays; first of its marks */
@group(0) @binding(AUTO) var<uniform> kind: Mark;
@group(0) @binding(AUTO) var<storage, read> marks: array<vec4f>;
struct Patch { @builtin(position) at: vec4f, @location(0) @interpolate(flat) ways: vec4f, }
fn slopesAll() -> f32 { return sqrt(0.5 * (sea.ripR + lostVar(15))); }   /* of all the waves, on one axis */
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Patch {
  let A = marks[2u * (kind.first + i)]; let B = marks[2u * (kind.first + i) + 1u]; var lo = A.xyz; var hi = B.xyz; let up = kind.up > 0.5; let under = cam.isUnder > 0.5;
  /* only what stands on the side of the water where these rays go */
  if (up != under) { lo.y = max(lo.y, B.w - 0.3); } else { hi.y = min(hi.y, B.w + 0.3); }
  var a = vec2f(9.0); var b = vec2f(-9.0); var far = 0.0; let eye = select(cam.eye, cam.eyeB, up);
  for (var k = 0u; k < 8u; k++){
    let p = select(lo, hi, vec3<bool>((k & 1u) > 0u, (k & 2u) > 0u, (k & 4u) > 0u)); var q: vec4f;
    if (up) { q = cam.vPb * vec4f(p, 1.0); } else { q = cam.vPa * vec4f(cam.eye + oceanBend(p - cam.eye, cam.bendH), 1.0); }
    far = max(far, distance(p, eye));
    if (q.w < 0.05) { a = vec2f(-1.0); b = vec2f(1.0); } else { a = min(a, q.xy / q.w); b = max(b, q.xy / q.w); }
  }
  let near = max(length(max(max(lo - eye, eye - hi), vec3f(0.0))), 0.05); let d = normalize(0.5 * (lo + hi) - eye); let ci = max(abs(d.y), 0.02);
  /* how far aside the waves throw a ray: twice their slope for a reflected one, by Snell for a refracted one; and only on the way behind the surface */
  let n = select(0.75, 1.33, under); let ct = sqrt(max(1.0 - n * n * (1.0 - ci * ci), 0.04)); let turn = select(min(max(abs(1.0 - n * ci / ct), abs(ct - n * ci)), 2.0), 2.0, up);
  let after = clamp(1.0 - abs(cam.eye.y) / (ci * max(far, 0.1)), 0.05, 1.0); let many = mix(2.4, 3.2, clamp(log2(max(A.w, 1.0)) / 7.0, 0.0, 1.0));   /* a bright thing is noticed by a smaller share of the rays */
  let t = vec2f(length(cam.right), length(cam.up)) * (cam.objP.z * cam.objP.y * 0.5 / length(cam.up)); let pad = 1.3 * (many * slopesAll() * turn * after + 0.01) / t + 0.06;
  let c = vec2f(f32(v == 1u || v == 2u || v == 4u), f32(v == 2u || v == 4u || v == 5u)); var o: Patch;
  o.at = vec4f(mix(a - pad, b + pad, c), 0.0, select(1.0, 0.0, any(lo > hi)));
  if (any(lo > hi)) { o.at = vec4f(2.0, 2.0, 0.0, 1.0); }
  o.at.y = -o.at.y;
  o.ways = select(vec4f(1.0 / (0.98 * near), 1.02 * far, 0.0, 0.0), vec4f(0.0, 0.0, 1.0 / (0.98 * near), 1.02 * far), up);
  return o;
}
@fragment fn fs(q: Patch) -> @location(0) vec4f { return q.ways; }
@group(0) @binding(AUTO) var marksT: texture_2d<f32>;
@group(0) @binding(AUTO) var<storage, read_write> nodesOut: array<vec4f>;
fn marked(q: vec4f) -> vec4f {
  let p = q.xy / max(q.w, 1e-3);
  if (q.w <= 0.0 || any(abs(p) > vec2f(1.1))) { return vec4f(0.0); }
  let n = vec2f(textureDimensions(marksT)); return textureLoad(marksT, vec2i(clamp((0.5 + 0.5 * p) * n, vec2f(0.0), n - 1.0)), 0);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) q: vec3u) {
  if (any(q.xy > vec2u(cam.grid))) { return; }
  let o = 4u * (q.y * u32(cam.nodesW) + q.x); let P = nodesOut[o].xyz; let d = distance(P, cam.eye); let cell = min(nodesOut[o + 1u].w, max(0.5 * d, 1.0));   /* the step at the last row, at the horizon, is tens of kilometres: with all of it the marks of near rocks reached there */
  let a = marked(cam.vPa * vec4f(P, 1.0)).xy; let b = marked(cam.vPb * vec4f(P, 1.0)).zw; var r = vec4f(1e4, 0.0, 1e4, 0.0);
  if (b.x > 0.0 && b.y + cell > d) { r.x = max(1.0 / b.x - d - cell, 0.0); r.y = b.y - d + cell; }
  if (a.x > 0.0 && a.y + cell > d) { r.z = max(1.0 / a.x - d - 0.2 - cell, 0.0); r.w = a.y - d + cell; }
  nodesOut[o + 2u] = r;
}
