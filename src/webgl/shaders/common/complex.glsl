/* Complex numbers as pairs (Re, Im): shared by the spectrum and the FFT. */
vec2 cmul(vec2 a, vec2 b){ return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 imul(vec2 z){ return vec2(-z.y, z.x); }
