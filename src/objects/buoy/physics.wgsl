/* The physics of a buoy on an anchor, on the card: the twin of buoyphysics.js, change them together; the constants stand there and come from there (floating.js). What is written there of the forces holds here. The water is that of this very frame:
   between the last frame and this one it goes evenly (rate). All places are from the home of the buoy, m. Poses: 0 — the hull, 1 — the same for what is drawn: nothing when the eye is inside, 2 — the anchor, from 3 on the rings of the rope */
@group(0) @binding(AUTO) var<uniform> body: Body;
@group(0) @binding(AUTO) var<storage, read_write> posesOut: array<Pose>;
/* 0 — pos, born; 1 — vel, depth of the sea; 2 — tilt, spin; 3 — lead, rate; 4 — flow, anchor xz; 5 — turn of the anchor, height of the water at the last frame and where; then, from AT_X on, the points of the rope and their speeds */
@group(0) @binding(AUTO) var<storage, read_write> state: array<vec4f>;
const POINTS: i32 = ROPE_N + 1; const AT_X: i32 = 8; const AT_V: i32 = 8 + POINTS;
var<private> mass: f32;   /* kg: in calm water of 1025 kg/m³ the hull stands at its waterline; it does not depend on the sea */
var<private> x: array<vec3f, POINTS>; var<private> v: array<vec3f, POINTS>; var<private> was: array<vec3f, POINTS>;
var<private> bed: array<f32, POINTS>;   /* the lowest place of each point: it lies on the floor */
var<private> pos: vec3f; var<private> vel: vec3f; var<private> tilt: vec2f; var<private> spin: vec2f; var<private> lead: vec2f; var<private> flow: vec2f; var<private> seg: f32; var<private> rate: f32;
var<private> anchor: vec3f;   /* x, z, turn */
fn ground(p: vec2f) -> f32 { return floorHc(p + body.home, 0.3); }
fn capped(s: f32) -> f32 { return clamp(s, -1.5, 1.5); }
/* Height of the water and its slopes */
fn waterAt(p0: vec2f) -> vec3f {
  let p = p0 + body.home; let e = vec2f(0.25, 0.0); let w = sea.windD;
  return vec3f(waterHeightAt(p, w), capped(2.0 * (waterHeightAt(p + e, w) - waterHeightAt(p - e, w))), capped(2.0 * (waterHeightAt(p + e.yx, w) - waterHeightAt(p - e.yx, w))));
}
/* Velocity of the water z metres under the surface (common/ocean/waterpoint.js) */
fn waterRuns(z: f32) -> vec3f { let e = exp(-0.5 * z / max(1.0, 0.25 * dot(flow, flow))); let c = currentAt(body.current, z, body.depth); return vec3f(flow.x * e + c.x, rate * e, flow.y * e + c.y); }
fn ring() -> vec3f { let p = anchor.xy + RING.x * vec2f(cos(anchor.z), -sin(anchor.z)); return vec3f(p.x, ground(p) + RING.y, p.y); }
fn beds() { for (var i = 0; i < POINTS; i++) { bed[i] = ground(x[i].xz) + ROPE_R; } }
fn lay() {
  anchor = vec3f(-ROPE_AWAY * body.depth * sea.windD, atan2(-sea.windD.y, sea.windD.x));   /* against the wind, so that the buoy, carried by it, stands about its home */
  pos = vec3f(0.0, waterAt(vec2f(0.0)).x, 0.0); vel = vec3f(0.0); tilt = vec2f(0.0); spin = vec2f(0.0); lead = vec2f(0.0); flow = vec2f(0.0); rate = 0.0;
  let end = ring(); let foot = i32(ceil((EYE - ground(vec2f(0.0)) - ROPE_R) / seg));
  for (var i = 0; i < POINTS; i++){
    v[i] = vec3f(0.0);
    if (i < foot) { x[i] = vec3f(0.0, EYE - f32(i) * seg, 0.0); continue; }
    let p = mix(vec2f(0.0), end.xz, f32(i - foot) / f32(max(ROPE_N - foot, 1))); x[i] = vec3f(p.x, ground(p) + ROPE_R, p.y);
  }
  x[0].y = pos.y + EYE; x[ROPE_N] = end;
  beds();
}
/* Two neighbour points not farther apart than L; the hull is far heavier than the rope, the ring does not move */
fn pull(i: i32, L: f32) {
  let d = x[i + 1] - x[i]; let l = length(d);
  if (l <= L) { return; }
  let a = select(1.0, 1.0 / 330.0, i == 0); let b = select(1.0, 0.0, i + 1 == ROPE_N); let s = (l - L) / l / (a + b);
  x[i] += d * s * a; x[i + 1] -= d * s * b;
}
/* w — the water at the start of the frame's steps, at: where it was asked; late — so many seconds before the time of the frame */
fn advance(h: f32, w: vec3f, at: vec2f, late: f32) {
  let G = body.gravity; let end = ring();
  was = x;
  let k = 1.0 / (1.0 + dot(w.yz, w.yz)); let top = w.x + dot(w.yz, pos.xz - at) - rate * late;
  flow += (-G * w.yz * k - 0.08 * flow) * h;
  /* the hull */
  let wet = hullWet(stand(pos, upNow()), top, w.yz, pos.xz); let lift = body.rho * wet / mass; let deep = wet / hullShape[0].w; let over = max(top - pos.y, 0.0);
  vel += vec3f(-G * w.y * k * lift, G * (lift - 1.0), -G * w.z * k * lift) * h;
  let air = sea.speed * sea.windD; let push = 0.5 * body.air * SAIL * length(air) / mass * clamp(1.0 - (top - pos.y) / 2.5, 0.0, 1.0) * h; vel += push * vec3f(air.x, 0.0, air.y);
  let c = waterRuns(over); let r = vec3f(vel.x - c.x, vel.y - rate - dot(w.yz, flow), vel.z - c.z);
  let kh = exp(-deep * (0.1 + 0.23 * length(r.xz)) * h) - 1.0; let kv = exp(-deep * (2.5 + 0.8 * abs(r.y)) * h) - 1.0; vel += r * vec3f(kh, kv, kh);
  let d = x[ROPE_N] - x[0]; let l = length(d); let full = seg * f32(ROPE_N);
  if (l > full) { let q = EA / (full * mass); vel += d * (max(q * (l - full) - 0.4 * sqrt(q) * dot(vel, d) / l, 0.0) * h / l); }
  x[0] += vel * h;
  /* the rope: weight in the water and drag */
  let fall = G * (ROPE_RHO - body.rho) / (ROPE_RHO + body.rho);
  for (var i = 1; i < ROPE_N; i++){
    v[i].y -= fall * h; let q = v[i] - waterRuns(max(top - x[i].y, 0.0));
    v[i] += q * (1.0 / (1.0 + 4.7 * length(q) * h) - 1.0); x[i] += v[i] * h;
  }
  x[ROPE_N] = end;
  let free = x[0]; let L = seg * clamp(distance(x[0], x[ROPE_N]) / full, 1.0, GIVE);
  for (var it = 0; it < 5; it++){
    for (var i = 0; i < ROPE_N; i++) { pull(i, L); }
    for (var i = ROPE_N - 1; i >= 0; i--) { pull(i, L); }
    for (var i = 0; i < ROPE_N; i++){
      let e = x[i] - x[ROPE_N]; let far = length(e); let most = f32(ROPE_N - i) * L;
      if (far > most) { x[i] = x[ROPE_N] + e * most / far; }
      if (i > 0) { x[i].y = max(x[i].y, bed[i]); }
    }
  }
  for (var i = 1; i < ROPE_N; i++) { let lies = select(1.0, exp(-4.0 * h), x[i].y <= bed[i] + 1e-3); v[i] = (x[i] - was[i]) / h * vec3f(lies, 1.0, lies); }
  vel = (x[0] - was[0]) / h; pos = x[0] - (was[0] - posWas);
  posWas = pos;
  /* the lean: after the slope of the water and the pull of the rope aside */
  let force = (x[0].xz - free.xz) / (h * h) / G;
  lead += (clamp(force, vec2f(-0.8), vec2f(0.8)) - lead) * (1.0 - exp(-6.0 * h));
  spin += min(deep, 1.0) * (12.0 * (w.yz + 0.6 * lead - tilt) - 6.0 * spin) * h; tilt += spin * h;
}
var<private> posWas: vec3f;
fn upNow() -> vec3f { return normalize(vec3f(-0.8 * tilt.x, 1.0, -0.8 * tilt.y)); }
/* The hull at p by the shortest turn from upright to its lean */
fn stand(p: vec3f, up: vec3f) -> Pose { let k = 1.0 / (1.0 + up.y); return poseOf(p, vec3f(1.0 - up.x * up.x * k, -up.x, -up.x * up.z * k), up, vec3f(-up.x * up.z * k, -up.z, 1.0 - up.z * up.z * k)); }
/* A smooth line through the points of the rope (Catmull — Rom), j — quarters of a piece */
fn lineAt(j: i32) -> vec3f {
  let i = min(j / ROPE_K, ROPE_N - 1); let t = f32(j) / f32(ROPE_K) - f32(i); let a = x[max(i - 1, 0)]; let b = x[i]; let c = x[i + 1]; let d = x[min(i + 2, ROPE_N)];
  return b + 0.5 * t * (c - a + t * (2.0 * a - 5.0 * b + 4.0 * c - d + t * (3.0 * (b - c) + d - a)));
}
@compute @workgroup_size(1) fn main() {
  let fresh = state[0].w != f32(body.born) || state[1].w != body.depth;   /* in a sea of another depth it is moored anew */
  seg = ROPE_LEN * body.depth / f32(ROPE_N); mass = 1025.0 * hullShape[0].w;
  if (fresh) { lay(); } else {
    pos = state[0].xyz; vel = state[1].xyz; tilt = state[2].xy; spin = state[2].zw; lead = state[3].xy; rate = state[3].z; flow = state[4].xy; anchor = vec3f(state[4].zw, state[5].x);
    for (var i = 0; i < POINTS; i++) { x[i] = state[AT_X + i].xyz; v[i] = state[AT_V + i].xyz; }
    beds();
  }
  let at = pos.xz; let w = waterAt(at);
  if (!fresh && body.dt > 0.0){
    /* how fast the water rises: by its height here now and at the last frame there */
    let up = (w.x - state[5].y - dot(w.yz, at - state[5].zw)) / body.dt;
    rate += (clamp(up, -25.0, 25.0) - rate) * (1.0 - exp(-body.dt / 0.018));
    let n = i32(ceil(body.dt / 0.008)); let h = body.dt / f32(n);
    posWas = pos;
    for (var i = 0; i < n; i++) { advance(h, w, at, f32(n - 1 - i) * h); }
  }
  let up = upNow(); x[0] = pos + EYE * up; x[ROPE_N] = ring();
  state[0] = vec4f(pos, f32(body.born)); state[1] = vec4f(vel, body.depth); state[2] = vec4f(tilt, spin); state[3] = vec4f(lead, rate, 0.0); state[4] = vec4f(flow, anchor.xy); state[5] = vec4f(anchor.z, w.x, at);
  for (var i = 0; i < POINTS; i++) { state[AT_X + i] = vec4f(x[i], 0.0); state[AT_V + i] = vec4f(v[i], 0.0); }
  /* the poses */
  let home = vec3f(body.home.x, 0.0, body.home.y); let o = body.first; let hull = stand(home + pos, up); posesOut[o] = hull;
  if (distance(cam.eye, home + pos) > 2.2) { posesOut[o + 1u] = hull; } else { posesOut[o + 1u] = poseOf(home + pos, vec3f(0.0), vec3f(0.0), vec3f(0.0)); }
  let c = cos(anchor.z); let s = sin(anchor.z); posesOut[o + 2u] = poseOf(home + vec3f(anchor.x, x[ROPE_N].y - RING.y, anchor.y), vec3f(c, 0.0, -s), vec3f(0.0, 1.0, 0.0), vec3f(s, 0.0, c));
  let last = ROPE_N * ROPE_K; var u = vec3f(0.6, 0.1, 0.8);
  for (var j = 0; j <= last; j++){
    let f = normalize(lineAt(min(j + 1, last)) - lineAt(max(j - 1, 0)) + vec3f(0.0, 1e-7, 0.0));
    u = normalize(u - dot(u, f) * f + vec3f(1e-6, 0.0, 0.0)); posesOut[o + 3u + u32(j)] = poseOf(home + lineAt(j), u, cross(f, u), f);
  }
}
