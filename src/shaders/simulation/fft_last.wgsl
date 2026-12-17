/* Последний проход FFT вдоль Z для обоих каскадов и сборка: смещение, наклоны, якобиан в 4 цели. */
struct FftLastP { a: vec4<f32> };   /* uChop, 0, 0, 0 */
@group(0) @binding(0) var<uniform> P: FftLastP;
@group(0) @binding(1) var uIn0: texture_2d<f32>;
@group(0) @binding(2) var uIn1: texture_2d<f32>;
struct Out {
  @location(0) oDisp1: vec4<f32>,   /* -λDx, h, -λDz, λJxz — крупный каскад */
  @location(1) oNrm1: vec4<f32>,    /* sx, sz, λJxx, λJzz */
  @location(2) oDisp2: vec4<f32>,   /* то же для мелкого каскада */
  @location(3) oNrm2: vec4<f32>,
}
struct Comb { d: vec4<f32>, n: vec4<f32> }

/* Сборка: смещение, наклоны, якобиан из двух комплексных пар A = (h, Dx, Dz, sx), B = (sz, Jxx, Jzz, Jxz) */
fn comb(A: vec4<f32>, B: vec4<f32>) -> Comb {
  let l = P.a.x;
  return Comb(vec4<f32>(-l * A.y, A.x, -l * A.z, l * B.w),
              vec4<f32>(A.w, B.x, l * B.y, l * B.z));
}

/* Последний проход FFT вдоль Z (ступень N) со сборкой: окно N x N, каждый фрагмент считает бабочку
   для обоих каскадов (читает обе половины атласа) и пишет 4 цели. Отдельного прохода сборки нет. */
@fragment fn fs(@builtin(position) pos: vec4<f32>) -> Out {
  let ij = vec2<i32>(vec2<i32>(pos.xy));
  let base = fftBase(ij.y, N);
  let w = fftTw(ij.y, N);
  let st = vec2<i32>(0, N / 4);
  let p = vec2<i32>(ij.x, base);
  let r = vec2<i32>(ij.x + N, base);
  let A1 = fftB(textureLoad(uIn0, p, 0), textureLoad(uIn0, p + st, 0),
                textureLoad(uIn0, p + 2 * st, 0), textureLoad(uIn0, p + 3 * st, 0), w);
  let B1 = fftB(textureLoad(uIn1, p, 0), textureLoad(uIn1, p + st, 0),
                textureLoad(uIn1, p + 2 * st, 0), textureLoad(uIn1, p + 3 * st, 0), w);
  let A2 = fftB(textureLoad(uIn0, r, 0), textureLoad(uIn0, r + st, 0),
                textureLoad(uIn0, r + 2 * st, 0), textureLoad(uIn0, r + 3 * st, 0), w);
  let B2 = fftB(textureLoad(uIn1, r, 0), textureLoad(uIn1, r + st, 0),
                textureLoad(uIn1, r + 2 * st, 0), textureLoad(uIn1, r + 3 * st, 0), w);
  let c1 = comb(A1, B1);
  let c2 = comb(A2, B2);
  return Out(c1.d, c1.n, c2.d, c2.n);
}
