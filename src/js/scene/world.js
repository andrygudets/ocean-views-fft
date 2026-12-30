/* Place of the camera in the world, in double precision, and everything that keeps the picture exact far from the start.
   The waves, the foam patches and the spray close over the period L1, so the shaders get local coordinates: world minus an origin that is a whole number
   of periods away and jumps after the camera. A float has steps of ~1 mm at 10 km, and from 1 m above the water that is a pixel.
   The floor, the plankton and the gusts do not have that period: they take the world point (uOrg, uDriftPos) — their detail is coarser and stands float steps
   up to ~30 km. A host engine reads world.ox, world.oz: its own objects stand at their world place minus this origin. */
const world = {
  x: 0, z: 0,              /* the point the camera circles, or the rest point of the boat, m */
  vx: 0, vz: 0,            /* its velocity, m/s */
  ox: 0, oz: 0,            /* origin of the local coordinates, m */
  drift: [0, 0],           /* accumulated drift of the current minus the origin: local point − drift = point carried by the water */
  pat: [0, 0],             /* the same for the pattern of the foam, which has details of millimetres (below) */
  plkRow: [0, 0], gust: [0, 0],   /* shifts of the plankton rows and of the gusts, m, in axes along and across the wind */
};
const PAT_FAR = 2048;      /* the foam pattern is laid out no farther than this from its zero, m: a float step there is 0.12–0.24 mm */
const PLK_ROW_PER = [64 * 70, 64 * 25];   /* periods of the rows of plankton (common/plankton.glsl) */
/* accumulated: base of the foam pattern; the camera in the coordinates of the rows and of the gusts; the previous place of the camera and the previous path of the own current */
const worldAcc = { base: [0, 0], row: [0, 0], gust: [0, 0], at: [0, 0], own: [0, 0] };

/* The place for this frame: world coordinates, m, and velocity, m/s. The host moves it as it likes, also at once to another place */
function worldPlace(x, z, vx, vz){
  const w = world;
  w.x = x; w.z = z; w.vx = vx; w.vz = vz;
  /* 750, not 500: at the border the origin does not jump back and forth */
  if (Math.abs(x - w.ox) > 0.75 * L1) w.ox = Math.round(x / L1) * L1;
  if (Math.abs(z - w.oz) > 0.75 * L1) w.oz = Math.round(z / L1) * L1;
}

function worldRestart(){ for (const k in worldAcc) worldAcc[k] = [0, 0]; }
/* Shifts of the patterns for this frame, after the movement and the simulation step. D — drift of the current, m; C — the part of the own
   current of the sea in it, m; gustPos — path of the gusts, m */
function worldShift(wind, D, C, gustPos){
  const w = world, a = worldAcc, c = Math.cos(wind), s = Math.sin(wind);
  const turn = (x, z) => [c * x + s * z, -s * x + c * z], wrap = (x, p) => x - p * Math.round(x / p);
  const at = [w.x, w.z], wet = [w.x - D[0], w.z - D[1]], org = [w.ox, w.oz];
  w.drift = [D[0] - w.ox, D[1] - w.oz];
  /* Foam pattern: when the camera has gone too far from its zero, the zero moves to the camera and the pattern changes in one frame — once in kilometres */
  for (let i = 0; i < 2; i++){
    const near = wet[i] + a.base[i];
    if (Math.abs(near) > PAT_FAR) a.base[i] -= near;
    w.pat[i] = D[i] - org[i] - a.base[i];
  }
  /* The rows of plankton and the gusts lie along the wind. A turn of the wind turns them around the camera, not around the start: 10 km away one degree would
     carry them by 175 m. So the place of the camera in these axes is summed up step by step. The rows lie in the water, so for them the place is counted from the water
     that the own current carries; the gusts run through the air */
  const dG = turn(at[0] - a.at[0], at[1] - a.at[1]), dC = turn(C[0] - a.own[0], C[1] - a.own[1]);
  a.row = a.row.map((v, i) => wrap(v + dG[i] - dC[i], PLK_ROW_PER[i]));
  a.gust = [wrap(a.gust[0] + dG[0], GUST_PER), a.gust[1] + dG[1]];
  a.at = at; a.own = [C[0], C[1]];
  const rL = turn(w.x - w.ox, w.z - w.oz);
  w.plkRow = a.row.map((v, i) => wrap(v - rL[i], PLK_ROW_PER[i]));
  w.gust = [wrap(a.gust[0] - gustPos - rL[0], GUST_PER), a.gust[1] - rL[1]];
}
