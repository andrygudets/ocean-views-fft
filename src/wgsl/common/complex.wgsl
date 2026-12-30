/* Complex numbers as pairs (Re, Im): shared by the spectrum and the FFT. */
fn cmul(a: vec2f, b: vec2f) -> vec2f { return vec2f(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
fn imul(z: vec2f) -> vec2f { return vec2f(-z.y, z.x); }
