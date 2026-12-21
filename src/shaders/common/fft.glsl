/* Общее для проходов обратного FFT Стокхема с радиксом 4 (один проход — две ступени радикса 2).
   Выход idx на ступени длины s = сумма по m = 0..3 от w^m * in[base + m*N/4], w = e^{i*theta}. */
/* s — степень двойки (ступени 4…N): деление и остаток — сдвигами и масками; целое деление на переменную у GPU —
   десятки инструкций. Результат тот же (проверено для s = 4…256). */
int fftBase(int idx, int s){ int ls = int(log2(float(s)) + 0.5); return ((idx >> ls) << (ls - 2)) | (idx & ((s >> 2) - 1)); }
void fftTw(int idx, int s, out vec2 w1, out vec2 w2, out vec2 w3){
  float th = 6.283185307179586 * float(idx & (s - 1)) / float(s);
  w1 = vec2(cos(th), sin(th));
  w2 = cmul(w1, w1);
  w3 = cmul(w2, w1);
}
/* бабочка для vec4 = две комплексные пары */
vec4 fftB(vec4 a0, vec4 a1, vec4 a2, vec4 a3, vec2 w1, vec2 w2, vec2 w3){
  return vec4(a0.xy + cmul(w1, a1.xy) + cmul(w2, a2.xy) + cmul(w3, a3.xy),
              a0.zw + cmul(w1, a1.zw) + cmul(w2, a2.zw) + cmul(w3, a3.zw));
}
