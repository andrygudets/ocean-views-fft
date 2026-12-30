/* What the eye notices: all the numbers of the one rule, for the processor and for the shaders of both kinds. Nobody else keeps a threshold, a weight or a limit of sight of its own.
   The rule itself stands on the processor in common/scene/sight.js, on the card in webgpu/shaders/common/noticed.wgsl; the pages on WebGL have it in webgl/shaders/common/noticed.glsl and scene/objsee.frag.
   Whoever draws gives the rule what there is, its light and its way through the water, and takes the answer */
const SIGHT_LEAST = 0.01, SIGHT_TINT = 0.08, SIGHT_STEP = 2 / 255;   /* the least difference that the eye sees: a share of the luminance; as another tint, a share of one colour — the eye tells tints by contrasts several times larger (the size by eye, on frames of the
   night and of the day); the change of the colour on the screen that either has to make */
const SIGHT_LUMA = [0.2126, 0.7152, 0.0722];   /* shares of the colours in the luminance */
/* How far */
const SIGHT_NEAR = 0.5, SIGHT_FAR = 400;   /* the limits are looked for between these distances, m: nothing in the water is drawn farther (underRange) */
const SIGHT_LEFT = 6.9;    /* under water nothing is drawn where exp(−SIGHT_LEFT), a thousandth, of the light is left */
const SIGHT_THIN = 0.1;    /* density of the plankton between its clouds, a share of the mean */
const SIGHT_SPARSE = 0.6;  /* scattering of the other particles in the clearest of their patches, a share of the mean: that of waterBp in common/lighting of both kinds, change them together */
/* The sieve on the processor, which knows neither the place nor the thing */
const SIGHT_WHITE = 0.9;   /* albedo of the lightest thing */
const SIGHT_SIEVE = 0.5;   /* share of the threshold: a margin for what its estimates leave out */
const STAND_SIDE = 5, STAND_ALBEDO = 0.1;   /* a dark thing that stands on the floor: its size, m, and its albedo (sightStand) */
const SIGHT_MOVED = 0.05, SIGHT_EVERY = 0.25, SIGHT_RATE = 10;   /* when the limits are counted anew and how fast they go to the new values (sightFrame) */
const LAMP_WHITE = 0.92;   /* albedo of the matte surface by which the range of a lamp is found */
/* A spot on the water */
const SPOT_PIXELS = 1.5;    /* a thing smaller than so many pixels is not drawn */
const SPOT_SMALL = 3;      /* a spot of S pixels has to differ 1 + (SPOT_SMALL / S)² times more: the smaller, the stronger; by eye */
/* How motley the water is by itself, for a spot of any size on any waves: (its contrast)² = (SPOT_RIPPLE²·R + SPOT_GLINT²·G²) / √D + SPOT_FOAM²·h·(1 − h). R — the share of the mirror in the brightness of the place, 0…1: what shines is motley, where one looks into
   the water it is even; G — the share of the path of the sun or the moon in it; D — size of the spot on the water, m, the mean of its two sides; h — the share of the foam there. The waves need not be asked: they are in R and G, and in the frame ripples of all sizes
   differ nearly alike. Fitted to 48 frames without things: wind 3–100 m/s, the eye 3–80 m up, day, night, overcast, the path of the sun, deep water and light sand; the spread around the frames is 1.6 times */
const SPOT_RIPPLE = 0.075, SPOT_GLINT = 0.33, SPOT_FOAM = 0.38;
const SPOT_EASE = 0.1;     /* the waves rock the estimate: it goes to the new value by this share per answer, or what is near the threshold would blink */
const SPOT_WHOLE = 1.5;    /* so many times above the threshold a thing is drawn in full, */
const SPOT_LEAST = 0.4;    /* and at the threshold so much of its size */
/* The smallest detail of a thing */
const DETAIL_INNER = 0.35, DETAIL_EDGE = 1;   /* by how much its parts differ among themselves, a share of its brightness; the share of its difference from what is behind it that a bump of its outline has: all of it, a coarse outline against bright water is seen as
   far as the thing itself. The first by frames where one rock was drawn coarser */
const DETAIL_OUTLINE = 0.06, DETAIL_WATER = 0.13;   /* of the size of a thing plainly seen: coarser its outline is noticed; the finest detail that is ever drawn for the water, m */
