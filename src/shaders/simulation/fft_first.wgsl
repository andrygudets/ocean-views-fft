/* Первый проход FFT вдоль X по атласу обоих каскадов: сдвиг спектра по времени и упаковка 8 полей. */
struct FftFirstP { a: vec4<f32> };   /* Ls.x, Ls.y, uDepth, uTime */
@group(0) @binding(0) var<uniform> P: FftFirstP;
@group(0) @binding(1) var uH0: texture_2d<f32>;

struct AB { a: vec4<f32>, b: vec4<f32> }
struct Out { @location(0) o0: vec4<f32>, @location(1) o1: vec4<f32> }

/* Сдвиг спектра по времени и упаковка 8 действительных полей в 4 комплексных — для своего входа ij
   (индекс в половине атласа) и плитки L. */
fn timePack(h0: vec4<f32>, ij: vec2<i32>, L: f32) -> AB {
  let K = kvecL(ij, L);
  let k = length(K);
  let ph = omegaK(k, P.a.z) * P.a.w;
  let e = vec2<f32>(cos(ph), sin(ph));
  let h = cmul(h0.xy, vec2<f32>(e.x, -e.y)) + cmul(h0.zw, e);   /* exp(-iωt): волна бежит по K, то есть по ветру */
  let ik = select(0.0, 1.0 / k, k > 1e-6);
  let ih = imul(h);
  let dx  = ih * (-K.x * ik);
  let dz  = ih * (-K.y * ik);
  let sx  = ih * K.x;
  let sz  = ih * K.y;
  let jxx = h * (K.x * K.x * ik);
  let jzz = h * (K.y * K.y * ik);
  let jxz = h * (K.x * K.y * ik);
  return AB(vec4<f32>(h  + imul(dx),  dz  + imul(sx)),
            vec4<f32>(sz + imul(jxx), jzz + imul(jxz)));
}

/* Первый проход FFT вдоль X (ступень 4) со сдвигом по времени: каждый из 4 входов бабочки
   берётся из h0 и сдвигается по времени по своему волновому вектору. Отдельного прохода времени нет. */
@fragment fn fs(@builtin(position) pos: vec4<f32>) -> Out {
  let ij = vec2<i32>(vec2<i32>(pos.xy));
  let c0 = (ij.x / N) * N;                 /* начало половины своего каскада */
  let L = select(P.a.y, P.a.x, c0 == 0);
  let idx = ij.x - c0;
  let base = fftBase(idx, 4);
  let w = fftTw(idx, 4);
  var A: array<vec4<f32>, 4>;
  var B: array<vec4<f32>, 4>;
  for (var m: i32 = 0; m < 4; m = m + 1) {
    let li = vec2<i32>(base + m * (N / 4), ij.y);   /* свой индекс входа в половине */
    let h0 = textureLoad(uH0, vec2<i32>(c0 + li.x, li.y), 0);
    let ab = timePack(h0, li, L);
    A[m] = ab.a;
    B[m] = ab.b;
  }
  return Out(fftB(A[0], A[1], A[2], A[3], w), fftB(B[0], B[1], B[2], B[3], w));
}
