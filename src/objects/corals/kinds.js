/* The kinds of corals, and a rock overgrown with them; their colours are in colours.js, what is no stony coral in life.js. Hollows are darker by eye, for the light of a scene has no shadows; growing tips are pale, they have no algae yet */

/* Bumps of a sphere: count of them around random directions, wide — half their width, rad; bumpAt — the height of the nearest one in the direction d, 0…1 */
const bumpsOf = (count, wide, rnd) => Array.from({ length: count }, (_, k) => { const y = 1 - (k + 0.5) / count, a = GOLD * k + 0.9 * rnd(), s = Math.sqrt(1 - y * y), w = wide * (0.8 + 0.5 * rnd()); return [s * Math.cos(a), y, s * Math.sin(a), w, Math.cos(w)]; });
const bumpAt = (all, d) => { let h = 0; for (const l of all){ const c = dot(d, l); if (c > l[4]){ const g = Math.acos(Math.min(c, 1)) / l[3]; h = Math.max(h, 1 - g * g); } } return Math.sqrt(h); };
/* A massive colony, a fractal of bumps: a dome of lobes, on every lobe smaller ones, on those smaller ones again, as many generations as gens; each has four times as many, half as wide and 0.28 as high, and they grow on the tops, not in
   the hollows. fine — how much finer its skin is than usual; flesh — that skin is one of large thick folds (below 1 of fine), with a small one of its own near by (onFlesh, build.js), and a mesh twice as dense at the finest level; lobes — number of the first ones, deep — how far the hollows between them go in, wide — half their width, rad. Porites lutea has many, brain corals few. The finer the bumps, the
   finer is the mesh near by; from the second level of detail on there are only the lobes */
const LEVEL_DOME = [[24, 11], [15, 7], [9, 5], [6, 3]];
function dome(m, level, { R, H, colour, skin, lobes, deep, wide, fine = 1, gens = 1, flesh = false }, rnd){
  const G = Array.from({ length: gens }, (_, k) => bumpsOf(lobes * 4 ** k, wide / 2 ** k, rnd)), lean = 0.25 * (rnd() - 0.5), oval = 0.85 + 0.3 * rnd(), ox = rnd(), oy = rnd();   /* ox, oy — its place on the skin, m */
  const cols = Math.max(24, Math.round(1.15 * TAU / (wide / 2 ** (gens - 1)))) * (flesh ? 2 : 1), last = level ? 1 : gens;
  m.around(...(level || gens < 2 ? LEVEL_DOME[level] : [cols, Math.round(0.45 * cols)]), (v, a) => {
    const q = 1.8 * v, s = Math.sin(q), d = [s * Math.cos(a), Math.cos(q), s * Math.sin(a)];
    let h = bumpAt(G[0], d), r = 1 - deep + deep * h, tone = 0.55 + 0.5 * h;
    for (let k = 1, high = 0.28 * deep; k < last; k++, high *= 0.28){ const b = bumpAt(G[k], d); r += high * h * (b - 0.6); tone *= 0.8 + 0.3 * b; h *= b; }
    return { p: [R * r * d[0] * oval + lean * H * d[1], H * r * d[1], R * r * d[2] / oval], c: lit(colour, tone * (1 - 0.5 * smooth(0.55, 1, v))), skin: (flesh ? onFlesh : onSkin)(skin, ox + fine * R * q * Math.cos(a), oy + fine * R * q * Math.sin(a), fine) };
  });
}

/* A branching colony, a fractal in three generations: boughs from the foot, twigs from each bough, tips from each twig, every generation spread around the direction of its parent by the same rule, a smaller copy of the whole.
   The tips reach a common canopy: colonies grow where the light is, and what stays under it dies. n — boughs, twigs of a bough, tips of a twig; spread — half the angle of the canopy, rad; flat — how much lower its rim is;
   thick — radius of a bough at the foot, shares of R; ragged — how uneven the canopy is */
