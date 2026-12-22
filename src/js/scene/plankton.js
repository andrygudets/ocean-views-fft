/* Life of the plankton clouds (common/plankton.glsl). The wind drags only the upper metres of the water: a cloud leans, stretches and is torn as the current
   above outruns the one below. Left to itself such a pattern becomes a stack of pancakes, so clouds have generations, as in the sea, where mixing dissolves the old
   ones: every size has two at once, half a life apart, each born upright at a new place of the noise, carried honestly while it lives, one fading in while the other
   fades out. The weights are sin(π·age): their squares add up to 1, so the spread of the density stays the same.
   Everything follows from the place and the time: the clouds are the same from above, from below and from any side, and nothing is stored but the numbers here. */
const PLK_SIZE = [310, 190, 67, 23, 8, 25];   /* m: large bend, four sizes of clouds, width of the wind rows — in the order of the shader */
const plk = {
  time: null, D: [0, 0], born: 0,
  life: PLK_SIZE.map((L, o) => ({ age: (0.37 * o) % 1, gen: [0, 1].map(() => ({ S: [0, 0], seed: [0, 0] })) })),
  slow: [0, 0],                    /* drift of the water at the depth of the camera, m: the particles and the thin layers go with it */
  G: new Float32Array(PLK_SIZE.length * 8), W: new Float32Array(PLK_SIZE.length * 2), H: 1,
};
/* A new place in the noise tile (64 cells): points of an even sequence, never the same twice */
function plkBear(g){
  const n = ++plk.born;
  g.S = [0, 0]; g.seed = [64 * ((n * 0.7548777) % 1), 64 * ((n * 0.5698403) % 1)];
}
for (const l of plk.life) l.gen.forEach(plkBear);
/* Share of the surface drift at depth z, m: falls e times over H; a tenth is left deeper. Both by eye. The same in plkCarry */
function plkCarryJS(z){ return 0.1 + 0.9 * Math.exp(-z / plk.H); }

/* One frame. time, s; D — accumulated drift of the surface, m (simulate.js); U — wind, m/s; hs — wave height, m; depth of the camera, m */
function planktonStep(time, D, U, hs, depth){
  const p = plk, dt = p.time === null ? 0 : Math.min(Math.max(time - p.time, 0), 0.5), dD = [D[0] - p.D[0], D[1] - p.D[1]];
  p.time = time; p.D = [D[0], D[1]]; p.H = 1 + 0.5 * hs;
  const c = plkCarryJS(depth);
  p.slow = p.slow.map((v, i) => v + c * dD[i]);
  p.life.forEach((l, o) => {
    /* A life lasts until the surface outruns the depth by two sizes, and no longer than the turbulence of the sea lets an eddy of that size live, L^⅔/ε^⅓ at ε = 10⁻⁶ m²/s³:
       at 20 m/s half a minute for 8 m and ten minutes for 190 m, longer in light wind */
    const L = PLK_SIZE[o], T = Math.max(Math.min(2 * L / Math.max(0.03 * U, 0.01), 100 * Math.pow(L, 2 / 3)), 20), was = l.age;
    l.age += dt / T;
    l.gen.forEach((g, k) => {
      if (Math.floor(l.age + 0.5 * k) > Math.floor(was + 0.5 * k)) plkBear(g);
      g.S[0] += dD[0]; g.S[1] += dD[1];
      const org = o < 5 ? [world.ox, world.oz] : [0, 0];   /* the rows have their own shift, uPlkRow */
      const off = org.map((v, i) => (((v / L + g.seed[i]) % 64) + 64) % 64);
      p.G.set([g.S[0], g.S[1], off[0], off[1]], 8 * o + 4 * k);
      p.W[2 * o + k] = Math.sin(Math.PI * (l.age + 0.5 * k - Math.floor(l.age + 0.5 * k)));
    });
  });
}
