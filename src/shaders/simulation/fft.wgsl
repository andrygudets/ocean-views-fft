/* Средний проход обратного FFT (Стокхем, радикс 4: две ступени радикса 2) по атласу обоих каскадов. */
struct FftP { a: vec4<f32> };   /* uHoriz, uSub, 0, 0 */
@group(0) @binding(0) var<uniform> P: FftP;
@group(0) @binding(1) var uIn0: texture_2d<f32>;
@group(0) @binding(2) var uIn1: texture_2d<f32>;
struct Out { @location(0) o0: vec4<f32>, @location(1) o1: vec4<f32> }

/* Средний проход FFT по атласу 2N x N: оба каскада рядом, каскад — по половине x.
   Вдоль X индекс свой в половине (x mod N), вдоль Z — y. */
@fragment fn fs(@builtin(position) pos: vec4<f32>) -> Out {
  let ij = vec2<i32>(vec2<i32>(pos.xy));
  let horiz = i32(P.a.x);
  let sub = i32(P.a.y);
  let c0 = (ij.x / N) * N;                 /* начало половины своего каскада */
  let isH = horiz == 1;
  let idx = select(ij.y, ij.x - c0, isH);
  let base = fftBase(idx, sub);
  let w = fftTw(idx, sub);
  let p0 = select(vec2<i32>(ij.x, base), vec2<i32>(c0 + base, ij.y), isH);
  let st = select(vec2<i32>(0, N / 4), vec2<i32>(N / 4, 0), isH);
  let o0 = fftB(textureLoad(uIn0, p0, 0), textureLoad(uIn0, p0 + st, 0),
                textureLoad(uIn0, p0 + 2 * st, 0), textureLoad(uIn0, p0 + 3 * st, 0), w);
  let o1 = fftB(textureLoad(uIn1, p0, 0), textureLoad(uIn1, p0 + st, 0),
                textureLoad(uIn1, p0 + 2 * st, 0), textureLoad(uIn1, p0 + 3 * st, 0), w);
  return Out(o0, o1);
}
