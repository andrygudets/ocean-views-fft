/* The medium: what surrounds a body in the sea and acts on it — density of the water and of the air, current, wind. One source for the ocean itself and for the physics
   of the objects of a host. Functions of the frame parameters P (settings.js); the current under the surface depends also on the wave height of the core, hs (simulate.js).
   The density of the water of the scene is P.rho. The heights of the water and of the floor come from the graphics card: heights.js. */
const AIR_RHO = 1.225;   /* density of the air at sea level, 15 °C, kg/m³ */

/* Density of sea water at the surface, kg/m³: the one-atmosphere equation of state EOS-80 (UNESCO 1983). salt — salinity S, g/kg, temp — temperature t, °C.
   Check value: S 35, t 5 — 1027.675 */
function waterDensity(salt, temp){
  const S = salt, t = temp;
  const rw = 999.842594 + t * (6.793952e-2 + t * (-9.095290e-3 + t * (1.001685e-4 + t * (-1.120083e-6 + t * 6.536332e-9))));   /* fresh water */
  const A = 0.824493 + t * (-4.0899e-3 + t * (7.6438e-5 + t * (-8.2467e-7 + t * 5.3875e-9))), B = -5.72466e-3 + t * (1.0227e-4 - t * 1.6546e-6);
  return rw + A * S + B * Math.pow(S, 1.5) + 4.8314e-4 * S * S;
}

/* Wind drift of the surface, m/s, along the wind; U — wind, m/s */
function driftSpeed(U){ return 0.03 * U; }
/* How the wind drift falls with depth: the wind drags mostly the upper metres, the deeper the higher the waves that stir them. driftDepth — the depth over which it falls
   e times, m, by eye; driftShare — its share at depth z, m: a tenth is left deeper. The same formula in plkCarry (common/plankton.glsl) */
function driftDepth(){ return 1 + 0.5 * hs; }
function driftShare(z){ return 0.1 + 0.9 * Math.exp(-z / driftDepth()); }
/* Current [vx, vz], m/s, at depth m under the surface: the wind drift and the own current of the sea. At the surface it carries everything that the water carries: waves,
   ripples, foam, plankton and bodies alike. The own current goes by the seventh-root profile measured in tidal currents (Lewis et al. 2017, Renewable Energy 114): nearly
   the same at all depths, less only near the floor */
function currentAt(P, depth = 0){
  const v = driftSpeed(P.U) * driftShare(depth), own = Math.pow(Math.max(1 - depth / P.depth, 0), 1 / 7);
  return [v * Math.cos(P.wind) + own * P.current[0], v * Math.sin(P.wind) + own * P.current[1]];
}
/* The motion of the water by the waves under the surface, for the waves longer than 25 m and for the shorter ones (takeSample, ocean.js): one wave stands for each, { k, x, z, w } (spectrumStats, spectrum.js), and
   share(d) — how far the water goes at the depth d, m: [across, up], shares of its drawn shift at the surface */
function orbitsAt(P){
  return [0, 1].map(i => { const o = cascades[i].orbit; return { ...o, share: d => { const [a, b] = orbitShare(o.k, d, P.depth); return [a / P.chop, b]; } }; });
}
/* Wind [vx, vz], m/s */
function windAt(P){ return [P.U * Math.cos(P.wind), P.U * Math.sin(P.wind)]; }
