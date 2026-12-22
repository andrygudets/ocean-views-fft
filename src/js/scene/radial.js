/* Water mesh: radial, in camera coordinates.
   A vertex is set by two angles from the camera: azimuth relative to the horizontal view direction
   and angle below the horizon. A ray with these angles meets the mean water level (y = 0), and the vertex
   stands there: rings around the point under the camera and rays from it. The angle ranges are fitted each
   frame to the view frustum with a margin (radFootprint), so the mesh covers what is visible and nothing more. */

/* Vertices: (u, v) = (i / cols, j / RAD_ROWS) — fractions of the azimuth and below-horizon angle ranges.
   Cell triangles: (a, c, b) and (b, c, d). Lines for wire mode: each cell has edges a–b, a–c, b–c,
   plus the closing edges of the last column (b–d) and the last row (c–d). */
const radMeshes = [1, 2].map(m => {
  const cols = RAD_COLS * m;
  const v = new Float32Array((cols + 1) * (RAD_ROWS + 1) * 2);
  for (let j = 0, k = 0; j <= RAD_ROWS; j++)
    for (let i = 0; i <= cols; i++){ v[k++] = i / cols; v[k++] = j / RAD_ROWS; }
  const row = cols + 1;
  const tri = new Uint32Array(cols * RAD_ROWS * 6), line = new Uint32Array((cols * RAD_ROWS * 3 + cols + RAD_ROWS) * 2);
  let t = 0, l = 0;
  for (let j = 0; j < RAD_ROWS; j++)
    for (let i = 0; i < cols; i++){
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      tri[t++] = a; tri[t++] = c; tri[t++] = b; tri[t++] = b; tri[t++] = c; tri[t++] = d;
      line[l++] = a; line[l++] = b;
      line[l++] = a; line[l++] = c;
      line[l++] = b; line[l++] = c;
      if (i === cols - 1){ line[l++] = b; line[l++] = d; }
      if (j === RAD_ROWS - 1){ line[l++] = c; line[l++] = d; }
    }
  return gpuMesh(v, 2, tri, line);
});
/* Which of the two meshes the angle ranges fp take: the shape error depends on the rows, not on the columns (numpy: 0.92 px against
   0.85 at the 95th percentile in a storm), but over a full circle 96 columns would be 3.75° wide */
function radWide(fp){ return fp.phi > 1.5 ? 1 : 0; }
function radMeshOf(fp){ return radMeshes[radWide(fp)]; }

/* radial mesh uniforms: angle ranges from radFootprint (fp), fan apex, grid size */
function radUniforms(fp){
  return { uYaw0: fp.yaw0, uPhi: fp.phi, uPsiLo: fp.psiLo, uPsiHi: fp.psiHi, uHm: fp.hm,
           uEyeXZ: [fp.ax, fp.az],   /* fan apex — slightly behind the camera */
           uGrid: [RAD_COLS * (1 + radWide(fp)), RAD_ROWS] };
}

/* Fit of the angle ranges to the view frustum, once per frame.
   Fw, Rt, Ut — unit camera vectors forward, right, up; th — tangent of half the vertical angle, asp — width to height; amp — the largest expected displacement
   of the surface from y = 0. Result: yaw0 — azimuth of the sector axis, phi — half-width in azimuth, psiLo and
   psiHi — below-horizon angles of the far and near edge, hm — the height the rings are placed by. */
