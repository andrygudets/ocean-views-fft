/* The numbers of a frame that every kind of the ocean draws by, whatever its passes are: sizes of the maps, what the waves do far away, how far one sees in the water, the look of the water and its light on things */

/* Maps of the frame that go by the mesh of the water (radGrid): line — of the waterline on the near plane, a cell for 2.5 columns and 2.8 rows of the mesh, 64 × 64 at 2880×1620, WL_LEAST a side at least: the line has to bend smoothly in a small window too;
   sky — side of the clouds and of the sky for the reflections. They show directions and not places of the frame, so they go by the angle of a pixel, by the height of the window: SKY_LEAST a side up to 1620 pixels, and larger above that */
const WL_LEAST = 48, SKY_LEAST = 256;
const mapSizes = ({ cols, rows }) => ({ line: [0.4 * cols, 0.355 * rows].map(n => Math.max(Math.round(n), WL_LEAST)), sky: Math.max(32 * Math.round(SKY_LEAST / 180 * rows / 32), SKY_LEAST) });
/* Sides of the pictures of what lies in the water and is mirrored in it, pixels, by those of the frame: a share of them, rounded up to whole blocks of the memory of a card, for 4 and for 8 bytes a pixel. In a large window the waves tear the image more finely than the eye tells, and
   the picture may be coarse; in a small one every pixel of it is seen: 0.3 from 1620 pixels of the height on, 0.5 up to 800, even between them (by eye) */
const PICTURE_STEP = 128, pictureShare = H => 0.5 - 0.2 * Math.min(Math.max((H - 800) / 820, 0), 1);
const pictureSides = (W, H) => [W, H].map(n => Math.max(Math.ceil(pictureShare(H) * n / PICTURE_STEP), 1) * PICTURE_STEP);

/* The large waves far away (scene/nodes.frag): length of the main ones, m; how much of their height is kept, by the height of the sea (by eye) */
const farKeep = () => smooth(2.5, 6, hs);
const farWave = P => { const w = P.swell > hsWind ? 2 * Math.PI / P.swellT : peakOmega(P.U, P.F); return [2 * Math.PI * G / (w * w), farKeep()]; };
const softEdge = () => 1 / (0.006 - 0.0045 * farKeep());   /* the strip at the horizon in which the water passes into the sky, 1 / its angle */
/* The water nowhere goes lower than so many metres under the mean level */
const troughs = () => 0.75 * hs + 0.3;

/* Range of sight under water, m: farther than this a thousandth of the light of any object is left in the clearest channel. Nothing is drawn there.
   Between the clouds of plankton the water is far clearer than on the mean: counted by the mean, the edge of what is drawn was seen as a line */
function underRange(env){
  const thin = env.plkQ[0] > 0 ? 0.1 : 1, c = env.waterA.map((a, i) => a + thin * env.plkA[i] + WATER_BW[i] + (env.waterBp[i] + thin * env.plkBp[i]) * (1 - 0.924));
  return Math.min(6.9 / Math.min(...c), 400);
}
/* How many particles there are around a camera in the water: the specks, by the slider and the plankton */
const snowNumber = P => Math.min(Math.round(60000 * P.snow * (1 + 0.1 * P.plk)), 100000);
const BIO_BOX = 26;   /* the same in snow.vert and snowvert.wgsl */
/* Points that flash around the camera. Each stands for a flash every 4–10 s, 7 on the mean, each time of another organism. An organism in the open water flashes about once in an hour and a half
   in a storm and 25 times less often in calm water, where the shear is far below the threshold (by eye); the wind makes the difference from 3 m/s on, as it does the whitecaps */
function bioPoints(env, U){
  if (!(env.bio > 0)) return 0;
  const often = 2e-4 * (0.04 + 0.96 * smooth(3, 14, U));
  return Math.min(Math.ceil(env.bioN * Math.pow(BIO_BOX, 3) * often * 7), 40000);
}

/* The sum of the slopes is measured (Cox and Munk 1954: 0.003 + 0.00512·U; the photographs of the ripples bear it out to 16 m/s, RIP_CM). What the FFT waves and the ripples have less than that belongs mostly
   to waves of 1–5 m: it stays in the roughness, so the path of the sun has its width. With the FFT waves steep enough by themselves the ripples stay whole */
const RIP_CM = 16;
function rippleRest(P){ return Math.max(0.003 + 0.00512 * Math.min(P.U, RIP_CM) - slopeVarFFT, ripSum(P.U, P.F) + ripFine(P.U)); }
/* Water patches are only in waters with particles; over a map of heights there may be silt also where the camera has none. Bubbles under a breaker: backscattering of a fresh cloud, 1/m (grows with Hs: 0.02 at 2 m, 0.05 at 4 m, up to 0.15 in a storm), depth of the lower
   layer, m, slight stretch along the wind, unevenness ("Foam breakup") */
