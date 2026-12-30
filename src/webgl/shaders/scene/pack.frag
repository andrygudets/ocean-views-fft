/* A block of 4 × 4 texels in 16 bytes, for a texture that never changes (webgl/engine/pack.js). uHow 0 — BC7, four channels: of its forms the one of a line through all four (mode 6) and the one of a line through three with the fourth by itself
   (mode 5, any of the four may be that one), whichever is nearer; 1 — BC5, red and green, each by itself. The bits of both formats: Khronos Data Format Specification */
uniform highp sampler2DArray uFrom;
uniform int uLayer, uLevel, uHow;
out highp uvec4 oBits;
vec4 X[16];                    /* the texels, 0…255 */
uvec4 bits = uvec4(0u);
int at = 0;
void put(int v, int n){
  int w = at >> 5, s = at & 31;
  bits[w] |= uint(v) << s;
  if (s + n > 32) bits[w + 1] |= uint(v) >> (32 - s);
  at += n;
}
/* The ends of the line that goes best through the texels in the channels of m */
void line(vec4 m, out vec4 a, out vec4 b){
  vec4 c = vec4(0.0), lo = vec4(255.0), hi = vec4(0.0);
  for (int i = 0; i < 16; i++){ c += X[i] * m / 16.0; lo = min(lo, X[i]); hi = max(hi, X[i]); }
  vec4 size = (hi - lo) * m, v = size.x >= max(size.y, max(size.z, size.w)) ? vec4(1, 0, 0, 0) : size.y >= max(size.z, size.w) ? vec4(0, 1, 0, 0) : size.z >= size.w ? vec4(0, 0, 1, 0) : vec4(0, 0, 0, 1);
  for (int k = 0; k < 8; k++){
    vec4 s = vec4(0.0);
    for (int i = 0; i < 16; i++){ vec4 d = X[i] * m - c; s += d * dot(d, v); }
    float l = length(s);
    if (l < 1e-3) break;
    v = s / l;
  }
  float t0 = 0.0, t1 = 0.0;
  for (int i = 0; i < 16; i++){ float t = dot(X[i] * m - c, v); t0 = min(t0, t); t1 = max(t1, t); }
  a = clamp(c + v * t0, 0.0, 255.0); b = clamp(c + v * t1, 0.0, 255.0);
}
/* Places of the texels between the ends, 0…most, and the square of the error */
float places(vec4 m, vec4 a, vec4 b, int most, out int at16[16]){
  vec4 d = (b - a) * m;
  float dd = max(dot(d, d), 1e-6), e = 0.0;
  for (int i = 0; i < 16; i++){
    int k = int(clamp(dot(X[i] * m - a * m, d) / dd, 0.0, 1.0) * float(most) + 0.5);
    float w = floor(64.0 * float(k) / float(most) + 0.5);
    vec4 q = (floor((a * (64.0 - w) + b * w + 32.0) / 64.0) - X[i]) * m;
    at16[i] = k; e += dot(q, q);
  }
  return e;
}
/* The ends that suit these places best, by the least squares */
void better(int at16[16], int most, inout vec4 a, inout vec4 b){
  float aa = 0.0, ab = 0.0, bb = 0.0;
  vec4 p = vec4(0.0), q = vec4(0.0);
  for (int i = 0; i < 16; i++){ float t = float(at16[i]) / float(most), s = 1.0 - t; aa += s * s; ab += s * t; bb += t * t; p += s * X[i]; q += t * X[i]; }
  float det = aa * bb - ab * ab;
  if (det < 1e-3) return;
  a = clamp((p * bb - q * ab) / det, 0.0, 255.0); b = clamp((q * aa - p * ab) / det, 0.0, 255.0);
}
vec4 whole7(vec4 v){ vec4 q = floor(v * 127.0 / 255.0 + 0.5); return q * 2.0 + floor(q / 64.0); }                 /* 7 bits a channel, as they are read */
vec4 whole7p(vec4 v){                                                                                               /* 7 bits and one more, the same for all four */
  vec4 e = clamp(floor(v / 2.0 + 0.5), 0.0, 127.0) * 2.0, o = clamp(floor((v - 1.0) / 2.0 + 0.5), 0.0, 127.0) * 2.0 + 1.0;
  return dot(e - v, e - v) <= dot(o - v, o - v) ? e : o;
}
vec4 turned(vec4 v, int r){ return r == 0 ? v : r == 1 ? v.agbr : r == 2 ? v.rabg : v.rgab; }                       /* its own inverse */
void turnAll(int r){ for (int i = 0; i < 16; i++) X[i] = turned(X[i], r); }

