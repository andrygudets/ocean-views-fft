uniform sampler2D uH0;                     /* initial spectrum of the cascades, a 3N x N atlas */
/* Time and drift — in integers, so that the phase does not lose precision over a long session: wave frequencies are
   rounded to multiples of 2π/4096 s, time — ticks of 1/4096 s modulo 2^24 (period 4096 s), drift by the current D — a
   fraction of the tile × 2^24.
   Phase = 2π · (n·t mod 2^24) / 2^24 exactly: the uint multiplication goes modulo 2^32, and 2^24 divides it. */
uniform uint uTimeQ;
uniform uvec2 uDriftQ1, uDriftQ2, uDriftQ3;   /* D in tile coordinates of each cascade, modulo 1, × 2^24 */
uniform vec2 uTile1, uTile2, uTile3;       /* tiles of the cascades (common/config.js, TILES) */
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;

/* Spectrum shift in time and packing of 8 real fields into 4 complex ones — for its own input ij
   (index in the third of the atlas) and tile T. */
void timePack(vec4 h0, ivec2 ij, vec2 T, uvec2 dq, bool mid, bool last, out vec4 A, out vec4 B){
  vec2 K = kvecT(ij, T);
  float k = length(K);
  uint nw = uint(floor(omega(k) * (4096.0 / 6.283185307179586) + 0.5));   /* frequency in fractions of 2π/4096 s */
  float ph = float((nw * uTimeQ) & 0xFFFFFFu) * (6.283185307179586 / 16777216.0);
  vec2 e = vec2(cos(ph), sin(ph));
  vec2 h = cmul(h0.xy, vec2(e.x, -e.y)) + cmul(h0.zw, e);   /* exp(-iωt): the wave runs along K, that is, along the wind */
  /* The surface current carries the waves too (Doppler shift ω + K·u): the whole field is shifted by the accumulated
     drift D (the same as for foam and ripples, simulate.js), factor exp(-iK·D). Without it, foam and ripples, which
     travel on the current, would slide over the waves. Displacements, slopes and the Jacobian below are linear in h,
     so a factor on h is enough. The sign is checked in numpy: the shift is along the wind. */
  ivec2 mk = ivec2(ij.x < N / 2 ? ij.x : ij.x - N, ij.y < N / 2 ? ij.y : ij.y - N);   /* phase of the cell — in tile coordinates */
  float pd = float((uint(mk.x) * dq.x + uint(mk.y) * dq.y) & 0xFFFFFFu) * (6.283185307179586 / 16777216.0);   /* K·D */
  h = cmul(h, vec2(cos(pd), -sin(pd)));
  /* The displacement is read with a cubic B-spline, which smooths: the spectrum is divided by what the spline keeps of each wave at the texels, and the spline goes exactly through them.
     The middle cascade already makes up for the bilinear fetch (init.frag): that is taken back. The slopes and the Jacobian stay as they are */
  vec2 fm = vec2(mk) * (3.14159265 / float(N)), cs = (2.0 + cos(2.0 * fm)) / 3.0;
  float g = 1.0 / (cs.x * cs.y);
  if (mid){ vec2 sc = vec2(mk.x == 0 ? 1.0 : sin(fm.x) / fm.x, mk.y == 0 ? 1.0 : sin(fm.y) / fm.y); g *= sc.x * sc.x * sc.y * sc.y; }
  float ik = (k > 1e-6) ? 1.0 / k : 0.0;
  vec2 ih = imul(h);
  vec2 dx  = ih * (-K.x * ik);
  vec2 dz  = ih * (-K.y * ik);
  vec2 sx  = ih * K.x;
  vec2 sz  = ih * K.y;
  vec2 jxx = h * (K.x * K.x * ik);
  vec2 jzz = h * (K.y * K.y * ik);
  vec2 jxz = h * (K.x * K.y * ik);
  /* A — displacements and λJxz (precision: displacements in mm near the camera), B — slopes and Jacobian (16 bits is enough) */
  A = vec4((h + imul(dx)) * g, dz * g + imul(jxz));
  float lt = last ? sqrt(1.0 - smoothstep(1.9635, 3.1416, k)) : 1.0;   /* the light takes the shorter ones from the ripples (shortShare, common/ocean/spectrum.js) */
  B = vec4((sx + imul(sz)) * lt,  jxx + imul(jzz));
}

/* First FFT pass along X (radix 4) with the time shift: each of the 4 butterfly inputs
   is taken from h0 and shifted in time by its own wave vector. There is no separate time pass. */
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy);
  int c0 = (ij.x / N) * N;                 /* start of the third of its own cascade */
  vec2 T = (c0 == 0) ? uTile1 : (c0 == N ? uTile2 : uTile3);
  uvec2 dq = (c0 == 0) ? uDriftQ1 : (c0 == N ? uDriftQ2 : uDriftQ3);
  int idx = ij.x - c0;
  int base = fftBase(idx, 4);
  vec2 w1, w2, w3;
  fftTw(idx, 4, w1, w2, w3);
  vec4 A[4], B[4];
  for (int m = 0; m < 4; m++){
    ivec2 li = ivec2(base + m * (N / 4), ij.y);   /* its own input index in the third */
    timePack(texelFetch(uH0, ivec2(c0 + li.x, li.y), 0), li, T, dq, c0 == N, c0 == 2 * N, A[m], B[m]);
  }
  o0 = fftB(A[0], A[1], A[2], A[3], w1, w2, w3);
  o1 = fftB(B[0], B[1], B[2], B[3], w1, w2, w3);
}