const massOn = env => Math.max(...env.waterBp) > 0 || (env.floor.map && siltAt(env.siltWaves, env.floorDepth + env.floorDrop) > 0) ? 1 : 0;   /* over a map: silt over the highest ground that the water counts it for */
const bubbles = P => [0.15 * hsWind * hsWind / (hsWind * hsWind + 30) * Math.min(foamAmt, 1.5), Math.min(0.9 + 0.15 * hsWind, 3), 1 + 0.25 * Math.min(P.U / 60, 1), 0.6 + 0.8 * P.foamBreakup];
/* The look of the water in a frame, by the names of the numbers of WebGPU */
const GLINT_CELL_JS = 0.005, GLINT_HZ_JS = 6;   /* same as GLINT_CELL and GLINT_HZ in the shaders of the water */
function waterLook(env, P, time){
  /* Foam breakup b (0..1), smooth mappings; at b = 0.5 — the previous numbers exactly:
     age threshold x 2^(2b-1) (0.5 / 1 / 2): with larger b foam "ages" at higher density;
     lace gap threshold x 2^(1.2(b-0.5)) (0.66 / 1 / 1.52): with larger b holes grow faster;
     gaps (lace and burst bubbles) x smoothstep(0, 0.5, b): at b = 0 there are none at all, from 0.5 — full. */
  const bu = P.foamBreakup, glD = world.drift.map(x => x / GLINT_CELL_JS), glintDi = glD.map(Math.floor), glT = time * GLINT_HZ_JS, glintTi = Math.floor(glT);
  const ripR = rippleRest(P), shown = ripSum(P.U, P.F), fine = ripFine(P.U);
  return {
    ageK: Math.pow(2, 2 * bu - 1), laceK: Math.pow(2, 1.2 * (bu - 0.5)), holeOn: smooth(0, 0.5, bu), bub: bubbles(P), massOn: massOn(env),
    over: [1 / (0.5 * hs + 0.3), 1 / (0.25 * hsWind + 0.2), 1 / (0.96 * RAD_RMAX), 1 / (2 - P.glowFrom)],
    glow: [3 * P.glow, P.glowFrom],   /* crest glow: strength (3 at the slider's 1 — by eye); height it starts from */
    bioS: [env.bioS, 2.5 * env.bioK, env.bioBig],
    /* The flash fades in ~0.5 s and the trail in ~1.5 s, whatever the life of the foam: powers of the fields of the foam and of the bubbles (common/ocean/simulate.js); 1 / foam of a fresh breaker */
    bioT: [Math.min(Math.max(2 / P.foamDecay, 1), 8), Math.min(Math.max((1.5 + 2.5 * (1 - Math.exp(-hsWind / 18))) / (1.5 * P.foamDecay), 1), 6), 1 / Math.max(1, P.brk * Math.pow(2, 2 - 2 * P.foamBreakup))],
    glintDi, glintDf: glD.map((x, i) => x - glintDi[i]), glintTi, glintTf: glT - glintTi,   /* the drift and the time of the glints, whole and rest */
    ripR, ripAmp: Math.sqrt(shown / 8), ripFar: [ripR - shown - fine, fine], ripGrain: 0.2 * (1 - smooth(11, 20, P.U)),
    shape: [rippleRide(P.U), 0.8 / Math.max(cascades[2].sigma, 1e-4)],
    gust: [...world.gust, 2.8 - 1.2 * smooth(4, 14, P.U)],   /* gusts: shift, m; contrast — strongest in light wind (gustK) */
  };
}

/* Light on the things in the sea, in the units of the shaders (irradiance, a matte surface gives albedo·E/π): dir — unit direction to the sun or the moon, direct — its beam; sky, water — irradiance from above and from below */
function lightOf(env){
  const k = env.sky, sy = Math.max(env.sun[1], 0), sky = env.edSky.map((v, i) => v + (k.sunE[i] - k.sunB[i]) * sy);
  return { dir: env.sun, direct: k.sunB, sky, water: env.lsea.map((v, i) => Math.PI * v + 0.05 * sky[i]
    + (env.bottom ? 0.7 * env.floorMean[i] * env.edUp[i] * Math.exp(-2 * env.kdT[i] * (env.floorDepth + env.floorDrop)) : 0)) };   /* a shallow floor lights from below */
}
/* Brightness of a white matte side turned along each of the axes, in the order of boxTex: by the light that the host lights its objects with, light() of webgl/api.js, as a lamp with parallel rays and a dome do it. So the top is the
   lightest, the bottom the darkest. In the water an object is drawn with the same light, less what is lost on the way down (underLit, common/lighting.glsl) */
function sideLight({ dir, direct, sky, water }){
  return [0, 1, 2, 3, 4, 5].map(k => {
    const s = k & 1 ? -1 : 1, i = k >> 1, sun = Math.max(s * dir[i], 0), up = 0.5 + (i === 1 ? 0.5 * s : 0);
    return direct.map((v, c) => (v * sun + sky[c] * up + water[c] * (1 - up)) / Math.PI);
  });
}
/* Brightness of a white matte object in the light of the frame: just under the surface, and in the air turned to the sun or the moon */
function whites(env){
  const k = env.sky, sy = Math.max(env.sun[1], 0);
  return { uWhiteW: env.edUp.map(v => v / Math.PI), uWhiteA: env.edSky.map((v, i) => (v + (k.sunE[i] - k.sunB[i]) * sy + k.sunB[i]) / Math.PI) };
}
/* How many times wider the cameras of the pictures of the objects see than the frame: a ray bent at its edge meets objects outside it (numpy: 1.1 times at 60 m above the water, 2.1 times at 0.7 m) */
const wideK = eye => 1 + 1.3 / (1 + 0.25 * Math.abs(eye[1]));
/* Tangents of half the angles of the wider view, across and up; is the sphere of the radius R, m, around the point at, local, in it at least in part */
const wideView = ({ eye, th, asp }) => [wideK(eye) * th * asp, wideK(eye) * th];
function sphereInFrame(at, R, { eye, Fw, Rt, Ut }, [tx, ty]){
  const a = sub(at, eye), f = dot(a, Fw), d = Math.max(f, 0);
  return f > -R && Math.abs(dot(a, Rt)) < d * tx + R * Math.hypot(1, tx) && Math.abs(dot(a, Ut)) < d * ty + R * Math.hypot(1, ty);
}
