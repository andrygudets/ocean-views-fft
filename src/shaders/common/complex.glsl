/* Комплексные числа как пары (Re, Im): общие для спектра и FFT. */
vec2 cmul(vec2 a, vec2 b){ return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 imul(vec2 z){ return vec2(-z.y, z.x); }
