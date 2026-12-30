/* Coral sand near by: a tile SAND_SIDE m wide, drawn once (webgl/scene/floortex.js), closed over its edges. Pieces of dead corals lie half in the sand: branches that branch again, each part smaller than the one before it and broken anywhere,
   round lumps, flakes of algae and shells. Each piece has its rank, 0…1: where the sand is as rich as d, those with a rank below d are seen (common/sand.glsl), so one tile gives clean sand and a bed of rubble alike. Of two pieces
   at one place the one of the lower rank counts */
const float SLOPE = 1.6;        /* the slope that counts as 1, the same in common/sand.glsl */
/* Pairs, as they are packed (webgl/engine/pack.js) */
layout(location = 0) out vec2 oPieceG;   /* slope of the piece */
layout(location = 1) out vec2 oPieceT;   /* its tone; its rank, 1 — none lies here */
layout(location = 2) out vec2 oSandG;    /* slope of the bare sand */
layout(location = 3) out vec2 oSandT;    /* tone of its grains; rank of the piece whose foot is near: there it is darker */
uvec2 cellQ(ivec2 c, int n, int k){ c = ((c % n) + n) % n; return uvec2(c + ivec2(1 + 977 * k, 1 + 331 * k)) * uvec2(HK1, HK2); }
vec2 rnd(uvec2 q, int i){ return hash22Q(q + uvec2(i) * uvec2(71u * HK1, 29u * HK2)); }
float rankNow, footNow; vec2 slopeNow; float toneNow;
/* One stick from a to b, m, as thick as r0…r1: p — the place, sunk — how deep its axis lies */
void stick(vec2 p, vec2 a, vec2 b, float r0, float r1, float sunk, float rank, float tone){
  vec2 v = b - a, w = p - a;
  float t = clamp(dot(w, v) / max(dot(v, v), 1e-9), 0.0, 1.0), r = mix(r0, r1, t), side = sqrt(max(r * r - sunk * sunk, 0.0));   /* half its width at the level of the sand */
  w -= t * v;
  float d = length(w);
  if (r > 0.0022 && d < 1.2 * side + 0.0008) footNow = min(footNow, rank);
  if (d >= side || rank >= rankNow) return;
  rankNow = rank; toneNow = tone;
  slopeNow = -w / max(sqrt(r * r - d * d), 0.35 * r);
}
/* The pieces of one size: n cells along the tile, one piece a cell, long — its length by the cell; low — the lowest rank */
void pieces(vec2 p, int n, int k, vec2 size, float low){
  float cell = SAND_SIDE / float(n);
  ivec2 c0 = ivec2(floor(p / cell));
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    ivec2 c = c0 + ivec2(i, j);
    uvec2 q = cellQ(c, n, k);
    vec2 h0 = rnd(q, 0), h1 = rnd(q, 1), h2 = rnd(q, 2), h3 = rnd(q, 3);
    float len = cell * mix(size.x, size.y, h1.x * h1.x), ang = 6.28318 * h1.y, rank = mix(low, 0.97, h2.x), tone = h2.y;
    vec2 at = (vec2(c) + 0.2 + 0.6 * h0) * cell, x = p - at;
    if (dot(x, x) > 1.3 * len * len) continue;
    if (k == 3){ vec2 e = vec2(cos(ang), sin(ang)); stick(x, -0.2 * len * e, 0.2 * len * e, 0.42 * len, 0.36 * len, 0.2 * len, rank, tone); continue; }   /* a flake */
    if (h3.x < 0.13){   /* a lump: thick short sticks grown together */
      for (int m = 0; m < 4; m++){
        vec2 a = rnd(q, 10 + m) - 0.5, b = rnd(q, 20 + m) - 0.5;
        stick(x, 0.35 * len * a, 0.35 * len * (a + b), 0.2 * len, 0.15 * len, 0.09 * len, rank, tone);
      }
      continue;
    }
    /* a branch: three crooked parts; from the end of each one a side branch may go, and from that a smaller one */
    float r = len * mix(0.085, 0.15, h3.y), sunk = r * mix(0.0, 0.7, rnd(q, 4).x);
    vec2 a = -0.45 * len * vec2(cos(ang), sin(ang));
    for (int m = 0; m < 3; m++){
      vec2 h = rnd(q, 30 + m), g = rnd(q, 40 + m), s = rnd(q, 50 + m);
      ang += 0.8 * (h.x - 0.5);
      vec2 b = a + 0.3 * len * vec2(cos(ang), sin(ang));
      float r1 = r * 0.88;
      stick(x, a, b, r, r1, sunk, rank, tone);
      if (h.y < 0.6){
        float t = ang + (g.x < 0.5 ? -1.0 : 1.0) * mix(0.6, 1.2, g.y);
        vec2 e = b + len * mix(0.13, 0.27, s.x) * vec2(cos(t), sin(t));
        stick(x, b, e, 0.72 * r1, 0.55 * r1, sunk * 0.7, rank, tone);
        if (s.y < 0.5){ t += g.y < 0.5 ? 0.9 : -0.9; stick(x, mix(b, e, 0.6), mix(b, e, 0.6) + 0.11 * len * vec2(cos(t), sin(t)), 0.45 * r1, 0.35 * r1, sunk * 0.4, rank, tone); }
      }
      a = b; r = r1;
    }
  }
}
/* Gradient noise closed over n cells */
float closed(vec2 u, int n, int k){
  vec2 x = u * float(n), f = fract(x), w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec2 c = ivec2(floor(x));
  float v[4];
  for (int i = 0; i < 4; i++){ vec2 o = vec2(i & 1, i >> 1); v[i] = dot(rnd(cellQ(c + ivec2(o), n, 7 + k), 5) * 2.0 - 1.0, f - o); }
  return mix(mix(v[0], v[1], w.x), mix(v[2], v[3], w.x), w.y);
}
float sandH(vec2 u){ return 0.016 * closed(u, 9, 0) + 0.006 * closed(u, 23, 1) + 0.0026 * closed(u, 90, 2) + 0.0015 * closed(u, 230, 3); }   /* m: dents and mounds, clots, coarse grains */
void main(){
  vec2 u = gl_FragCoord.xy / SAND_N, p = u * SAND_SIDE, grain = rnd(cellQ(ivec2(gl_FragCoord.xy), int(SAND_N), 9), 6);
  rankNow = footNow = 1.0; slopeNow = vec2(0.0); toneNow = 0.6;
  pieces(p, 8, 0, vec2(0.45, 0.95), 0.33);
  pieces(p, 20, 1, vec2(0.45, 1.0), 0.05);
  pieces(p, 52, 2, vec2(0.45, 1.0), 0.0);
  pieces(p, 150, 3, vec2(0.3, 0.7), 0.1);
  float e = 0.5 / SAND_N;
  vec2 g = vec2(sandH(u + vec2(e, 0.0)) - sandH(u - vec2(e, 0.0)), sandH(u + vec2(0.0, e)) - sandH(u - vec2(0.0, e))) / (2.0 * e * SAND_SIDE);
  if (rankNow < 1.0) slopeNow += 0.5 * (grain - 0.5);   /* pores */
  oPieceG = 0.5 + 0.5 * clamp(slopeNow / SLOPE, -1.0, 1.0); oPieceT = vec2(toneNow, rankNow);
  oSandG = 0.5 + 0.5 * clamp(g / SLOPE, -1.0, 1.0); oSandT = vec2(grain.x > 0.975 ? 1.0 : grain.x < 0.02 ? 0.0 : 0.42 + 0.16 * grain.y, footNow);
}
