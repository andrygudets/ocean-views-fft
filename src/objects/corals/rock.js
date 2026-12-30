/* The rocks of the reef: old coral that has grown into one mass, with lumps, ledges, crevices and passages through it; here and there undercut, but at the sand its foot is wide. Such a shape has several heights over one place, so it is no relief:
   it is a function of space, below 0 inside, and the mesh is laid along its zero (surface nets, Gibson 1998). Every level of detail is the same function on a coarser grid */
const lit = (c, k) => c.map(v => v * k);
const LAT = 32, lattice = (rnd => Float32Array.from({ length: LAT ** 3 }, rnd))(chance(90001));
/* Smooth noise, 0…1, by random numbers at whole points; repeats after LAT */
function noise3(x, y, z){
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), M = LAT - 1, n = lattice, ease = t => t * t * (3 - 2 * t), u = ease(x - i), v = ease(y - j), w = ease(z - k);
  const a = i & M, b = i + 1 & M, c = (j & M) * LAT, d = (j + 1 & M) * LAT, e = (k & M) * LAT * LAT, f = (k + 1 & M) * LAT * LAT, row = o => n[a + o] + (n[b + o] - n[a + o]) * u;
  const p = row(c + e), q = row(d + e), r = row(c + f), s = row(d + f), g = p + (q - p) * v;
  return g + (r + (s - r) * v - g) * w;
}
/* About the distance to an ellipsoid with the half sizes r across and h along y, m, from (x, y, z) counted from its middle */
const toEllipsoid = (x, y, z, r, h) => { const p = x * x + z * z, k = Math.sqrt(p / (r * r) + y * y / (h * h)), g = Math.sqrt(p / r ** 4 + y * y / h ** 4); return g > 1e-6 ? k * (k - 1) / g : -Math.min(r, h); };
/* The least of two distances with a fillet k between them */
const melt = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - 0.25 * k * h * h; };

/* The function of one rock, about the distance to its surface, m. W — its radius, H — its height, m. Heads of coral side by side, each an ellipsoid on a foot that widens to the sand, melted together; bent by a slow noise; passages bored
   through; lumps in three octaves, a fractal: |noise| gives round swellings with sharp hollows between them */
function rockField(W, H, rnd){
  const o = 32 * rnd(), rough = Math.min(1, 0.35 + W / 9), heads = [], holes = [];
  for (let i = 0, n = Math.round(2 + 1.1 * W); i < n; i++){
    const a = GOLD * i + rnd(), d = i ? W * (0.35 + 0.35 * rnd()) : 0, r = W * (i ? 0.24 + 0.2 * rnd() : 0.5), h = H * (i ? 0.4 + 0.55 * rnd() : 1);
    heads.push([d * Math.cos(a), 0.52 * h, d * Math.sin(a), r, 0.5 * h, r * (0.72 + 0.3 * rnd())]);
  }
  if (W > 3) for (let i = 0; i < 4; i++){ const a = TAU * rnd(), d = 0.45 * W * (rnd() - 0.5); holes.push([Math.cos(a), Math.sin(a), d, H * (0.12 + 0.4 * rnd()), (0.07 + 0.06 * rnd()) * W]); }
  return (x, y, z) => {
    const bend = 0.32 * W * rough, X = x + bend * (noise3(0.33 * x + o, 0.33 * y, 0.33 * z) - 0.5), Y = y + 0.5 * bend * (noise3(0.33 * x, 0.33 * y + o, 0.33 * z) - 0.5), Z = z + bend * (noise3(0.33 * x, 0.33 * y, 0.33 * z + o) - 0.5);
    let s = 1e9;
    for (const [cx, cy, cz, r, h, foot] of heads){
      const p = X - cx, t = Z - cz, far = p * p + t * t;
      s = melt(s, melt(toEllipsoid(p, Y - cy, t, r, h), 0.8 * Math.max(Math.sqrt(far) - foot - 0.45 * r * smooth(0.45 * h, -0.5 * h, Y), Y - cy), 0.3 * h), 0.12 * W);
    }
    for (const [c, n, d, h, r] of holes) s = -melt(-s, Math.hypot(X * n - Z * c - d, 1.3 * (Y - h)) - r, 0.25);
    for (let k = 0, f = 0.62, a = 0.62 * rough; k < 3; k++, f *= 2.3, a *= 0.46) s -= a * (Math.abs(2 * noise3(f * x + 7 * k, f * y + o, f * z) - 1) - 0.3);
    return s;
  };
}

const ROCK_LOW = -2;   /* the rock goes on so deep into the sand, m: on a slope its lower side does not hang in the air */
/* Lays the rock into mesh m with cells of the side cell, m; W, H — as above. A vertex stands in every cell that the surface goes through, at the mean of the places where it crosses the edges of the cell; round every edge that it crosses
   the four cells give two triangles. Cells far from the surface are passed over by blocks of BLOCK.
   Hollows, overhangs and the foot are dark, for the light of a scene has no shadows: open — how far it is to the rock from a point over the surface. look — the colours, shares of light: rock, crust — corals and algae too small to have a shape,
   hollow — what lives in the dark */
