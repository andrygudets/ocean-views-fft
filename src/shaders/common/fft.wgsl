/* Общее для проходов обратного FFT Стокхема с радиксом 4 (один проход — две ступени радикса 2).
   Выход idx на ступени длины s = сумма по m = 0..3 от w^m * in[base + m*N/4], w = e^{i*theta}. */
fn fftBase(idx: i32, s: i32) -> i32 { let q = s / 4; return (idx / s) * q + idx % q; }
struct Tw { w1: vec2<f32>, w2: vec2<f32>, w3: vec2<f32> }
fn fftTw(idx: i32, s: i32) -> Tw {
  let th = 6.283185307179586 * f32(idx % s) / f32(s);
  let w1 = vec2<f32>(cos(th), sin(th));
  let w2 = cmul(w1, w1);
  let w3 = cmul(w2, w1);
  return Tw(w1, w2, w3);
}
/* бабочка для vec4 = две комплексные пары */
fn fftB(a0: vec4<f32>, a1: vec4<f32>, a2: vec4<f32>, a3: vec4<f32>, w: Tw) -> vec4<f32> {
  return vec4<f32>(a0.xy + cmul(w.w1, a1.xy) + cmul(w.w2, a2.xy) + cmul(w.w3, a3.xy),
                   a0.zw + cmul(w.w1, a1.zw) + cmul(w.w2, a2.zw) + cmul(w.w3, a3.zw));
}
