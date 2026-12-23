/* Water mesh: laid by the screen. A vertex is a place (u, v) of the frame: columns divide its width, rows — its height from the lower edge to the upper one or to the horizon; the ray of that
   place meets the mean water level (y = 0), and the vertex stands there. At any tilt of the camera the number of lines across the frame is the same. Seen straight down the cells are squares on the
   screen: RAD_SIDE of them along the longer side of the window and as many as fit along the other. The rows are turns around the axis across the view and not around the vertical: the point under the
   camera is a place like any other. The ranges are fitted each frame to the view with a margin for the waves (radFootprint); the formulas are in shaders/common/fan.glsl. */

/* Numbers of columns and rows for a window, width to height asp. In steps of 15 % of the shape: while a window is stretched, few meshes are built */
function radGrid(asp){
  const a = Math.exp(0.14 * Math.round(Math.log(Math.min(Math.max(asp, 0.4), 2.6)) / 0.14));
  return a >= 1 ? [RAD_SIDE, Math.round(RAD_SIDE / a)] : [Math.round(RAD_SIDE * a), RAD_SIDE];
}
/* Four vertices of its own for each cell: (4·column + corner, row), corners around the cell. The shader picks the diagonal of each cell (common/meshcell.glsl), always from the second corner to the fourth.
   Lines for wire mode: the sides of the cell and the diagonal */
const radMeshes = new Map();
function radMeshOf([cols, rows]){
  const key = cols + 'x' + rows;
  if (radMeshes.has(key)) return radMeshes.get(key);
  const n = cols * rows, v = new Float32Array(n * 8), tri = new Uint32Array(n * 6), line = new Uint32Array(n * 10);
  for (let j = 0, c = 0; j < rows; j++)
    for (let i = 0; i < cols; i++, c++){
      const o = 4 * c;
      for (let k = 0; k < 4; k++){ v[2 * (o + k)] = 4 * i + k; v[2 * (o + k) + 1] = j; }
      tri.set([o, o + 1, o + 3, o + 3, o + 1, o + 2], 6 * c);
      line.set([o, o + 1, o + 1, o + 2, o + 2, o + 3, o + 3, o, o + 1, o + 3], 10 * c);
    }
  const mesh = gpuMesh(v, 2, tri, line);
  radMeshes.set(key, mesh);
  return mesh;
}

/* Uniforms of shaders/common/fan.glsl */
function radUniforms(fp){
  return { uFanH: fp.y, uFanR: RAD_RMAX, uFanL: fp.pass, uFanW: fp.low, uFanS: fp.rows, uEyeXZ: fp.at, uFanF: fp.f, uFan: [fp.hm, fp.pitch, fp.near, fp.far], uFanG: [fp.edge.t, fp.edge.a, fp.edge.k, fp.wide], uGrid: fp.grid };
}

/* Fit of the mesh to the view, once per frame. eye — the camera; views — what it must cover: [forward, right, up] unit vectors, downward ones: the camera itself, and for a camera under the water or
   at its surface its reflection in the plane y = 0, which looks down at what the camera sees above it; th — tangent of half the vertical angle, asp — width to height; hs — height of the waves; over — height of the camera over the water, m.
   The mesh covers the frame and RAD_EDGE of it around. The waves move the water aside and lift it: the margin for them, by RAD_AWAY and RAD_LOW of their height, is more columns, up to RAD_MAX, and a longer way for the rows */
