/* The shape of what floats. Its module gives it once, as sections from below: [height over the waterline in calm water, radius] or [height, [radii in HULL_DIRS directions around it, from its x to its z]], m; two sections at one height are a step, a deck.
   From here come its volume, its buoyancy, the line of the water on it (webgpu/shaders/common/hull.wgsl) and all that the water around it does: nobody has a radius or a depth of the hull of its own */
const HULL_DIRS = 16, HULL_CUTS = 16;   /* as in hull.wgsl; the most sections */
function hullOf(sections){
  const cuts = sections.map(([y, r]) => [y, Array.isArray(r) ? r : new Array(HULL_DIRS).fill(r)]);
  if (cuts.length < 2 || cuts.length > HULL_CUTS) fail(`${L('sections of a hull', 'сечений у корпуса')}: ${cuts.length}, 2…${HULL_CUTS}`);
  cuts.forEach(([y, r], i) => { if (r.length !== HULL_DIRS || r.some(v => !(v >= 0)) || (i && !(y >= cuts[i - 1][0]))) fail(`${L('a hull: wrong section', 'корпус: неверное сечение')} ${i}`); });
  const widest = Math.max(...cuts.flatMap(([, r]) => r));
  /* what lies under the height at, m³, while it stands upright */
  const volume = at => {
    let v = 0;
    for (let i = 1; i < cuts.length; i++){
      const [a, p] = cuts[i - 1], [b, q] = cuts[i], t = b > a ? Math.min(Math.max((at - a) / (b - a), 0), 1) : 0;
      for (let j = 0; j < HULL_DIRS; j++){ const r = p[j] + (q[j] - p[j]) * t; v += Math.PI / HULL_DIRS * (b - a) * t * (p[j] * p[j] + p[j] * r + r * r) / 3; }
    }
    return v;
  };
  /* the rim of the deck: the highest section that is as wide as the widest */
  const rim = cuts.filter(([, r]) => Math.max(...r) > 0.97 * widest).pop()[0];
  /* what stands in the wind while it floats upright: its height over the waterline and its mean width, m */
  let high = 0, face = 0;
  for (let i = 1; i < cuts.length; i++){ const [a, p] = cuts[i - 1], [b, q] = cuts[i]; if (b <= 0) continue; const t = Math.max(-a, 0) / (b - a || 1), R = Math.max(...p), Q = Math.max(...q), from = R + (Q - R) * t; face += (b - Math.max(a, 0)) * (from + Q); high = b; }
  const numbers = new Float32Array(8 + 20 * cuts.length);
  numbers.set([cuts.length, widest, rim, volume(0)]);
  cuts.forEach(([y, r], i) => { numbers[8 + 20 * i] = y; numbers.set(r, 12 + 20 * i); });
  return { numbers, widest, volume, above: { high, wide: high > 0 ? face / high : 0 } };
}
