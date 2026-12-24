/* Settings of the ocean, by the names of the sliders: what a host sets (SETTINGS), the settings of a sea (settingsFor) and what the passes read (frameParams). */
/* The defaults; a sea replaces some of them by its own (SEAS, set) */
const SETTINGS = {
  sea: 'pacific',
  amp: 20,              /* wind, m/s */
  wind: 0,              /* its direction, degrees: 0 — to the east (+x), 90 — to the south (+z) */
  fetch: 100,           /* fetch, km */
  swell: 0,             /* height of the swell, m; its period and direction belong to the sea */
  chop: 1.3, brk: 0.6, rip: 1, glint: 1,                                     /* crests, breaking, ripples, sparkles */
  foam: 0.015, ftex: 0.6, foamBreakup: 0.5, foamDecay: 0.7, sprayAmt: 0.3, mist: 0.2,
  clar: 38,             /* Secchi depth, m */
  scat: 1, glow: 1, glowFrom: 0.7, rays: 0, snow: 1,                         /* light in the water, crest glow and how far down the wave it goes, shafts, particles */
  plk: 0, plkVar: 1, cocco: 0, bio: 0,                                       /* plankton; the night glow belongs to the sea */
  bottom: false, silt: 1,
  hour: 16.5, day: 0,   /* local solar time; whole days since the start, for the moon and the stars */
  cloud: 0,
  moon: 'auto', moonH: 30, moonPh: 1,                                        /* 'auto' — by the calendar, 'manual' — by height and lit share, 'off' */
  wire: false, debug: false,
};
/* Settings of a typical summer day at sea id; time and the moon — defaults */
function settingsFor(id){
  const s = SEAS[id];
  return { ...SETTINGS, bio: glowPos(s.bio[0]), ...s.set, sea: id, clar: s.secchi || Math.round(secchiOf(s.type) * 2) / 2 };
}
/* Chlorophyll of the setting plk, mg/m³: the cube of its position, 10 at the end. The colour of the water changes most at the lowest values, and
   a linear slider turned the water green at its first steps */
function chlOf(plk){ return 10 * Math.pow(plk, 3); }
/* Night glow of the setting bio, cells/ml: 0 — none, then from 0.01 to 300 by equal ratios; glowPos — the position for a number of cells */
function glowCells(x){ return x > 0 ? 0.01 * Math.pow(30000, x) : 0; }
function glowPos(n){ return Math.log(n / 0.01) / Math.log(30000); }
/* Parameters of a frame from settings S, in the units of the passes. The spectrum recomputes itself when the wind, the fetch, the direction,
   the swell or the depth change (ocean/simulate.js). */
function frameParams(S){
  const sea = SEAS[S.sea];
  return {
    U: S.amp,                                 /* wind, m/s */
    F: S.fetch * 1000,                        /* fetch, m */
    swell: S.swell,                           /* swell height, m; its period and direction belong to the sea (seas.js) */
    swellT: swellPeriod(sea, S.swell), swellDir: sea.swell[1] * Math.PI / 180,
    chop: S.chop,
    wind: S.wind * Math.PI / 180,             /* wind direction, rad */
    foam: S.foam,
    /* foam decay, 1/s; the slider starts at 0.2, not 0: at 0 foam would never decay and would pile up forever */
    foamDecay: S.foamDecay,
    foamBreakup: S.foamBreakup,               /* foam breakup: 0 — solid until it decays, 0.5 — as before, 1 — clumps at once */
    sprayAmt: S.sprayAmt,                     /* amount of spray; 0 — no plumes and no haze */
    brk: S.brk,
    depth: S.bottom ? floorDepthAt(S.amp, S.fetch * 1000, S.swell, sea.floorDepth) : 2000,
    ftex: S.ftex, rip: S.rip, glint: S.glint, scat: S.scat,
    /* crest glow: the setting glowFrom is how far down the wave it goes, 0 — none, 1 — the whole wave with its troughs; the passes take the height it starts from,
       in halves of Hs: 1.5 at 0, −0.25 at 0.7, then faster down to −4 at 1. The first tenth fades it in, so that 0 is really off */
    glow: S.glow * Math.min(S.glowFrom / 0.1, 1), glowFrom: 1.5 - 2.5 * S.glowFrom - 33.3 * Math.pow(Math.max(S.glowFrom - 0.7, 0), 2),
    sea: S.sea, clar: S.clar, silt: S.silt,
    moon: { mode: S.moon, h: S.moonH, lit: S.moonPh },
    hour: S.hour, day: S.day,                 /* local solar time: sun, moon and stars (scene/celestial.js) */
    cloud: S.cloud, mist: S.mist,
    rays: S.rays > 0 ? 1 + 2 * S.rays : 1 + S.rays,   /* shafts of light under water: −1 — none, 0 — by the light, 1 — three times stronger */
    snow: S.snow,                             /* particles under water */
    plk: chlOf(S.plk), plkVar: S.plkVar, cocco: S.cocco, bio: glowCells(S.bio),   /* plankton: chlorophyll, patches, chalk bloom, night glow, cells/ml */
    bottom: S.bottom, wire: S.wire, debug: S.debug, debugBig: S.debugBig || '',   /* the enlarged picture of the debug view (js/scene/debug.js) */
  };
}
