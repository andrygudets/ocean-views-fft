/* What else lives on a rock, most of it on its walls and in the shade: soft and black corals, sponges, anemones, feather stars, giant clams. Shapes as in kinds.js: f(mesh, level, sizes and colours, rnd) */
const upright = (a, q, d) => [d * Math.sin(q) * Math.cos(a), d * Math.cos(q), d * Math.sin(q) * Math.sin(a)];   /* d m from the foot, q from the vertical, a around it */
/* A small ball, m, long — how much longer than wide; skin — POLYPS. Its lowest part is open: a stalk is there or another ball */
const ball = (m, at, r, colour, cols, rows, skin, long = 1) => m.around(cols, rows, (v, a) => { const q = 2.6 * v, s = Math.sin(q); return { p: [at[0] + r * s * Math.cos(a), at[1] + long * r * Math.cos(q), at[2] + r * s * Math.sin(a)], c: lit(colour, 1.1 - 0.55 * v), skin: onSkin(skin, at[0] + r * q * Math.cos(a), at[2] + r * q * Math.sin(a)) }; });
/* A soft tree: a thick pale stalk full of water, boughs from it, twigs from them, each generation half as thick, at the ends balls of polyps. Dendronephthya, Scleronephthya; Litophyton with thin stalks; the black sun coral is a tree of this
   kind with cups for the balls. stalk — its colour; thick — radius of it at the foot, shares of R; buds — radius of a ball; spread — half the angle of the crown, rad */
