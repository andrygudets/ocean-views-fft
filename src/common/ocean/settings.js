/* Parameters of a frame, in the units of the passes, from a complete description of a scene D (sceneOf, scenes.js) and view — how to look at it, which is not a part
   of the world: { wire, debug, debugBig, bare }, bare — nothing that grows up from the floor is shown, so the waves may be higher; debugBig — the enlarged picture of the debug view (webgl/scene/debug.js). The spectrum recomputes itself when the wind, the fetch,
   the direction, the swell or the depth change (common/ocean/simulate.js). */
/* The most of this sea: { wind, m/s, fetch, km, swell, m }, for the description D; bare — nothing that grows up from the floor is shown. How high the waves get is another question: the depth answers it (fetchOn, SHALLOW, BARE, spectrum.js), and it does not follow them */
const seaMost = ({ air, waves }, bare = false) => ({ wind: bare ? air.windBare : air.windMost, fetch: waves.fetchMost, swell: waves.swellMost });
function frameParams(D, view = {}){
  const { place, time, air, sky, water, waves, foam, life, floor } = D, { look, map } = floorOf(floor.kind), most = seaMost(D, view.bare), [blown, all] = (view.bare ? BARE : SHALLOW).map(s => s * (floor.on ? floor.depth : 2000)), depth = floor.on ? floor.depth : 2000, U = Math.min(air.wind, most.wind), F = fetchOn(U, 1000 * Math.min(waves.fetch, most.fetch), depth, blown);
  const swell = Math.min(waves.swell, most.swell, Math.sqrt(Math.max(all * all - hsAt(U, F, depth) ** 2, 0)));   /* the wind and the swell together are no higher than the depth allows */
  return {
    U, F, swell,                              /* wind, m/s; fetch, m, as far as the depth lets the waves grow; height of the swell, m */
    swellT: swellPeriod(waves.swellT, swell), swellDir: waves.swellDir * Math.PI / 180,
    chop: waves.chop,
    wind: air.dir * Math.PI / 180,            /* wind direction, rad */
    foam: foam.amount,
    /* foam decay, 1/s; the slider starts at 0.2, not 0: at 0 foam would never decay and would pile up forever */
    foamDecay: foam.decay,
    foamBreakup: foam.breakup,                /* foam breakup: 0 — solid until it decays, 0.5 — as before, 1 — clumps at once */
    sprayAmt: foam.spray,                     /* amount of spray; 0 — no plumes and no haze */
    brk: waves.brk,
    depth,
    ftex: foam.texture, glint: waves.glint, scat: water.scat,
    /* crest glow: glowFrom of the scene is how far down the wave it goes, 0 — none, 1 — the whole wave with its troughs; the passes take the height it starts from,
       in halves of Hs: 1.5 at 0, −0.25 at 0.5, −1.3 at 0.7, −4 at 1. The first tenth fades it in, so that 0 is really off */
    glow: waves.glow * Math.min(waves.glowFrom / 0.1, 1), glowFrom: 1.5 - 3.5 * waves.glowFrom - 8 * Math.pow(Math.max(waves.glowFrom - 0.5, 0), 2),
    place: { lat: place.lat, doy: place.doy },   /* latitude and day of the year: sun, moon and stars */
    type: water.type, clar: water.secchi, held: water.holds,   /* Jerlov type; Secchi depth, m; the plankton it was measured with, [chlorophyll, chalk] (sceneOf) */
    rho: waterDensity(water.salt, water.temp),   /* density of the water, kg/m³ (medium.js) */
    current: [Math.cos, Math.sin].map(f => water.current * f(water.currentDir * Math.PI / 180)),   /* own current of the sea at the surface, [vx, vz], m/s, without the drift by the wind (medium.js) */
    /* kind — name of the floor, look — what lies there (src/floors); depth — of the sea; map — place of its map of heights, m, more — the other places, each with a map of its own form, [{ at, form }], and top, the limit of the
       ground under the waves, m over that depth of the waves; null — the floor has no map */
    floor: { kind: floor.kind, look, depth: floor.depth, map: map ? { at: map.at, side: map.side, more: map.more, low: map.low, high: map.high, top: depth - 0.9 * all - 0.4 } : null }, silt: floor.silt,
    moon: { mode: sky.moon, h: sky.moonH, lit: sky.moonPh },
    hour: time.hour, day: time.day,           /* local solar time: sun, moon and stars (common/scene/celestial.js) */
    cloud: air.cloud, mist: air.mist,
    haze: 3.91 / (1000 * air.visibility),     /* what clear air takes from the light, 1/m, by Koschmieder: at the visibility 2 % of a contrast is left, 3.91 ≈ ln 50 */
    sky: { zenith: sky.zenith, horizon: sky.horizon, sunset: sky.sunset, night: sky.night },   /* colours of the clear sky, brightness of the night (skyState, common/scene/celestial.js) */
    rays: water.rays > 0 ? 1 + 2 * water.rays : 1 + water.rays,   /* shafts of light under water: −1 — none, 0 — by the light, 1 — three times stronger */
    snow: water.snow,                         /* particles in the water: share of the scattering of all of them, the plankton too (sceneEnv, common/scene/env.js) and of the points seen under water */
    plk: life.chl, plkVar: life.patches, cocco: life.chalk, bio: life.glow, sparks: life.sparks,   /* plankton: chlorophyll, patches, chalk bloom, night glow, cells/ml, share of its large sparks */
    objects: D.objects,                       /* objects of the host that stand in the scene, as it lists them: [{ id, use, params }] */
    bottom: floor.on, wire: !!view.wire, debug: !!view.debug, debugBig: view.debugBig || '',
  };
}
