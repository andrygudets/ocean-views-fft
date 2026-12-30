/* Coral sand near by: a tile SAND_SIDE m wide, drawn once (webgl/scene/floortex.js), closed over its edges. Pieces of dead corals lie half in the sand: branches that branch again, each part smaller than the one before it and broken anywhere,
   round lumps, flakes of algae and shells. Each piece has its rank, 0…1: where the sand is as rich as d, those with a rank below d are seen (common/sand.wgsl), so one tile gives clean sand and a bed of rubble alike. Of two pieces
   at one place the one of the lower rank counts */
const SLOPE: f32 = 1.6;        /* the slope that counts as 1, the same in common/sand.wgsl */
/* Pairs, as they are packed (webgl/engine/pack.js) */
var<private> oPieceG: vec2f;   /* slope of the piece */
var<private> oPieceT: vec2f;   /* its tone; its rank, 1 — none lies here */
var<private> oSandG: vec2f;    /* slope of the bare sand */
var<private> oSandT: vec2f;    /* tone of its grains; rank of the piece whose foot is near: there it is darker */
fn cellQ(c0: vec2i, n: i32, k: i32) -> vec2u { var c = c0; c = ((c % vec2i(n)) + n) % vec2i(n); return vec2u(c + vec2i(1 + 977 * k, 1 + 331 * k)) * vec2u(HK1, HK2); }
fn rnd(q: vec2u, i: i32) -> vec2f { return hash22Q(q + u32(i) * vec2u(71u * HK1, 29u * HK2)); }
var<private> rankNow: f32; var<private> footNow: f32; var<private> slopeNow: vec2f; var<private> toneNow: f32;
/* One stick from a to b, m, as thick as r0…r1: p — the place, sunk — how deep its axis lies */
fn stick(p: vec2f, a: vec2f, b: vec2f, r0: f32, r1: f32, sunk: f32, rank: f32, tone: f32) {
  let v = b - a; var w = p - a;
  let t = clamp(dot(w, v) / max(dot(v, v), 1e-9), 0.0, 1.0); let r = mix(r0, r1, t); let side = sqrt(max(r * r - sunk * sunk, 0.0));   /* half its width at the level of the sand */
  w -= t * v;
  let d = length(w);
  if (r > 0.0022 && d < 1.2 * side + 0.0008) { footNow = min(footNow, rank); }
  if (d >= side || rank >= rankNow) { return; }
  rankNow = rank; toneNow = tone;
  slopeNow = -w / max(sqrt(r * r - d * d), 0.35 * r);
}
/* The pieces of one size: n cells along the tile, one piece a cell, long — its length by the cell; low — the lowest rank */
fn pieces(p: vec2f, n: i32, k: i32, size: vec2f, low: f32) {
  let cell = SAND_SIDE / f32(n);
  let c0 = vec2i(floor(p / cell));
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++){
    let c = c0 + vec2i(i, j);
    let q = cellQ(c, n, k);
    let h0 = rnd(q, 0); let h1 = rnd(q, 1); let h2 = rnd(q, 2); let h3 = rnd(q, 3);
    let len = cell * mix(size.x, size.y, h1.x * h1.x); var ang = 6.28318 * h1.y; let rank = mix(low, 0.97, h2.x); let tone = h2.y;
    let at = (vec2f(c) + 0.2 + 0.6 * h0) * cell; let x = p - at;
    if (dot(x, x) > 1.3 * len * len) { continue; }
    if (k == 3){ let e = vec2f(cos(ang), sin(ang)); stick(x, -0.2 * len * e, 0.2 * len * e, 0.42 * len, 0.36 * len, 0.2 * len, rank, tone); continue; }   /* a flake */
    if (h3.x < 0.13){   /* a lump: thick short sticks grown together */
      for (var m = 0; m < 4; m++){
        var a = rnd(q, 10 + m) - 0.5; let b = rnd(q, 20 + m) - 0.5;
        stick(x, 0.35 * len * a, 0.35 * len * (a + b), 0.2 * len, 0.15 * len, 0.09 * len, rank, tone);
      }
      continue;
    }
    /* a branch: three crooked parts; from the end of each one a side branch may go, and from that a smaller one */
    var r = len * mix(0.085, 0.15, h3.y); let sunk = r * mix(0.0, 0.7, rnd(q, 4).x);
    var a = -0.45 * len * vec2f(cos(ang), sin(ang));
    for (var m = 0; m < 3; m++){
      let h = rnd(q, 30 + m); let g = rnd(q, 40 + m); let s = rnd(q, 50 + m);
      ang += 0.8 * (h.x - 0.5);
      let b = a + 0.3 * len * vec2f(cos(ang), sin(ang));
      let r1 = r * 0.88;
      stick(x, a, b, r, r1, sunk, rank, tone);
      if (h.y < 0.6){
        var t = ang + (select(1.0, -1.0, g.x < 0.5)) * mix(0.6, 1.2, g.y);
        let e = b + len * mix(0.13, 0.27, s.x) * vec2f(cos(t), sin(t));
        stick(x, b, e, 0.72 * r1, 0.55 * r1, sunk * 0.7, rank, tone);
        if (s.y < 0.5){ t += select(-0.9, 0.9, g.y < 0.5); stick(x, mix(b, e, 0.6), mix(b, e, 0.6) + 0.11 * len * vec2f(cos(t), sin(t)), 0.45 * r1, 0.35 * r1, sunk * 0.4, rank, tone); }
      }
      a = b; r = r1;
    }
  } }
}
/* Gradient noise closed over n cells */
fn closed(u: vec2f, n: i32, k: i32) -> f32 {
  let x = u * f32(n); let f = fract(x); let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let c = vec2i(floor(x));
  var v: array<f32, 4>;
  for (var i = 0; i < 4; i++){ let o = vec2f(vec2i(i & 1, i >> 1)); v[i] = dot(rnd(cellQ(c + vec2i(o), n, 7 + k), 5) * 2.0 - 1.0, f - o); }
  return mix(mix(v[0], v[1], w.x), mix(v[2], v[3], w.x), w.y);
}
fn sandH(u: vec2f) -> f32 { return 0.016 * closed(u, 9, 0) + 0.006 * closed(u, 23, 1) + 0.0026 * closed(u, 90, 2) + 0.0015 * closed(u, 230, 3); }   /* m: dents and mounds, clots, coarse grains */
fn paint() {
  let u = pixel.xy / SAND_N; let p = u * SAND_SIDE; let grain = rnd(cellQ(vec2i(pixel.xy), i32(SAND_N), 9), 6);
  footNow = 1.0; rankNow = footNow; slopeNow = vec2f(0.0); toneNow = 0.6;
  pieces(p, 8, 0, vec2f(0.45, 0.95), 0.33);
  pieces(p, 20, 1, vec2f(0.45, 1.0), 0.05);
  pieces(p, 52, 2, vec2f(0.45, 1.0), 0.0);
  pieces(p, 150, 3, vec2f(0.3, 0.7), 0.1);
  let e = 0.5 / SAND_N;
  let g = vec2f(sandH(u + vec2f(e, 0.0)) - sandH(u - vec2f(e, 0.0)), sandH(u + vec2f(0.0, e)) - sandH(u - vec2f(0.0, e))) / (2.0 * e * SAND_SIDE);
  if (rankNow < 1.0) { slopeNow += 0.5 * (grain - 0.5); }   /* pores */
  oPieceG = 0.5 + 0.5 * clamp(slopeNow / SLOPE, vec2f(-1.0), vec2f(1.0)); oPieceT = vec2f(toneNow, rankNow);
  oSandG = 0.5 + 0.5 * clamp(g / SLOPE, vec2f(-1.0), vec2f(1.0)); oSandT = vec2f(select(select(0.42 + 0.16 * grain.y, 0.0, grain.x < 0.02), 1.0, grain.x > 0.975), footNow);
}
struct Out { @location(0) oPieceG: vec2f, @location(1) oPieceT: vec2f, @location(2) oSandG: vec2f, @location(3) oSandT: vec2f }
@fragment fn fs(@builtin(position) at: vec4f) -> Out { pixel = at; paint(); return Out(oPieceG, oPieceT, oSandG, oSandT); }