function bush(m, level, { R, H, colour, tip, n, spread, flat, thick, ragged }, rnd){
  const canopy = (q, a, k) => { const t = q / spread; return [R * k * Math.sin(q) / Math.sin(Math.min(spread, 1.5)) * Math.cos(a), H * k * (1 - flat * t * t), R * k * Math.sin(q) / Math.sin(Math.min(spread, 1.5)) * Math.sin(a)]; };
  if (level > 1){   /* from afar only the canopy, a rough dome */
    const K = Array.from({ length: 7 }, () => TAU * rnd());
    m.around(...LEVEL_DOME[level], (v, a) => { const k = 0.9 + 0.1 * Math.sin(5 * a + K[0]) * Math.sin(9 * v + K[1]); return { p: v > 0.99 ? canopy(spread, a, 0.35) : canopy(spread * v * 1.1, a, k), c: lit(colour, v > 0.99 ? 0.3 : 0.75), skin: onSkin(DOTS, 1.5 * R * v * Math.cos(a), 1.5 * R * v * Math.sin(a)) }; });
    return;
  }
  const tone = k => lit(colour, 0.32 + 0.6 * k), end = lit(mixC(colour, tip, 0.65), 1), root = [0, -0.06 * H, 0], q1 = spread / Math.sqrt(n[0]), q2 = q1 / Math.sqrt(n[1]);
  /* a direction (polar angle, azimuth) turned aside from another one by the angle d to the side b */
  const aside = ([q, a], d, b) => { const x = q * Math.cos(a) + d * Math.cos(b), z = q * Math.sin(a) + d * Math.sin(b); return [Math.min(Math.hypot(x, z), 1.08 * spread), Math.atan2(z, x)]; };
  for (let i = 0; i < n[0]; i++){
    const A = [spread * Math.sqrt((i + 0.4) / n[0]) * 0.92, GOLD * i + 0.7 * rnd()], a = canopy(...A, 0.4 + 0.08 * rnd()), r = thick * R, turn = TAU * rnd();
    m.tube([root, a], [r, 0.8 * r], [tone(0), tone(0.3)], level ? 3 : 5, 0.3 * r);
    for (let j = 0; j < n[1]; j++){
      const B = aside(A, q1 * (0.75 + 0.3 * rnd()), turn + TAU * (j + 0.4 * rnd()) / n[1]), grow = 1 - ragged * rnd(), b = canopy(...B, level ? grow : 0.72 + 0.08 * rnd()), side = TAU * rnd();
      m.tube([a, b], [0.72 * r, (level ? 0.45 : 0.55) * r], [tone(0.3), level ? end : tone(0.65)], level ? 3 : 4, 0.6 * r);
      for (let k = 0; k < n[2]; k++){
        const C = aside(B, q2 * (0.8 + 0.4 * rnd()), side + TAU * (k + 0.4 * rnd()) / n[2]), c = canopy(...C, 1 - ragged * rnd());
        if (!level) m.tube([b, c], [0.5 * r, 0.34 * r], [tone(0.65), end], 4, 0.5 * r);
      }
    }
  }
}

