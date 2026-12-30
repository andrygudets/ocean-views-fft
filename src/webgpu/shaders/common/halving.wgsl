/* What the surface of the water (scene/split.wgsl) and the floor (scene/floorsplit.wgsl) have in common: right triangles halved by the middle of the longest side.
   The worth of a middle is the most that is found in a disc around it; the disc of a middle holds those of all the middles that hang on it, so the worth falls with every halving */
const SPLIT_DISC: f32 = 2.4143;     /* 1 / (√2 − 1), of half of the longest side */
const SPLIT_OUT: f32 = 0.6;        /* a new corner stands at its own place from the worth 1 + this on */
const SPLIT_LEAST: f32 = 8.0;       /* nor shorter than this, pixels: finer ones show nothing more */
const FIELD_ALL: u32 = 87381u;      /* places of a cascade in the field, all its levels: 256² + 128² + … + 1 */
/* The place of the square p of the level l in the field of the layer c: the largest values in every square of 1, 2, 4… cells, 256² of them at first */
fn fieldAt(c: u32, l: u32, p: vec2u) -> u32 { return c * FIELD_ALL + (262144u - (262144u >> (2u * l))) / 3u + p.y * (256u >> l) + p.x; }
/* d — from the corner across from the longest side to the middle of that side; d turned by 90°: from the middle to the first end */
fn turned(d: vec2i) -> vec2i { return vec2i(-d.y, d.x); }
/* May a ball around c, m, be seen by the view v at all: not one side of it leaves it out. By it the first triangles behind the eye and beside the frame are dropped before anything is counted for them */
fn ballInView(v: mat4x4f, c: vec3f, r: f32) -> bool {
  let p = transpose(v); return !(beyond(p[0] - p[3], c, c, c, r) || beyond(-p[0] - p[3], c, c, c, r) || beyond(p[1] - p[3], c, c, c, r) || beyond(-p[1] - p[3], c, c, c, r) || beyond(-p[3], c, c, c, r));
}
/* Do all three corners stand beyond the plane n by more than m, metres */
fn beyond(n: vec4f, a: vec3f, b: vec3f, c: vec3f, m: f32) -> bool { let k = m * length(n.xyz); return dot(n, vec4f(a, 1.0)) > k && dot(n, vec4f(b, 1.0)) > k && dot(n, vec4f(c, 1.0)) > k; }
