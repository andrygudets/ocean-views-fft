/* Inverse FFT of a line of 256 numbers, radix 4. The whole line lies in the memory of a workgroup of 64: an invocation takes four numbers of a step. Two lines go at once, la and lb, each holds two complex numbers a place.
   Whoever calls it puts the number i of the line at rev4(i), waits at a barrier, calls fftLines and finds the answer in its natural order */
var<workgroup> la: array<vec4f, 256>;
var<workgroup> lb: array<vec4f, 256>;
fn rev4(i: u32) -> u32 { return ((i & 3u) << 6u) | ((i & 12u) << 2u) | ((i >> 2u) & 12u) | (i >> 6u); }
struct Four { a: vec4f, b: vec4f, c: vec4f, d: vec4f }
fn butterfly(x0: vec4f, x1: vec4f, x2: vec4f, x3: vec4f, w1: vec2f, w2: vec2f, w3: vec2f) -> Four {
  let a1 = vec4f(cmul(w1, x1.xy), cmul(w1, x1.zw)); let a2 = vec4f(cmul(w2, x2.xy), cmul(w2, x2.zw)); let a3 = vec4f(cmul(w3, x3.xy), cmul(w3, x3.zw));
  let s = x0 + a2; let d = x0 - a2; let e = a1 + a3; let q = a1 - a3; let f = vec4f(-q.y, q.x, -q.w, q.z);
  return Four(s + e, d + f, s - e, d - f);
}
fn fftLines(i: u32, two: bool) {
  for (var q = 0u; q < 8u; q += 2u) {
    let h = 1u << q; let j = i & (h - 1u); let b = ((i >> q) << (q + 2u)) | j; let t = 6.283185307179586 * f32(j) / f32(h << 2u);
    let w1 = vec2f(cos(t), sin(t)); let w2 = cmul(w1, w1); let w3 = cmul(w2, w1);
    let A = butterfly(la[b], la[b + h], la[b + 2u * h], la[b + 3u * h], w1, w2, w3);
    la[b] = A.a; la[b + h] = A.b; la[b + 2u * h] = A.c; la[b + 3u * h] = A.d;
    if (two) {
      let B = butterfly(lb[b], lb[b + h], lb[b + 2u * h], lb[b + 3u * h], w1, w2, w3);
      lb[b] = B.a; lb[b + h] = B.b; lb[b + 2u * h] = B.c; lb[b + 3u * h] = B.d;
    }
    workgroupBarrier();
  }
}