/* Pocillopora, the cauliflower coral: short thick knobs all around, the end of each parts in four small ones */
function cauliflower(m, level, { R, H, colour, tip }, rnd){
  if (level > 1){ dome(m, level, { R, H, colour, skin: DOTS, lobes: 14, deep: 0.3, wide: 0.42 }, rnd); return; }
  const N = 30, end = lit(mixC(colour, tip, 0.45), 1);
  for (let i = 0; i < N; i++){
    const y = 1 - 1.15 * (i + 0.5) / N, a = GOLD * i + 0.5 * rnd(), s = Math.sqrt(1 - y * y), k = 0.85 + 0.2 * rnd(), f = TAU * rnd(), at = t => [R * s * Math.cos(a) * t, H * (y * t + 0.05), R * s * Math.sin(a) * t];
    m.tube([at(0.3), at(0.72 * k), at(0.92 * k)], [0.09 * R, 0.13 * R, 0.11 * R], [lit(colour, 0.35), lit(colour, 0.8), end], level ? 4 : 6, 0.07 * R);
    if (level) continue;
    const d = [s * Math.cos(a), y, s * Math.sin(a)], u = norm(cross(d, Math.abs(y) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cross(d, u), from = at(0.74 * k), to = at(0.96 * k);
    for (let j = 0; j < 4; j++){ const b = f + TAU * j / 4, x = 0.105 * R * Math.cos(b), z = 0.105 * R * Math.sin(b); m.tube([from, to.map((v, i) => v + u[i] * x + w[i] * z)], [0.075 * R, 0.062 * R], [lit(colour, 0.7), end], 4, 0.045 * R); }
  }
}

/* A surface of revolution by its section, [[r, y, tone], …] in shares of R and H from the pole on, with an uneven rim: table and leaf corals */
const LEVEL_COLS = [40, 24, 14, 8], LEAF_COLS = [56, 28, 14, 8];
function turned(m, level, { R, H, colour, tip = colour, skin, section, rim, ruffle, cols = LEVEL_COLS }){
  const S = level < 2 ? section : section.filter((s, k) => k === 0 || k === section.length - 1 || s[3]), n = S.length - 1;
  m.around(cols[level], n, (v, a) => {
    const [r, y, tone] = S[Math.round(v * n)], k = r * (1 + (rim(a) - 1) * r);
    return { p: [R * k * Math.cos(a), H * y + ruffle(a) * r * r * r, R * k * Math.sin(a)], c: lit(tone > 1.2 ? mixC(colour, tip, 0.7) : colour, tone), skin: onSkin(skin, R * k * Math.cos(a), R * k * Math.sin(a)) };
  });
}
/* Waves around the rim, each octave twice as fine and half as high: a fractal, from the wave number n on */
const octaves = (n, count, high, rnd) => { const w = Array.from({ length: count }, (_, k) => [n * 2 ** k + (k ? 1 : 0), high / 2 ** k, TAU * rnd()]); return a => w.reduce((s, [q, h, f]) => s + h * Math.sin(q * a + f), 0); };
/* Table Acropora: a thin plate on a stem */
function table(m, level, { R, H, colour, tip }, rnd){
  const edge = octaves(2, 4, 0.13, rnd), warp = octaves(2, 2, 0.05 * R, rnd), t = 0.05 * R / H;
  turned(m, level, { R, H, colour, tip, skin: DOTS, rim: a => 1 + edge(a), ruffle: warp,
    section: [[0, 0.93, 0.85], [0.35, 0.94, 0.9], [0.7, 0.97, 1], [0.94, 1, 1.25, 1], [1, 1 - 0.5 * t, 1.3, 1], [0.93, 1 - t, 0.4], [0.45, 0.8 - t, 0.28], [0.15, 0.5, 0.25, 1], [0.13, 0.2, 0.25], [0.22, -0.15, 0.25]] });
}
/* Leaf corals: funnels in each other. The rim of a leaf grows faster than its middle and has no room, so it folds (differential growth; Infinigen follows it step by step): here the folds are octaves of the rim, their height as r³ */
function leaves(m, level, { R, H, colour, tip }, rnd){
  const count = level > 2 ? 1 : 3;
  for (let k = 0; k < 3; k++){
    const s = 1 - 0.27 * k, h = 0.6 + 0.2 * k, edge = octaves(3, level ? 2 : 3, 0.07, rnd), fold = octaves(4, level ? 2 : 3, 0.1 * R, rnd), y = r => h * Math.pow(r, 1.5), t = 0.035 * R / H;
    if (k < count) turned(m, level, { R: s * R, H, colour, tip, skin: DOTS, rim: a => 1 + edge(a), ruffle: fold, cols: LEAF_COLS,
      section: [[0, 0.02, 0.3], [0.3, y(0.3), 0.45], [0.6, y(0.6), 0.75, 1], [0.85, y(0.85), 1], [1, y(1), 1.25, 1], [0.98, y(0.98) - t, 0.6], [0.7, y(0.7) - t, 0.35], [0.3, y(0.3) - 2 * t, 0.25], [0.12, -0.12, 0.2]] });
  }
}

/* Fingers side by side out of one foot: columns of Porites rus, short thick ones of Acropora humilis, soft ones of Sinularia. count — of them; thick — radius, shares of R; out — how far they lean outward, rad; club — how much thicker the
   end is than the foot; uneven — how different their heights are; top — colour of the ends; flat — blades instead of fingers; shoots — how many
   smaller fingers grow out of the side of each, bent upward */
function fingers(m, level, { R, H, colour, count, thick, out, club, uneven, top, flat = 1, shoots = 0 }, rnd){
  const F = Array.from({ length: count }, (_, k) => ({ q: Math.sqrt((k + 0.4) / count), a: GOLD * k + 0.5 * rnd(), h: 1 - uneven * rnd(), w: 0.8 + 0.4 * rnd(), b: rnd() - 0.5, S: Array.from({ length: shoots }, (_, j) => ({ t: 0.3 + 0.45 * rnd(), f: TAU * (j + 0.7 * rnd()) / shoots, l: 0.22 + 0.2 * rnd() })) }));
  if (level > 1){ dome(m, level, { R, H: 0.9 * H, colour: colour.map(v => 0.8 * v), skin: DOTS, lobes: count, deep: 0.3, wide: 0.4 }, rnd); return; }
  for (const { q, a, h, w, b, S } of F){
    const lean = out * q, up = H * h * (1 - 0.3 * q * q), at = t => { const d = 0.72 * R * q + up * Math.sin(lean) * t * (0.6 + 0.4 * t), e = 0.12 * R * b * Math.sin(3 * t); return [d * Math.cos(a) - e * Math.sin(a), up * Math.cos(lean) * t - 0.08 * H * (1 - t), d * Math.sin(a) + e * Math.cos(a)]; };
    const T = level ? [0, 0.9] : [0, 0.45, 0.8, 0.95], r = t => thick * R * w * (1 + (club - 1) * t) * (t > 0.9 ? 0.72 : 1);
    m.tube(T.map(at), T.map(r), T.map(t => lit(mixC(colour, top, 0.7 * t * t), 0.35 + 0.65 * t)), level ? 4 : 7, 0.45 * thick * R * w, flat);
    for (const { t, f, l } of S){
      const o = at(t), g = 0.62 * r(t), c = lit(mixC(colour, top, 0.3), 0.35 + 0.65 * t), e = lit(mixC(colour, top, 0.7), 1), x = Math.cos(a + f), z = Math.sin(a + f), P = [o, [o[0] + x * (0.6 * l * up + g), o[1] + 0.35 * l * up, o[2] + z * (0.6 * l * up + g)], [o[0] + x * (0.75 * l * up + g), o[1] + l * up, o[2] + z * (0.75 * l * up + g)]];
      if (level) m.tube([P[0], P[2]], [g, g], [c, e], 3, 0.4 * g, flat); else m.tube(P, [0.8 * g, g, 0.8 * g], [c, c, e], 5, 0.4 * g, flat);
    }
  }
}
/* Mushroom corals, Fungia: loose discs, a few together, with ribs from the mouth to the rim; the most frequent young coral at the Surin Islands. The skin goes around the disc and back, so its cells become ribs */
function mushrooms(m, level, { R, sea }, rnd){
  for (let k = 0; k < 4; k++){
    const a = GOLD * k + rnd(), d = k ? 0.62 * R : 0, r = R * (0.3 + 0.14 * rnd()), oval = 0.85 + 0.25 * rnd(), c = hue(sea, 'mushrooms', rnd).colour, S = [[0, 0.32, 0.5], [0.12, 0.36, 0.7], [0.45, 0.5, 1], [0.8, 0.4, 1.1], [1, 0.12, 1.15], [0.85, -0.05, 0.4]];
    if (k > 1 && level > 1) continue;
    m.within(d * Math.cos(a), 0.05 * r, d * Math.sin(a), a, () => m.around([20, 11, 8, 6][level], S.length - 1, (v, b) => { const [q, y, tone] = S[Math.round(v * (S.length - 1))]; return { p: [r * q * oval * Math.cos(b), r * y, r * q / oval * Math.sin(b)], c: lit(c, tone), skin: onSkin(CELLS, 0.33 * Math.abs(b - Math.PI) * 0.6, 0.12 * r * q) }; }));
  }
}
/* Shelves of Montipora: thin plates one above another on one side, each half a disc with an uneven rim */
function shelves(m, level, { R, H, colour, tip }, rnd){
  for (let k = 0; k < 5; k++){
    const s = 1 - 0.13 * k, edge = octaves(3, level ? 2 : 3, 0.1, rnd), fold = octaves(3, 2, 0.05 * R, rnd), turn = 0.9 * (rnd() - 0.5), t = 0.035 * R / H;
    if (level > 2 && k % 2) continue;
    m.within(-0.45 * R + 0.1 * R * k, H * (0.12 + 0.19 * k), 0.3 * R * (rnd() - 0.5), turn, () => turned(m, level, { R: 1.25 * s * R, H, colour, tip, skin: DOTS, cols: LEAF_COLS.map(c => c / 2), rim: a => (0.22 + 0.78 * Math.sqrt(Math.max(Math.cos(a), 0))) * (1 + edge(a)), ruffle: fold,
      section: [[0, 0.04, 0.6], [0.5, 0.05, 0.85, 1], [0.92, 0.09, 1.1], [1, 0.1, 1.35, 1], [0.95, 0.1 - t, 0.45], [0.4, -t, 0.3], [0.1, -2 * t, 0.25]] }));
  }
}
/* Leather coral, Sarcophyton: a cap with a rim folded down, on a stalk */
function leather(m, level, { R, H, colour }, rnd){
  const edge = octaves(3, 2, 0.08, rnd), fold = octaves(5, level ? 1 : 2, 0.13 * R, rnd);
  turned(m, level, { R, H, colour, skin: DOTS, cols: [48, 28, 14, 8], rim: a => 1 + edge(a), ruffle: fold,
    section: [[0, 0.88, 0.9], [0.35, 0.95, 0.95], [0.7, 1, 1, 1], [0.92, 0.92, 1.05], [1, 0.76, 1, 1], [0.88, 0.7, 0.55], [0.45, 0.62, 0.35], [0.3, 0.35, 0.5, 1], [0.34, -0.12, 0.4]] });
}
/* A sea fan: a fractal in one plane, across the current: every branch parts in two, each a little shorter and thinner; what would leave the round outline of the fan stops growing */
function fan(m, level, { R, H, colour }, rnd){
  if (level > 1){ m.around(...LEVEL_DOME[level], (v, a) => { const s = Math.sin(Math.PI * v); return { p: [R * s * Math.cos(a), H * (0.55 + 0.45 * Math.cos(Math.PI * v)), 0.04 * R * s * Math.sin(a)], c: lit(colour, 0.6), skin: onSkin(DOTS, R * v * 2, a) }; }); return; }
  const deep = 8, end = mixC(colour, PALE, 0.15), wide = level ? 1.7 : 1, z = x => 0.05 * R * Math.sin(3 * x / R);   /* wide — fewer branches from afar, so thicker ones */
  const grow = (x, y, a, len, r, k) => {   /* the numbers of chance are taken by all the branches, drawn or not: every level of detail is the same fan */
    const X = x + len * Math.sin(a), Y = y + len * Math.cos(a), inside = (X / R) ** 2 + ((Y - 0.55 * H) / (0.5 * H)) ** 2 < 1, b = 0.2 + 0.26 * rnd(), c = 0.2 + 0.26 * rnd(), p = 0.82 + 0.14 * rnd(), q = 0.82 + 0.14 * rnd(), on = k <= (level ? 6 : deep) && (inside || k < 2);
    if (on) m.tube([[x, y, z(x)], [X, Y, z(X)]], [r * wide, 0.84 * r * wide], [lit(colour, 0.7 + 0.04 * k), lit(end, 0.75 + 0.04 * k)], 3, 0.3 * r);
    if (k < deep){ grow(X, Y, 0.93 * a - b, len * p, 0.8 * r, on ? k + 1 : deep); grow(X, Y, 0.93 * a + c, len * q, 0.8 * r, on ? k + 1 : deep); }
  };
  grow(0, -0.05 * H, 0, 0.2 * H, 0.026 * R, 0);
}

/* Sea rods of the Caribbean: a few long bare branches out of one foot, thick as a finger or two, each bent in its own way, dark */
function rods(m, level, { R, H, colour, thick = 1 }, rnd){
  const n = 4 + Math.floor(4 * rnd()), B = Array.from({ length: n }, (_, k) => ({ a: GOLD * k + rnd(), h: 0.55 + 0.45 * rnd(), out: 0.25 + 0.6 * rnd(), bend: rnd() - 0.5, r: 0.8 + 0.4 * rnd() }));
  for (const { a, h, out, bend, r } of B){
    const T = level > 1 ? [0, 1] : level ? [0, 0.4, 1] : [0, 0.12, 0.35, 0.65, 1], at = t => { const d = R * out * Math.pow(t, 0.6), e = 0.35 * R * bend * Math.sin(2.6 * t); return [d * Math.cos(a) - e * Math.sin(a), H * h * t - 0.03, d * Math.sin(a) + e * Math.cos(a)]; };
    m.tube(T.map(at), T.map(t => 0.065 * thick * R * r * (1 - 0.15 * t)), T.map(t => lit(colour, 0.7 + 0.5 * t)), level ? 3 : 6, 0.06 * R);
  }
}

/* The kinds by name: r — radius of a colony, m, from and to; sway — of what is soft: how far it gives way to the water, 0…1, and how much it moves by itself, 0…1; up — how far it grows to the light and not straight away from the rock, 0…1; build(mesh, level, R, rnd, sea) */
const KINDS = {
  porites:     { r: [0.35, 1.3], up: 0.3, build: (m, l, R, q, s) => dome(m, l, { R, H: R * (0.7 + 0.35 * q()), ...hue(s, 'porites', q), skin: DOTS, lobes: 26, deep: 0.3, wide: 0.36, gens: 2 }, q) },
  brain:       { r: [0.25, 0.7], up: 0.2, build: (m, l, R, q, s) => dome(m, l, { R, H: R * (0.6 + 0.3 * q()), ...hue(s, 'brain', q), skin: MAZE, lobes: 5, deep: 0.14, wide: 0.9, gens: 2 }, q) },
  star:        { r: [0.2, 0.6], up: 0.2,  build: (m, l, R, q, s) => dome(m, l, { R, H: R * (0.6 + 0.35 * q()), ...hue(s, 'star', q), skin: CELLS, lobes: 7, deep: 0.18, wide: 0.75, gens: 2 }, q) },
  bush:        { r: [0.25, 0.6], up: 0.5, build: (m, l, R, q, s) => bush(m, l, { R, H: R * (0.75 + 0.2 * q()), ...hue(s, 'acropora', q), n: [8, 4, 3], spread: 1.25, flat: 0.45, thick: 0.075, ragged: 0.12 }, q) },
  staghorn:    { r: [0.45, 0.9], up: 0.7, build: (m, l, R, q, s) => bush(m, l, { R, H: R * (0.75 + 0.25 * q()), ...hue(s, 'acropora', q), n: [9, 3, 3], spread: 1.35, flat: 0.6, thick: 0.042, ragged: 0.4 }, q) },
  table:       { r: [0.5, 1.2], up: 0.95,  build: (m, l, R, q, s) => table(m, l, { R, H: R * (0.4 + 0.25 * q()), ...hue(s, 'acropora', q) }, q) },
  cauliflower: { r: [0.15, 0.35], up: 0.3, build: (m, l, R, q, s) => cauliflower(m, l, { R, H: 0.85 * R, ...hue(s, 'pocillopora', q) }, q) },
  giant:       { r: [0.4, 1.1], up: 0.2,  build: (m, l, R, q, s) => dome(m, l, { R, H: R * (0.65 + 0.2 * q()), ...hue(s, 'giant', q), skin: CELLS, lobes: 3, deep: 0.14, wide: 1.2, fine: 0.5, gens: 3, flesh: true }, q) },
  lobes:       { r: [0.2, 0.55], up: 0.2, build: (m, l, R, q, s) => dome(m, l, { R, H: R * (0.55 + 0.25 * q()), ...hue(s, 'lobes', q), skin: MAZE, lobes: 17, deep: 0.36, wide: 0.44, fine: 0.35, gens: 2, flesh: true }, q) },
  crust:       { r: [0.25, 0.8], up: 0, build: (m, l, R, q, s) => dome(m, l, { R, H: 0.16 * R, ...hue(s, 'crust', q), skin: q() < 0.5 ? CELLS : DOTS, lobes: 11, deep: 0.3, wide: 0.5, gens: 2 }, q) },
  columns:     { r: [0.3, 0.8], up: 0.8,  build: (m, l, R, q, s) => { const c = hue(s, 'columns', q); fingers(m, l, { R, H: R * (0.9 + 0.5 * q()), ...c, count: 15, thick: 0.13, out: 0.35, club: 1.15, uneven: 0.45, top: c.tip, shoots: 3 }, q); } },
  digits:      { r: [0.2, 0.45], up: 0.6, build: (m, l, R, q, s) => { const c = hue(s, 'digits', q); fingers(m, l, { R, H: 0.7 * R, ...c, count: 24, thick: 0.095, out: 0.75, club: 0.85, uneven: 0.2, top: c.tip, shoots: 1 }, q); } },
  blades:      { r: [0.3, 0.7], up: 0.8,  build: (m, l, R, q, s) => { const c = hue(s, 'blades', q); fingers(m, l, { R, H: R * (0.8 + 0.4 * q()), ...c, count: 13, thick: 0.2, out: 0.3, club: 1.1, uneven: 0.35, top: c.tip, flat: 0.3, shoots: 2 }, q); } },
  softFingers: { r: [0.25, 0.6], up: 0.4, sway: [0.35, 0], build: (m, l, R, q, s) => { const c = hue(s, 'softFingers', q); fingers(m, l, { R, H: 0.6 * R, ...c, count: 28, thick: 0.085, out: 1.0, club: 1.3, uneven: 0.35, top: c.tip, shoots: 2 }, q); } },
  leather:     { r: [0.2, 0.5], up: 0.5, sway: [0.2, 0],  build: (m, l, R, q, s) => leather(m, l, { R, H: R * (0.7 + 0.3 * q()), ...hue(s, 'leather', q) }, q) },
  mushrooms:   { r: [0.2, 0.35], up: 0.1, build: (m, l, R, q, s) => mushrooms(m, l, { R, sea: s }, q) },
  shelves:     { r: [0.35, 0.8], up: 0.95, build: (m, l, R, q, s) => shelves(m, l, { R, H: 0.85 * R, ...hue(s, 'plates', q) }, q) },
  leaves:      { r: [0.3, 0.75], up: 0.8, build: (m, l, R, q, s) => leaves(m, l, { R, H: 0.8 * R, ...hue(s, 'plates', q) }, q) },
  fan:         { r: [0.3, 0.75], up: 0.35, sway: [0.45, 0], build: (m, l, R, q, s) => fan(m, l, { R, H: 1.7 * R, ...hue(s, 'fan', q) }, q) },
  rods:        { r: [0.3, 0.6], up: 0.9, sway: [0.55, 0],   build: (m, l, R, q, s) => rods(m, l, { R, H: R * (2 + 0.8 * q()), ...hue(s, 'rods', q) }, q) },
  bubble:      { r: [0.15, 0.4], up: 0.2, build: (m, l, R, q, s) => dome(m, l, { R, H: R * (0.75 + 0.3 * q()), ...hue(s, 'bubble', q), skin: BUBBLES, lobes: 9, deep: 0.34, wide: 0.7, gens: 2 }, q) },
  hammer:      { r: [0.2, 0.45], up: 0.4, sway: [0.12, 0], build: (m, l, R, q, s) => { const c = hue(s, 'hammer', q); fingers(m, l, { R, H: 0.55 * R, ...c, count: 46, thick: 0.075, out: 1.1, club: 1.5, uneven: 0.25, top: c.tip, flat: 0.55 }, q); } },
  softTree:    { r: [0.2, 0.55], up: 0.25, sway: [1, 0], build: (m, l, R, q, s) => { const { colour } = hue(s, 'softTree', q); softTree(m, l, { R, H: 1.5 * R, colour, stalk: mixC(colour, [0.60, 0.52, 0.48], 0.6), thick: 0.19, buds: 0.08, spread: 1.3 }, q); } },
  bushy:       { r: [0.25, 0.5], up: 0.7, sway: [0.9, 0], build: (m, l, R, q, s) => { const { colour } = hue(s, 'bushy', q); softTree(m, l, { R, H: 1.3 * R, colour, stalk: mixC(colour, PALE, 0.4), thick: 0.09, buds: 0.075, spread: 1.15, n: [8, 5, 4] }, q); } },
  blackSun:    { r: [0.25, 0.6], up: 0.4, build: (m, l, R, q, s) => { const { colour, tip } = hue(s, 'blackSun', q); softTree(m, l, { R, H: 1.7 * R, colour: tip, stalk: colour, thick: 0.13, buds: 0.055, spread: 1.0, n: [7, 5, 4] }, q); } },
  cups:        { r: [0.12, 0.3], up: 0.1, build: (m, l, R, q, s) => sunCups(m, l, { R, H: 0.75 * R, ...hue(s, 'cups', q) }, q) },
  anemone:     { r: [0.2, 0.45], up: 0.5, sway: [0.6, 0.7], build: (m, l, R, q, s) => anemone(m, l, { R, H: 0.95 * R, ...hue(s, 'anemone', q) }, q) },
  barrel:      { r: [0.35, 0.8], up: 0.9, build: (m, l, R, q, s) => hollow(m, l, { R, H: R * (1.3 + 0.5 * q()), ...hue(s, 'barrel', q), count: 1, wide: 0.85, narrow: 0.5, ribs: 15, deep: 0.09 }, q) },
  vase:        { r: [0.18, 0.4], up: 0.8, build: (m, l, R, q, s) => hollow(m, l, { R, H: 1.3 * R, ...hue(s, 'vase', q), count: 3, wide: 0.5, narrow: 0.2, ribs: 11, deep: 0.05 }, q) },
  tubes:       { r: [0.25, 0.5], up: 0.8, build: (m, l, R, q, s) => hollow(m, l, { R, H: R * (1.7 + 0.7 * q()), ...hue(s, 'tubes', q), count: 6, wide: 0.24, narrow: 0.17, ribs: 5, deep: 0.03 }, q) },
  lump:        { r: [0.12, 0.35], up: 0.1, build: (m, l, R, q, s) => lump(m, l, { R, ...hue(s, 'lump', q), flat: 0.35 + 0.5 * q() }, q) },
  rope:        { r: [0.25, 0.55], up: 0.6, sway: [0.4, 0], build: (m, l, R, q, s) => rods(m, l, { R, H: 1.6 * R, ...hue(s, 'rope', q), thick: 1.3 }, q) },
  feather:     { r: [0.15, 0.28], up: 0.6, sway: [0.8, 1], build: (m, l, R, q, s) => feather(m, l, { R, ...hue(s, 'feather', q) }, q) },
  clam:        { r: [0.12, 0.25], up: 0.3, build: (m, l, R, q, s) => clam(m, l, { R, ...hue(s, 'clam', q) }, q) },
  lyre:        { r: [0.35, 0.7], up: 0.8, sway: [0.35, 0], build: (m, l, R, q, s) => lyre(m, l, { R, H: 1.4 * R, ...hue(s, 'lyre', q) }, q) },
  plumes:      { r: [0.3, 0.6], up: 0.9, sway: [0.9, 0], build: (m, l, R, q, s) => plumes(m, l, { R, H: R * (1.8 + 0.6 * q()), ...hue(s, 'plume', q) }, q) },
  elkhorn:     { r: [0.6, 1.3], up: 0.95, build: (m, l, R, q, s) => elkhorn(m, l, { R, H: 0.75 * R, ...hue(s, 'elkhorn', q) }, q) },
  fire:        { r: [0.2, 0.45], up: 0.7, build: (m, l, R, q, s) => { const c = hue(s, 'fire', q); fingers(m, l, { R, H: 1.1 * R, ...c, count: 14, thick: 0.13, out: 0.6, club: 0.9, uneven: 0.4, top: c.tip, flat: 0.35, shoots: 3 }, q); } },
  wormy:       { r: [0.25, 0.6], up: 0.2, build: (m, l, R, q, s) => wormy(m, l, { R, H: 0.8 * R, ...hue(s, 'porites', q), sea: s }, q) },
};
/* The reefs of two seas: look — colours of the rock (layRock, rock.js), by eye; stands — three sorts of what grows together, shares; wall — what grows on walls, where there is less light: plates, crusts, soft corals and sea fans. The first sort
   is of massive corals, the second of the light and the shallow, the third goes deeper. The shares are by eye.
     andaman — massive corals, chiefly Porites, make the reefs of sheltered sides at the Similan Islands, next to the Surin ones (Schmidt et al. 2012);
     caribbean — star and brain corals on old rock under pink coralline algae, red sponges in its hollows, sea rods and sea fans; neither mushroom, table, blue nor leather corals live there.
   What is brightest lives in the shade: soft trees, sun corals, sponges and feather stars stand on the walls and in the third sort, the light belongs to the yellow, green and brown stony corals */
const SEAS = {
  andaman: { look: { rock: [0.20, 0.165, 0.115], crust: [0.17, 0.135, 0.07], hollow: [0.08, 0.06, 0.05] }, stands: [
    { porites: 5, brain: 3, star: 3, giant: 2, lobes: 3, columns: 2, crust: 4, mushrooms: 3, bush: 1, cauliflower: 2, leaves: 1, leather: 1, bubble: 1, clam: 2, anemone: 1, lump: 1 },
    { bush: 4, staghorn: 3, table: 4, digits: 3, cauliflower: 4, blades: 1, shelves: 1, crust: 3, porites: 1, star: 1, mushrooms: 1, leaves: 2, clam: 2, anemone: 1, feather: 1 },
    { fan: 4, softTree: 4, leather: 2, softFingers: 3, bushy: 3, lyre: 2, blackSun: 2, barrel: 2, shelves: 2, leaves: 2, crust: 2, mushrooms: 2, lobes: 2, hammer: 2, bubble: 2, anemone: 2, feather: 3, vase: 1, lump: 2 } ],
    wall: { softTree: 6, cups: 5, fan: 4, lump: 5, crust: 3, shelves: 2, leaves: 1, blackSun: 2, feather: 2, star: 1, softFingers: 1, vase: 1 } },
  caribbean: { look: { rock: [0.25, 0.20, 0.15], crust: [0.40, 0.25, 0.29], hollow: [0.13, 0.025, 0.022] }, stands: [
    { star: 5, giant: 3, brain: 5, crust: 3, lobes: 2, rods: 3, porites: 3, wormy: 2, digits: 2, tubes: 2, fan: 2, lump: 1, fire: 1 },
    { elkhorn: 4, staghorn: 3, fire: 3, digits: 3, star: 2, brain: 3, crust: 3, rods: 3, plumes: 2, fan: 3, leaves: 1, anemone: 2 },
    { fan: 4, plumes: 4, rods: 3, tubes: 4, vase: 3, rope: 3, shelves: 2, leaves: 3, crust: 2, star: 2, lump: 3, feather: 2, wormy: 1, anemone: 1 } ],
    wall: { lump: 6, tubes: 3, vase: 3, cups: 3, rope: 3, crust: 3, star: 2, shelves: 2, leaves: 2, feather: 2, fan: 1 } },
};
const pick = (shares, x) => { const all = Object.entries(shares); x *= all.reduce((s, q) => s + q[1], 0); for (const [n, w] of all) if ((x -= w) < 0) return n; return all[0][0]; };

/* Rocks of three sizes: W — radius, H — height, m, from and to; count — of colonies on it; cell — of its finest mesh, m */
const SIZES = [{ W: [1.6, 2.1], H: [1.1, 1.7], count: 34, cell: 0.1 }, { W: [2.9, 3.6], H: [2.3, 3.2], count: 64, cell: 0.14 }, { W: [4.8, 5.8], H: [4, 5.2], count: 110, cell: 0.2 }];
/* A rock with its colonies, its foot at 0, by levels of detail. sea — of SEAS, sort — of its stands, size — of SIZES. Colonies stand where rays from above and from the sides meet the rock, large ones first, each where it finds room: they are found once, so
   all the levels are the same rock. Returns the levels and far(x, y, z) — about the distance to the rock and to its colonies, m, below 0 inside: a colony counts as an ellipsoid as wide and as high as it has come out */
function reefRock(sea, shape, sort, size, levels){
  const rnd = chance(7919 * (shape + 1)), { W: w, H: h, count, cell } = SIZES[size], W = mix(...w, rnd()), H = mix(...h, rnd()), field = rockField(W, H, rnd), { look, stands, wall } = SEAS[sea], shares = [{ ...stands[sort] }, { ...wall }], there = [];
  for (let k = 0; k < 7 * count && there.length < count; k++){
    const a = TAU * rnd(), d = W * Math.sqrt(rnd()), b = a + 1.2 * (rnd() - 0.5), y = H * rnd(), aside = rnd() < 0.4, x = rnd(), big = Math.max(1 - k / count, 0) * (0.5 + 0.5 * rnd()), small = rnd(), seed = Math.floor(1e9 * rnd()), turn = TAU * rnd();
    const hit = aside ? meetRock(field, [1.9 * W * Math.cos(a), y, 1.9 * W * Math.sin(a)], [-Math.cos(b), 0, -Math.sin(b)]) : meetRock(field, [d * Math.cos(a), 1.4 * H + 1, d * Math.sin(a)], [0, -1, 0]);
    if (!hit || hit.p[1] < 0.15 || hit.n[1] < -0.25) continue;
    const { p, n } = hit, steep = n[1] < 0.5, from = shares[steep ? 1 : 0], name = pick(from, x), kind = KINDS[name], R = Math.min(mix(...kind.r, Math.max(big, 0.35 * small)), 0.4 * W);
    if (there.some(q => Math.hypot(...sub(q.p, p)) < 0.72 * (q.R + R))) continue;
    from[name] *= size ? 0.8 : 0.65;   /* what is there already comes less often: every rock has many kinds */
    const Y = norm(mixC(n, [0, 1, 0], kind.up));
    there.push({ p, R, kind, seed, Y, at: p.map((v, i) => v - (0.05 * R + 0.03) * n[i]), turn: steep ? Math.atan2(n[2], n[0]) : turn });   /* on a wall a plate looks away from it */
  }
  const all = Array.from({ length: levels }, (_, level) => {
    const m = new Mesh();
    layRock(m, field, W, H, cell * [1, 1.8, 3.6, 6][level], look);
    for (const q of there){
      const from = m.p.length;
      m.place(q.at, q.turn, q.Y);
      if (q.kind.sway) m.bends({ soft: q.kind.sway[0], live: q.kind.sway[1], long: 1.5 * q.R, phase: q.seed / 1e9 });
      q.kind.build(m, level, q.R, chance(q.seed + 1), sea);
      m.bends(null);
      if (level < levels - 1) continue;
      let wide = 0, high = 0;
      for (let i = from; i < m.p.length; i += 3){ const v = sub(m.p.slice(i, i + 3), q.at), y = dot(v, q.Y); high = Math.max(high, y); wide = Math.max(wide, Math.sqrt(Math.max(dot(v, v) - y * y, 0))); }
      Object.assign(q, { wide, half: 0.5 * high });
    }
    return m.geometry();
  });
  return { levels: all, far(x, y, z){
    let s = field(x, y, z);
    for (const { at, Y, wide, half } of there){
      const v = [x - at[0] - half * Y[0], y - at[1] - half * Y[1], z - at[2] - half * Y[2]], up = dot(v, Y), all = dot(v, v), reach = wide + half + 1;
      if (all < reach * reach) s = Math.min(s, toEllipsoid(Math.sqrt(Math.max(all - up * up, 0)), up, 0, wide, half));
    }
    return s;
  } };
}