function softTree(m, level, { R, H, colour, stalk, thick, buds, spread, n = [8, 6, 5] }, rnd){
  if (level > 1){ dome(m, level, { R: 0.9 * R, H, colour: lit(colour, 0.85), skin: DOTS, lobes: 16, deep: 0.35, wide: 0.42 }, rnd); return; }
  const top = [0, 0.45 * H, 0], r = thick * R;
  m.tube([[0, -0.08 * H, 0], [0.04 * R, 0.2 * H, 0], top], [r, 0.85 * r, 0.7 * r], [lit(stalk, 0.5), lit(stalk, 0.8), stalk], level ? 6 : 10, 0.3 * r, 1, SMOOTH);
  for (let i = 0; i < n[0]; i++){
    const q = spread * Math.sqrt((i + 0.3) / n[0]), a = GOLD * i + 0.6 * rnd(), k = 0.85 + 0.25 * rnd(), from = [0, H * (0.2 + 0.24 * (1 - q / spread)), 0], reach = (R * Math.sin(q) + (H - from[1]) * Math.cos(q)) * 0.62 * k, to = upright(a, q, reach).map((v, c) => v + from[c]);
    m.tube([from, to], [0.55 * r, 0.42 * r], [lit(stalk, 0.7), stalk], level ? 5 : 8, 0.2 * r, 1, SMOOTH);
    for (let j = 0; j < n[1]; j++){
      const b = a + TAU * (j + 0.5 * rnd()) / n[1], u = q + 0.75 * Math.cos(b - a), p = upright(j % 2 ? b : a + 0.5 * Math.sin(b - a), Math.max(u, 0), 0.36 * reach * (0.8 + 0.5 * rnd())).map((v, c) => v + to[c] * (0.8 + 0.2 * (j % 3) / 2));
      if (!level) m.tube([to.map(v => 0.86 * v), p], [0.32 * r, 0.24 * r], [stalk, lit(mixC(stalk, colour, 0.5), 1)], 5, 0.1 * r, 1, SMOOTH);
      for (let l = 0, few = level ? Math.ceil(0.5 * n[2]) : n[2]; l < few; l++){ const s = buds * R * (level ? 1.4 : 1) * (0.75 + 0.6 * rnd()), d = buds * R * (1 + 0.9 * rnd()), t = GOLD * l + a, y = 1 - 2 * (l + 0.5) / few, w = d * Math.sqrt(1 - y * y); ball(m, [p[0] + w * Math.cos(t), p[1] + d * y, p[2] + w * Math.sin(t)], s, lit(colour, 0.75 + 0.5 * rnd()), 7, 3, POLYPS, 0.9 + 0.7 * rnd()); }
    }
  }
}
/* Sun corals: tubes side by side, each with a flower of tentacles, open or half shut. They live without light, on walls and under ledges */
function sunCups(m, level, { R, H, colour, tip }, rnd){
  if (level > 1){ dome(m, level, { R, H, colour: mixC(colour, tip, 0.35), skin: CELLS, lobes: 14, deep: 0.3, wide: 0.4 }, rnd); return; }
  const n = 17;
  dome(m, 2, { R: 0.75 * R, H: 0.5 * H, colour: lit(colour, 0.5), skin: DOTS, lobes: 6, deep: 0.2, wide: 0.6 }, rnd);
  for (let i = 0; i < n; i++){
    const q = 1.35 * Math.sqrt((i + 0.3) / n), a = GOLD * i + 0.4 * rnd(), d = upright(a, q, 1), k = 0.85 + 0.3 * rnd(), r = 0.13 * R * (0.8 + 0.4 * rnd()), at = t => [R * k * d[0] * t, H * k * d[1] * t, R * k * d[2] * t], open = 0.5 + 0.6 * rnd();
    m.tube([at(0.35), at(0.8), at(0.98)], [0.75 * r, 0.85 * r, r], [lit(colour, 0.45), lit(colour, 0.9), colour], level ? 4 : 7, 0.02 * r);
    const u = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cross(d, u), o = at(0.98), N = level ? 5 : 11;
    m.around(2 * N, level ? 1 : 2, (v, b) => { const long = Math.round(b * N / Math.PI) % 2 ? 0.55 : 1, s = v * r * (0.4 + 1.6 * open * (v > 0.9 ? long : 0.6)), h = r * (0.12 + 0.75 * v * (1.2 - open)); return { p: o.map((c, j) => c + u[j] * s * Math.cos(-b) + w[j] * s * Math.sin(-b) + d[j] * h), c: v ? lit(tip, 0.75 + 0.3 * v) : lit(colour, 0.5), skin: onSkin(DOTS, o[0] + s, o[2] + b * r) }; });
  }
}
/* An anemone: a smooth column, blue or violet in the Indian Ocean, and over it a carpet of tentacles that lean one way with the water. more — colour of their ends */
function anemone(m, level, { R, H, colour, tip, more }, rnd){
  const edge = octaves(2, 2, 0.05, rnd);
  turned(m, level, { R, H, colour, tip: colour, skin: DOTS, rim: a => 1 + edge(a), ruffle: octaves(3, 2, 0.08 * R, rnd), section: [[0, 0.52, 0.3], [0.6, 0.6, 0.35, 1], [0.92, 0.6, 0.7], [1, 0.5, 1, 1], [0.8, 0.2, 0.85], [0.6, -0.12, 0.4, 1]] });
  if (level > 1){ m.around(...LEVEL_DOME[level], (v, a) => ({ p: [0.98 * R * v * Math.cos(a), H * (1 - 0.35 * v * v), 0.98 * R * v * Math.sin(a)], c: lit(tip, 0.9 - 0.3 * v), skin: onSkin(CELLS, R * v * Math.cos(a), R * v * Math.sin(a)) })); return; }
  const n = level ? 46 : 130, lean = TAU * rnd(), wide = level ? 1.7 : 1;
  for (let i = 0; i < n; i++){
    const s = Math.sqrt((i + 0.5) / n), a = GOLD * i, k = 0.8 + 0.4 * rnd(), x = 0.93 * R * s * Math.cos(a), z = 0.93 * R * s * Math.sin(a), l = 0.42 * H * k, o = 0.75 * s, dx = l * (o * Math.cos(a) + 0.45 * Math.cos(lean)), dz = l * (o * Math.sin(a) + 0.45 * Math.sin(lean));
    m.tube([[x, 0.55 * H, z], [x + 0.35 * dx, 0.55 * H + 0.7 * l, z + 0.35 * dz], [x + dx, 0.55 * H + l * (1.1 - 0.5 * s), z + dz]], [0.045 * R * wide, 0.042 * R * wide, 0.036 * R * wide], [lit(tip, 0.45), tip, more], level ? 3 : 4, 0.03 * R);
  }
}
/* Hollow sponges: barrels, vases, bundles of tubes: a wall that goes up, over a lip and down inside, where it is dark. count — of cups; wide — radius of a cup at its lip and narrow — at its foot, shares of R; ribs — furrows along it, deep — of them */
function hollow(m, level, { R, H, colour, count, wide, narrow, ribs, deep }, rnd){
  for (let k = 0; k < count; k++){
    if (level > 2 && k > 2) break;
    const a = GOLD * k + rnd(), r = R * wide * (0.8 + 0.4 * rnd()), h = H * (k ? 0.5 + 0.45 * rnd() : 1), d = count > 1 ? (R - r) * Math.sqrt((k + 0.4) / count) : 0, out = 0.3 * d, f = TAU * rnd(), edge = octaves(2, 2, 0.06, rnd), t = narrow / wide, S = [[0, 0.4, 0.06], [0.55, 0.45, 0.1], [0.74, 0.8, 0.3], [0.86, 1, 0.95, 1], [1, 0.985, 1.15, 1], [0.4 + 0.6 * mix(t, 1, 0.75), 0.6, 0.95], [mix(t, 1, 0.35), 0.25, 0.75], [t, -0.1, 0.35, 1]], rows = level < 2 ? S : S.filter(q => q[3] || !q[0]);
    m.within(d * Math.cos(a), 0, d * Math.sin(a), f, () => m.around([2 * Math.max(ribs, 8), Math.max(ribs, 8), 8, 6][level], rows.length - 1, (v, b) => {
      const [q, y, tone] = rows[Math.round(v * (rows.length - 1))], outside = v > 0.5, rib = outside ? deep * Math.cos(ribs * b) : 0, s = r * q * (1 + edge(b) + rib), up = Math.max(y, 0);
      return { p: [s * Math.cos(b) + out * up * up, h * (y + (y > 0.9 ? 0.04 * Math.cos(3 * b + f) : 0)), s * Math.sin(b)], c: lit(colour, tone * (1 + 1.6 * rib)), skin: onSkin(DOTS, r * b, h * y + (outside ? 0 : r)) };
    }));
  }
}
/* A lump of a sponge with chimneys, dark inside: Stylissa, Scopalina, Agelas. flat — how high it is, shares of R */
function lump(m, level, { R, colour, flat }, rnd){
  dome(m, level, { R, H: flat * R, colour, skin: DOTS, lobes: 9, deep: 0.38, wide: 0.6 }, rnd);
  if (level > 1) return;
  for (let k = 0; k < 6; k++){
    const a = GOLD * k + rnd(), q = 0.25 + 0.8 * Math.sqrt(k / 6), r = R * (0.07 + 0.05 * rnd()), s = 0.8 * R * Math.sin(q);
    m.within(s * Math.cos(a), 0.72 * flat * R * Math.cos(q), s * Math.sin(a), a, () => m.around(level ? 5 : 8, 3, (v, b) => { const [w, y, tone] = [[0, 0.1, 0.04], [0.6, 0.6, 0.08], [0.95, 1, 1.1], [2.1, -0.7, 0.85]][Math.round(3 * v)]; return { p: [r * w * Math.cos(b), r * y, r * w * Math.sin(b)], c: lit(colour, tone), skin: onSkin(DOTS, r * b, r * y) }; }));
  }
}
/* A feather star on its perch, on a ring of thin legs: arms bent up and out like a bowl, pinnules along both sides of each (COMB). tip — with a colour of its own the arms are banded */
function feather(m, level, { R, colour, tip }, rnd){
  if (level > 1){ m.around(...LEVEL_DOME[level], (v, a) => ({ p: [R * v * Math.cos(a), R * (0.15 + 0.5 * v * v) * (1 + 0.2 * Math.cos(5 * a)), R * v * Math.sin(a)], c: lit(colour, 0.5 + 0.4 * v), skin: onSkin(DOTS, R * v, a) })); return; }
  const n = level ? 18 : 30, steps = level ? 5 : 9, banded = tip !== PALE;
  for (let i = 0; i < 9; i++){ const a = TAU * i / 9, x = Math.cos(a), z = Math.sin(a); m.tube([[0.04 * R * x, 0.36 * R, 0.04 * R * z], [0.16 * R * x, 0.2 * R, 0.16 * R * z], [0.2 * R * x, -0.05 * R, 0.2 * R * z]], [0.03, 0.022, 0.014].map(v => v * R), [lit(colour, 0.8), lit(colour, 0.7), lit(colour, 0.5)], level ? 3 : 4, 0.01 * R, 1, SMOOTH); }
  for (let i = 0; i < n; i++){
    const a = TAU * (i + 0.6 * rnd()) / n, k = 0.8 + 0.35 * rnd(), up = 0.35 + 0.75 * rnd(), curl = 0.7 * rnd(), side = 0.5 * (rnd() - 0.5), T = Array.from({ length: steps }, (_, j) => j / (steps - 1));
    const at = t => { const d = R * k * (t - 0.35 * curl * t * t * t), b = a + side * t; return [d * Math.cos(b), 0.34 * R + R * up * k * (0.35 * t + 0.6 * t * t - 0.45 * curl * t * t * t), d * Math.sin(b)]; };
    m.comb(T.map(at), T.map(t => 0.13 * R * Math.sqrt(Math.min(1, 6 * t + 0.1)) * (1 - 0.75 * t * t)), T.map((t, j) => lit(banded && j % 3 === 2 ? tip : colour, 0.6 + 0.6 * t)), 42 * k);
  }
}
/* A giant clam grown into the rock: two folded lips of a bright mantle with a dark slit between them, in the wavy edge of its shell. tip — colour of the edge of the mantle */
function clam(m, level, { R, colour, tip }, rnd){
  const folds = 5, f = TAU * rnd(), S = [[0.02, 0.10, 0.05, 0], [0.12, 0.14, 0.2, 0.2], [0.42, 0.30, 1, 0.6], [0.70, 0.32, 1.1, 1], [0.80, 0.27, 0, 1], [0.84, 0.20, -1, 1], [0.95, 0.16, -1, 1], [0.8, -0.2, -0.5, 0.6]];
  m.around([64, 30, 14, 8][level], S.length - 1, (v, a) => {
    const [q, y, tone, w] = S[Math.round(v * (S.length - 1))], wave = Math.sin(folds * 2 * a + f), s = R * q;
    return { p: [s * Math.cos(a) * 1.1, R * (y + 0.05 * w * Math.cos(folds * 2 * a + f)), s * Math.sin(a) * 0.52 + 0.17 * R * w * wave * Math.sign(Math.sin(a) || 1) * Math.abs(Math.sin(a))], c: tone > 0 ? lit(colour, tone) : tone < 0 ? lit([0.42, 0.38, 0.30], -tone) : tip, skin: onSkin(DOTS, s * Math.cos(a), s * Math.sin(a)) };
  });
}
/* A lyre, Ctenocella: two arms bent out of one foot in one plane, straight strings up from them */
function lyre(m, level, { R, H, colour }, rnd){
  const n = level ? 6 : 12, thick = level > 1 ? 2.4 : level ? 1.7 : 1;
  for (const s of [-1, 1]){
    const at = t => [s * R * t, H * (0.12 + 0.2 * t * t), 0.05 * R * Math.sin(4 * t)], T = [0, 0.35, 0.7, 1];
    m.tube([[0, -0.05 * H, 0], ...T.map(at)], [0.03, 0.028, 0.025, 0.022, 0.018].map(v => v * R * thick), [0.5, 0.6, 0.7, 0.8, 0.9].map(k => lit(colour, k)), 4, 0.02 * R);
    for (let i = 0; i < n; i++){ const o = at((i + 0.5) / n), h = H * (0.62 + 0.15 * rnd()) * (1 - 0.25 * (i / n) ** 2), x = 0.06 * R * (rnd() - 0.5); if (level > 2 && i % 2) continue; m.tube([o, [o[0] + x, o[1] + 0.5 * h, o[2]], [o[0] + 2 * x, o[1] + h, o[2] + x]], [0.017, 0.017, 0.013].map(v => v * R * thick), [lit(colour, 0.75), colour, lit(colour, 1.1)], 3, 0.02 * R); }
  }
}
/* Sea plumes: tall soft stems, thin twigs along both sides of each, like feathers */
function plumes(m, level, { R, H, colour }, rnd){
  const stems = 7 + Math.floor(4 * rnd()), pairs = level ? 5 : 13;
  for (let k = 0; k < stems; k++){
    const a = GOLD * k + rnd(), h = H * (0.6 + 0.4 * rnd()), out = R * (0.35 + 0.5 * rnd()), at = t => [out * Math.pow(t, 0.8) * Math.cos(a), h * t * (1 - 0.12 * t) - 0.03, out * Math.pow(t, 0.8) * Math.sin(a)], T = [0, 0.3, 0.65, 1], u = a + 1.2 + rnd();
    if (level > 1){ m.tube(T.map(at), [0.03, 0.16, 0.17, 0.05].map(v => v * R), T.map(t => lit(colour, 0.6 + 0.3 * t)), 4, 0.05 * R, 0.4); continue; }
    m.tube(T.map(at), [0.028, 0.024, 0.02, 0.012].map(v => v * R), T.map(t => lit(colour, 0.55 + 0.4 * t)), 4, 0.03 * R);
    for (let i = 0; i < pairs; i++) for (const s of [-1, 1]){ const t = 0.14 + 0.83 * (i + 0.3 * rnd()) / pairs, o = at(t), l = R * 0.44 * Math.sin(Math.PI * Math.min(0.25 + 0.7 * t, 1)) * (0.8 + 0.4 * rnd()); m.tube([o, [o[0] + s * l * Math.cos(u), o[1] + 0.6 * l, o[2] + s * l * Math.sin(u)]], [0.012 * R * (level ? 2 : 1), 0.010 * R * (level ? 2 : 1)], [lit(colour, 0.8), lit(colour, 1.15)], 3, 0.02 * R); }
  }
}
/* Elkhorn, Acropora palmata: broad flat branches, wider toward their ends, where each parts into a few blunt tines */
function elkhorn(m, level, { R, H, colour, tip }, rnd){
  const n = 7, sides = [7, 5, 4, 3][level];
  m.tube([[0, -0.1 * H, 0], [0, 0.35 * H, 0]], [0.2 * R, 0.15 * R], [lit(colour, 0.35), lit(colour, 0.6)], sides, 0.05 * R);
  for (let i = 0; i < n; i++){
    const a = GOLD * i + 0.5 * rnd(), l = R * (0.55 + 0.3 * rnd()), y = H * (0.25 + 0.35 * i / n), up = H * (0.25 + 0.3 * rnd()), at = (t, b = 0) => [l * t * Math.cos(a + b), y + up * t * t, l * t * Math.sin(a + b)];
    m.tube([at(0), at(0.5), at(1)], [0.11 * R, 0.2 * R, 0.26 * R], [lit(colour, 0.5), lit(colour, 0.85), colour], sides, 0.07 * R, 0.28);
    for (let j = -1, step = level > 1 ? 2 : 1; j <= 1; j += step){ const b = 0.5 * j + 0.15 * (rnd() - 0.5), s = 0.4 * R * (0.7 + 0.5 * rnd()), o = at(0.88, 0.16 * j), e = [o[0] + s * Math.cos(a + b), o[1] + 0.7 * s, o[2] + s * Math.sin(a + b)]; m.tube([o, e], [0.11 * R, 0.075 * R], [colour, lit(mixC(colour, tip, 0.75), 1)], sides, 0.05 * R, 0.35); }
  }
}
/* A head of coral with Christmas tree worms on it: spirals of gills in pairs, a few centimetres high, whatever the size of the head */
function wormy(m, level, { R, H, colour, sea }, rnd){
  dome(m, level, { R, H, colour, skin: DOTS, lobes: 7, deep: 0.12, wide: 0.75, gens: 2 }, rnd);
  if (level) return;
  for (let k = 0; k < 9; k++){
    const a = GOLD * k + rnd(), q = 0.25 + 0.75 * Math.sqrt(k / 9), c = hue(sea, 'worms', rnd), s = 0.026 + 0.014 * rnd(), f = TAU * rnd();
    for (const e of [-1, 1]) m.within(0.97 * R * Math.sin(q) * Math.cos(a) + e * s * Math.cos(f), 0.93 * H * Math.cos(q), 0.97 * R * Math.sin(q) * Math.sin(a) + e * s * Math.sin(f), f, () => m.around(9, 9, (v, b) => { const j = Math.round(9 * v), w = s * (0.15 + 0.85 * v) * (j % 2 ? 1 : 0.5); return { p: [w * Math.cos(b), s * (2.6 - 2.4 * v), w * Math.sin(b)], c: j % 2 ? mixC(c.colour, PALE, 0.35) : lit(c.colour, 0.7), skin: onSkin(DOTS, w, v * s) }; }));
  }
}