function radFootprint(eye, Fw, Rt, Ut, th, asp, amp){
  const m = 1.15;   /* margin 15 % */
  const PI = Math.PI;
  const wrap = x => { while (x > PI) x -= 2 * PI; while (x <= -PI) x += 2 * PI; return x; };

  /* azimuth of the horizontal part of the view; when looking straight up or down — of the horizontal part of "up" */
  const yaw0 = Math.hypot(Fw[0], Fw[2]) >= 1e-3 ? Math.atan2(Fw[2], Fw[0]) : Math.atan2(Ut[2], Ut[0]);

  /* height for the rings: the camera may be low or below the mean level in a trough */
  const hm = Math.max(eye[1], 0.6 * amp);

  /* eight frustum directions: four corners and four edge midpoints */
  let psiMax = -PI, psiMin = PI, azMax = 0;
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]){
    const kx = sx * th * asp * m, ky = sy * th * m;
    const d = norm([Fw[0] + Rt[0] * kx + Ut[0] * ky, Fw[1] + Rt[1] * kx + Ut[1] * ky, Fw[2] + Rt[2] * kx + Ut[2] * ky]);
    const psi = Math.asin(Math.max(-1, Math.min(1, -d[1])));   /* below-horizon angle */
    const az = wrap(Math.atan2(d[2], d[0]) - yaw0);
    psiMax = Math.max(psiMax, psi); psiMin = Math.min(psiMin, psi);
    azMax = Math.max(azMax, Math.abs(az));
  }

  /* is the point straight under the camera inside the extended frustum? (down vector in camera axes) */
  const kz = -Fw[1], kx = -Rt[1], ky = -Ut[1];
  const nadirIn = kz > 0 && Math.abs(kx / kz) <= th * asp * m && Math.abs(ky / kz) <= th * m;

  /* near edge */
  let psiHi, phi;
  if (nadirIn){ psiHi = PI / 2; phi = PI; }   /* full circle */
  else { psiHi = psiMax; phi = Math.max(0.2, Math.min(PI, azMax + 0.08)); }

  /* Waves at the near edge: a crest of height amp is met by the ray closer to the camera than the plane.
     If the crest is comparable to the camera height, the ray may meet it right at its feet: the near edge
     is brought to the point under the camera. The azimuth range does not widen: the crest shortens
     the ray but does not change its azimuth, and no mesh behind the camera is needed. */
  if (amp >= 0.8 * hm) psiHi = PI / 2;
  else if (psiHi < PI / 2 - 1e-3) psiHi = Math.atan(Math.tan(psiHi) * hm / (hm - amp));

  /* Azimuth margin for the horizontal shift of vertices by waves. The azimuth range is taken by rays to the plane
     y = 0, while waves shift the vertices sideways too, by a metre or two. At distance such a shift is a negligible
     angle, but in the lower corners of the frame the water is a few metres from the camera, and the same shift pulls
     the mesh edge into the frame. So the margin is the angle under which the shift dispH is seen from the distance
     rNear to the nearest visible water: the nearer the near edge, the larger the margin. rNear accounts for the crest
     shortening the ray. */
  if (!nadirIn){
    const psiRaw = psiMax;                    /* largest below-horizon angle before the wave correction */
    const dispH = 0.2 * amp + 0.2;            /* horizontal shift of a vertex by waves, m */
    let margin = 0;
    if (psiRaw > 0.05){
      const rNear = psiRaw >= PI / 2 - 1e-3 ? 0 : (hm - Math.min(amp, 0.5 * hm)) / Math.tan(psiRaw);
      margin = Math.min(0.5, Math.atan(dispH / Math.max(rNear, 0.3)));
    }
    phi = Math.min(PI, phi + margin);
  }

  /* far edge: no farther than RAD_RMAX; if the horizon or sky is in frame — up to RAD_RMAX */
  const psiFloor = Math.atan(hm / RAD_RMAX);
  const psiLo = psiMin <= psiFloor ? psiFloor
              : Math.max(psiFloor, 0.95 * Math.atan(Math.tan(psiMin) * hm / (hm + amp)));

  /* the camera looks above the horizon: a thin far strip remains */
  if (psiHi < psiLo + 0.02) psiHi = psiLo + 0.02;

  /* The fan apex is behind the camera by the largest horizontal shift of vertices by waves: waves shift
     all near vertices to one side, and a fan with its apex straight under the camera would move away from it,
     leaving uncovered water in front of the camera. The angle ranges are counted from the camera: for the
     shifted apex they are slightly wider than needed, by design. */
  const back = 0.35 * amp + 0.5;   /* m */
  return { yaw0, phi, psiLo, psiHi, hm, back,
           ax: eye[0] - Math.cos(yaw0) * back, az: eye[2] - Math.sin(yaw0) * back };
}