const FAN_K_JS = 18;   /* as FAN_K in shaders/common/fan.glsl */
const RAD_EDGE = 0.05, RAD_AWAY = [0.8, 0.8], RAD_LOW = 0.5;
function radFootprint(eye, height, views, th, asp, hs, over){
  const m = 1 + RAD_EDGE;
  /* direction of the view on the water; when looking straight up or down — of the horizontal part of "up" */
  const [Fw, , Ut] = views[0], h = Math.hypot(Fw[0], Fw[2]), f = h >= 1e-3 ? [Fw[0] / h, Fw[2] / h] : (g => [Ut[0] / g, Ut[2] / g])(Math.hypot(Ut[0], Ut[2]));
  const pitch = Math.asin(Math.max(-1, Math.min(1, Math.max(...views.map(v => -v[0][1])))));
  const hm = Math.max(height, 0.7 * hs + 0.9);   /* the camera may be low or below the mean level in a trough; from a lower height the rows would stand too far from each other among the waves around */
  /* the even part of the rows: the frame along its height */
  const a = Math.min(Math.atan(th * m), 1.2), t = Math.tan(a), edge = { a, t, k: 1 / (1 + t * t) }, cosE = Math.cos(a);
  const row = x => Math.abs(x) < a ? Math.tan(x) : Math.sign(x) * (t + (Math.abs(x) - a) / edge.k);
  let hi = 0, lo = Math.PI, wide = 0;
  for (const [F, R, U] of views) for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]){
    const kx = sx * th * asp * m, ky = sy * th * m, d = [0, 1, 2].map(i => F[i] + R[i] * kx + U[i] * ky);
    const ahead = d[0] * f[0] + d[2] * f[1], side = d[2] * f[0] - d[0] * f[1], ang = Math.atan2(-d[1], ahead);   /* −π…π, 0 — the horizon ahead */
    hi = Math.max(hi, ang); lo = Math.min(lo, ang);
    wide = Math.max(wide, Math.abs(side) / Math.hypot(d[1], ahead) / Math.max(Math.cos(ang - pitch), cosE));
  }
  /* The rows are laid from the height hm, and the rays of the frame meet the water at its own height: `over` under the camera */
  const at = (ang, h, off) => Math.atan2(hm, h / Math.tan(ang) + off), floor = Math.atan(hm / RAD_RMAX), top = Math.PI - 0.02;
  over = Math.max(over, 0.02 * hm);
  const feet = Math.min(over, Math.max(height - 0.6 * hs, 0.02 * hm));   /* the lower edge of the frame is laid by the height of the camera and not by the wave under it, or all rows would run with every wave */
  hi = Math.min(hi, top);
  const grid = radGrid(asp), farT = row((lo <= floor ? floor : Math.max(at(lo, Math.max(hm, over) + RAD_LOW * hs, RAD_AWAY[1] * hs), floor)) - pitch);
  /* The near edge for the lower ray of the frame; along the water, up to a tilt of STEADY, it does not follow the ray, and the rows stand still while the camera tilts */
  const STEADY = 0.25, nearA = ang => Math.min(at(Math.min(ang, top), feet, -RAD_AWAY[1] * hs), 3.1), low0 = Math.min(hi + Math.max(STEADY - pitch, 0), top);
  const nearT = row(nearA(low0) - pitch), along = 1 - smooth(0.3, 0.8, pitch), sum = a => -Math.asinh(FAN_K_JS * Math.tan(0.5 * a));   /* fanS, fanTh in shaders/common/fan.glsl */
  const s0 = sum(nearA(hi + STEADY - pitch)), rows = [s0, sum(floor), sum(nearA(low0)) - s0];
  /* The number of the rows is always the same: were it to follow the view, all of them would jump along the crests at every change. Looking down the cells are squares, and the spare rows lie beyond the near edge */
  const square = (row(Math.max(Math.min(at(hi, feet, 0), top), lo + 0.02) - pitch) - row(Math.max(lo, floor) - pitch)) / grid[1];
  const far = farT, near = far + RAD_ROWS * Math.max((nearT - farT) / RAD_ROWS, square * (1 - along), 1e-4);
  const low = over + RAD_LOW * hs, away = RAD_AWAY[0] * hs;
  /* the narrowest row of the frame is the near one: the way of the water aside is the largest share of it */
  const slant = Math.hypot(low, over / Math.tan(hi)), half = wide * slant;
  const sideN = Math.min(8 * Math.ceil(Math.max(grid[0] / 2 * away / half, 0) / 8), (RAD_MAX - grid[0]) >> 1), cols = grid[0] + 2 * sideN;
  const need = (half + away) / (half * cols / grid[0]);   /* above 1 — not enough columns: the near rows alone are wider */
  return { at: [eye[0], eye[2]], y: eye[1], f, hm, pitch, near, far, grid: [cols, RAD_ROWS], low: low * Math.max(need, 1), rows, edge, wide: wide * cols / grid[0], pass: 6 * hs + 10 };
}