struct Ends { vec4 a, b; int at16[16]; float e; };
Ends fit(vec4 m, int most, int form){
  Ends r; r.e = 1e12;
  vec4 a, b;
  line(m, a, b);
  for (int k = 0; k < 3; k++){
    vec4 qa = form == 6 ? whole7p(a) : form == 5 ? whole7(a) : floor(a + 0.5), qb = form == 6 ? whole7p(b) : form == 5 ? whole7(b) : floor(b + 0.5);
    int now[16];
    float e = places(m, qa, qb, most, now);
    if (e < r.e){ r.e = e; r.a = qa; r.b = qb; r.at16 = now; }
    better(now, most, a, b);
  }
  return r;
}
/* The first place has its highest bit 0, it is not written: else the ends change sides */
void first(inout Ends r, int most){
  if (r.at16[0] <= most / 2) return;
  vec4 t = r.a; r.a = r.b; r.b = t;
  for (int i = 0; i < 16; i++) r.at16[i] = most - r.at16[i];
}
void bc7(){
  Ends six = fit(vec4(1.0), 15, 6), rgb, own;
  int best = -1;
  float e = six.e;
  for (int r = 0; r < 4 && e > 0.0; r++){
    turnAll(r);
    Ends c = fit(vec4(1, 1, 1, 0), 3, 5), w = fit(vec4(0, 0, 0, 1), 3, 8);
    if (c.e + w.e < e){ e = c.e + w.e; best = r; rgb = c; own = w; }
    turnAll(r);
  }
  if (best < 0){
    first(six, 15);
    put(64, 7);
    for (int c = 0; c < 4; c++){ put(int(six.a[c]) >> 1, 7); put(int(six.b[c]) >> 1, 7); }
    put(int(six.a.x) & 1, 1); put(int(six.b.x) & 1, 1);
    for (int i = 0; i < 16; i++) put(six.at16[i], i == 0 ? 3 : 4);
    return;
  }
  first(rgb, 3); first(own, 3);
  put(32, 6); put(best, 2);
  for (int c = 0; c < 3; c++){ put(int(rgb.a[c]) >> 1, 7); put(int(rgb.b[c]) >> 1, 7); }
  put(int(own.a.a), 8); put(int(own.b.a), 8);
  for (int i = 0; i < 16; i++) put(rgb.at16[i], i == 0 ? 1 : 2);
  for (int i = 0; i < 16; i++) put(own.at16[i], i == 0 ? 1 : 2);
}
void bc5(int c){
  float lo = 255.0, hi = 0.0;
  for (int i = 0; i < 16; i++){ float v = floor(X[i][c] + 0.5); lo = min(lo, v); hi = max(hi, v); }
  put(int(hi), 8); put(int(lo), 8);
  for (int i = 0; i < 16; i++){ int k = hi > lo ? int((hi - X[i][c]) / (hi - lo) * 7.0 + 0.5) : 0; put(k == 0 ? 0 : k == 7 ? 1 : k + 1, 3); }
}
void main(){
  ivec2 p = 4 * ivec2(gl_FragCoord.xy), top = textureSize(uFrom, uLevel).xy - 1;
  for (int i = 0; i < 16; i++) X[i] = floor(255.0 * texelFetch(uFrom, ivec3(min(p + ivec2(i & 3, i >> 2), top), uLayer), uLevel) + 0.5);
  if (uHow == 0) bc7(); else { bc5(0); bc5(1); }
  oBits = bits;
}
