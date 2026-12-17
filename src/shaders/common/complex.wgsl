/* Комплексные числа как пары (Re, Im): общие для спектра и FFT. */
fn cmul(a: vec2<f32>, b: vec2<f32>) -> vec2<f32> { return vec2<f32>(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
fn imul(z: vec2<f32>) -> vec2<f32> { return vec2<f32>(-z.y, z.x); }