function layRock(m, field, W, H, cell, look){
  const BLOCK = 4, R = 1.35 * W + 0.8, x0 = -R, y0 = ROCK_LOW, z0 = -R, side = n => BLOCK * Math.ceil(n / cell / BLOCK) + 1, nx = side(2 * R), ny = side(H * 1.2 + 1 - y0), nz = nx, at = (i, j, k) => i + nx * (j + ny * k), D = new Float32Array(nx * ny * nz).fill(1e3);
  for (let c = 0; c < nz - 1; c += BLOCK) for (let b = 0; b < ny - 1; b += BLOCK) for (let a = 0; a < nx - 1; a += BLOCK){
    const h = 0.5 * BLOCK, d = field(x0 + (a + h) * cell, y0 + (b + h) * cell, z0 + (c + h) * cell), near = Math.abs(d) < 2.4 * h * cell;   /* half the diagonal of a block, and the function grows up to 1.4 times faster than the distance */
    for (let k = c; k <= c + BLOCK; k++) for (let j = b; j <= b + BLOCK; j++) for (let i = a; i <= a + BLOCK; i++){ const q = at(i, j, k); if (near) { if (Math.abs(D[q]) > 999) D[q] = field(x0 + i * cell, y0 + j * cell, z0 + k * cell); } else if (D[q] === 1e3) D[q] = d < 0 ? -1e3 : 1e3; }
  }
  const node = new Int32Array(nx * ny * nz).fill(-1), corner = [0, 1, 2, 3, 4, 5, 6, 7].map(e => at(e & 1, e >> 1 & 1, e >> 2));   /* corner — from the first corner of a cell to each of the eight */
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++){
    const o = at(i, j, k);
    let inside = 0;
    for (let e = 0; e < 8; e++) if (D[o + corner[e]] < 0) inside++;
    if (!inside || inside === 8) continue;   /* nearly all of them */
    const v = corner.map(c => D[o + c]), s = [0, 0, 0], g = [0, 0, 0]; let n = 0;
    for (let c = 0; c < 3; c++) for (let e = 0; e < 8; e++) if (!(e >> c & 1)){
      const f = e | 1 << c, p = v[e], q = v[f];
      g[c] += q - p;
      if ((p < 0) === (q < 0)) continue;
      const t = p / (p - q); n++;
      for (let l = 0; l < 3; l++) s[l] += l === c ? t : e >> l & 1;
    }
    const p = [x0 + (i + s[0] / n) * cell, y0 + (j + s[1] / n) * cell, z0 + (k + s[2] / n) * cell], u = norm(g), free = l => Math.min(Math.max(field(p[0] + l * u[0], p[1] + l * u[1] + 0.3 * l, p[2] + l * u[2]) / l, 0), 1), open = 0.5 * (free(0.35) + free(1.1));
    const grown = smooth(0.42, 0.68, noise3(0.9 * p[0], 0.9 * p[1] + 5, 0.9 * p[2])) * smooth(-0.3, 0.4, u[1]);
    const dark = smooth(0.55, 0.1, open), foot = 0.5 + 0.5 * smooth(-0.1, 0.9, p[1]), side = 0.6 + 0.4 * smooth(-0.6, 0.5, u[1]);
    node[o] = m.put(p, lit(mixC(mixC(look.rock, look.crust, 0.8 * grown), look.hollow, dark), (0.12 + 1.05 * open) * foot * side), ...onRock(p));
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++){
    const o = at(i, j, k), step = [1, nx, nx * ny];
    for (let c = 0; c < 3; c++){
      const a = D[o] < 0, b = D[o + step[c]] < 0;
      if (a === b) continue;
      const u = step[(c + 1) % 3], w = step[(c + 2) % 3], A = node[o - u - w], B = node[o - w], C = node[o], E = node[o - u];
      if (A < 0 || B < 0 || C < 0 || E < 0) continue;
      if (a) m.i.push(A, B, C, A, C, E); else m.i.push(A, C, B, A, E, C);
    }
  }
}
/* Where a ray from o along d meets the rock: { p, n — the normal there }, null — nowhere */
function meetRock(field, o, d){
  for (let t = 0; t < 25;){
    const p = o.map((v, i) => v + d[i] * t), s = field(...p);
    if (s < 0.02){ const e = 0.2; return { p, n: norm([field(p[0] + e, p[1], p[2]) - field(p[0] - e, p[1], p[2]), field(p[0], p[1] + e, p[2]) - field(p[0], p[1] - e, p[2]), field(p[0], p[1], p[2] + e) - field(p[0], p[1], p[2] - e)]) }; }
    t += Math.max(0.5 * s, 0.03);
  }
  return null;
}
