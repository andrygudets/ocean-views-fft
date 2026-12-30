/* Which pieces of the floor stand in the view, and how fine: all the periods of 128 m around the eye are asked at once. A near one falls into pieces of 32 m with three levels of detail, a far one is drawn whole (common/scene/floormesh.js).
   The answer: for every mesh a list of places and in calls, the numbers of its indirect call, how many there are */
struct Look { bent: f32, range: f32, span: vec2f, meshes: u32, variants: u32, whole: f32 }   /* bent — 1: for the picture that the water looks into, by the wider camera and bent rays; range — how far, m; span — between which heights the ground lies, m;
   meshes — how many meshes there are, the last one is that of a whole period; variants — 1 or 16: pieces with coral heads differ; whole — from where on a period is drawn whole, m */
@group(0) @binding(AUTO) var<uniform> look: Look;
@group(0) @binding(AUTO) var<storage, read_write> piecesOut: array<vec2f>;
@group(0) @binding(AUTO) var<storage, read_write> calls: array<atomic<u32>>;
const PIECES: u32 = 128u;     /* places for each mesh, as in webgpu/scene/floor.js */
const PERIOD: f32 = 128.0;
/* How far a square of the side a at p is, −1 — it is not in the view */
fn seen(p: vec2f, a: f32) -> f32 {
  let up = max(cam.eye.y - look.span.y, 0.0); let e = cam.eye.xz;
  let d = length(vec3f(max(max(p.x - e.x, e.x - p.x - a), 0.0), up, max(max(p.y - e.y, e.y - p.y - a), 0.0)));
  if (d > look.range) { return -1.0; }
  var rad = length(vec3f(0.5 * a, 0.5 * a, 4.0 + 0.5 * (look.span.y - look.span.x))); var c = vec3f(p.x + 0.5 * a, 0.5 * (look.span.x + look.span.y), p.y + 0.5 * a) - cam.eye; var wide = 1.0;
  if (look.bent > 0.5) { rad *= 1.4; wide = cam.objP.z * cam.objP.y * 0.5 / length(cam.up); if (c.y + cam.bendH < 0.0) { c = oceanBend(c, cam.bendH); } }
  let far = dot(c, cam.fwd); let tx = length(cam.right); let ty = length(cam.up);
  if (far < -rad || abs(dot(c, cam.right)) / tx > far * tx * wide + rad * length(vec2f(1.0, tx * wide)) || abs(dot(c, cam.up)) / ty > far * ty * wide + rad * length(vec2f(1.0, ty * wide))) { return -1.0; }
  return d;
}
fn put(m: u32, p: vec2f) {
  let n = atomicAdd(&calls[5u * m + 1u], 1u);
  if (n < PIECES) { piecesOut[PIECES * m + n] = p; } else { atomicSub(&calls[5u * m + 1u], 1u); }
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) q: vec3u) {
  /* the picture is for an eye in the air, the floor itself for one in the water; with the lens in the surface both are drawn */
  if (cam.nearSurf < 0.5 && (look.bent > 0.5) == (cam.isUnder > 0.5)) { return; }
  let cell = q.x / 16u; let part = q.x % 16u; let first = floor((sea.org + cam.eye.xz - look.range) / PERIOD);
  let p = (first + vec2f(vec2u(cell % 8u, cell / 8u))) * PERIOD - sea.org; let d = seen(p, PERIOD);
  if (d < 0.0) { return; }
  if (d >= look.whole) { if (part == 0u) { put(look.meshes - 1u, p); } return; }
  let at = p + 32.0 * vec2f(vec2u(part % 4u, part / 4u)); let near = seen(at, 32.0);
  if (near < 0.0) { return; }
  put(3u * (part % look.variants) + select(select(2u, 1u, near < 55.0), 0u, near < 20.0), at);
}
