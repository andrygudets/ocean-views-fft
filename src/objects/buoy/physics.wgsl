/* The physics of a buoy on an anchor, on the card: the twin of buoyphysics.js, change them together; the constants stand there and come from there (floating.js). What is written there of the forces holds here; the steps are longer, one in a frame of up to 34 ms. The water is that of this very frame:
   between the last frame and this one it goes evenly (rate). All places are from the home of the buoy, m. Poses: 0 — the hull, 1 — the same for what is drawn: nothing when the eye is inside, 2 — the anchor, from 3 on the rings of the rope */
@group(0) @binding(AUTO) var<uniform> body: Body;
@group(0) @binding(AUTO) var<storage, read_write> posesOut: array<Pose>;
/* 0 — pos, born; 1 — vel, depth of the sea; 2 — tilt, spin; 3 — lead, rate; 4 — flow, anchor xz; 5 — turn of the anchor, height of the water at the last frame and where; then, from AT_X on, the points of the rope and their speeds */
@group(0) @binding(AUTO) var<storage, read_write> state: array<vec4f>;
const POINTS: i32 = ROPE_N + 1; const AT_X: i32 = 8; const AT_V: i32 = 8 + POINTS;
var<private> mass: f32;   /* kg: in calm water of 1025 kg/m³ the hull stands at its waterline; it does not depend on the sea */
/* All that can be counted side by side is given to 64 lanes: the questions about the water, the hull by its wedges, the points of the rope, its rings. The lane 0 alone has the hull and pulls the rope, for there each piece waits for the one before it; what the others need of it stands in told.
   The points of the rope and their speeds. In the memory of the group: what a lane has of its own is slow when it is read by a number that changes */
var<workgroup> x: array<vec3f, POINTS>; var<workgroup> v: array<vec3f, POINTS>; var<workgroup> was: array<vec3f, POINTS>;
var<workgroup> bed: array<f32, POINTS>;   /* the lowest place of each point: it lies on the floor */
struct Told { pose: Pose, water: vec3f, at: vec2f, flow: vec2f, rate: f32, top: f32 }   /* pose of the hull; the water where it was asked for, height and slopes, and where; its motion; its height at this step */
var<workgroup> told: Told;
var<workgroup> tops: array<f32, 5>;        /* height of the water at the hull and beside it */
var<workgroup> wedges: array<f32, HULL_DIRS>;   /* volume under the water, by directions */
var<private> end: vec3f;   /* the ring of the anchor */
var<private> pos: vec3f; var<private> vel: vec3f; var<private> tilt: vec2f; var<private> spin: vec2f; var<private> lead: vec2f; var<private> flow: vec2f; var<private> seg: f32; var<private> rate: f32;
var<private> anchor: vec3f;   /* x, z, turn */
fn ground(p: vec2f) -> f32 { return floorHc(p + body.home, 0.3); }
fn capped(s: f32) -> f32 { return clamp(s, -1.5, 1.5); }
/* Velocity of the water z metres under the surface (common/ocean/waterpoint.js) */
fn waterRuns(z: f32, flow: vec2f, rate: f32) -> vec3f { let e = exp(-0.5 * z / max(1.0, 0.25 * dot(flow, flow))); let c = currentAt(body.current, z, body.depth); return vec3f(flow.x * e + c.x, rate * e, flow.y * e + c.y); }
fn ring() -> vec3f { let p = anchor.xy + RING.x * vec2f(cos(anchor.z), -sin(anchor.z)); return vec3f(p.x, ground(p) + RING.y, p.y); }
fn lay() {
  anchor = vec3f(-ROPE_AWAY * body.depth * sea.windD, atan2(-sea.windD.y, sea.windD.x));   /* against the wind, so that the buoy, carried by it, stands about its home */
  pos = vec3f(0.0, waterHeightAt(body.home, sea.windD), 0.0); vel = vec3f(0.0); tilt = vec2f(0.0); spin = vec2f(0.0); lead = vec2f(0.0); flow = vec2f(0.0); rate = 0.0;
  end = ring(); let foot = i32(ceil((EYE - ground(vec2f(0.0)) - ROPE_R) / seg));
  for (var i = 0; i < POINTS; i++){
    v[i] = vec3f(0.0);
    if (i < foot) { x[i] = vec3f(0.0, EYE - f32(i) * seg, 0.0); continue; }
    let p = mix(vec2f(0.0), end.xz, f32(i - foot) / f32(max(ROPE_N - foot, 1))); x[i] = vec3f(p.x, ground(p) + ROPE_R, p.y);
  }
  x[0].y = pos.y + EYE; x[ROPE_N] = end;
}
/* Two neighbour points not farther apart than L; the hull is far heavier than the rope, the ring does not move */
fn pull(i: i32, L: f32) {
  let d = x[i + 1] - x[i]; let l2 = dot(d, d);
  if (l2 <= L * L) { return; }
  let l = sqrt(l2);
  let a = select(1.0, 1.0 / 330.0, i == 0); let b = select(1.0, 0.0, i + 1 == ROPE_N); let s = (l - L) / l / (a + b);
  x[i] += d * s * a; x[i + 1] -= d * s * b;
}
/* The hull in a step of h s, by the lane 0. wet — what of it is under the water, m³; then the rope does its part (drift), and the two are brought together (tie) */
fn advance(h: f32, wet: f32) {
  let G = body.gravity; let w = told.water; let top = told.top;
  let k = 1.0 / (1.0 + dot(w.yz, w.yz)); let lift = body.rho * wet / mass; let deep = wet / hullShape[0].w; let over = max(top - pos.y, 0.0); under = deep;
  vel += vec3f(-G * w.y * k * lift, G * (lift - 1.0), -G * w.z * k * lift) * h;
  let air = sea.speed * sea.windD; let push = 0.5 * body.air * SAIL * length(air) / mass * clamp(1.0 - (top - pos.y) / 2.5, 0.0, 1.0) * h; vel += push * vec3f(air.x, 0.0, air.y);
  let c = waterRuns(over, flow, rate); let r = vec3f(vel.x - c.x, vel.y - rate - dot(w.yz, flow), vel.z - c.z);
  let kh = exp(-deep * (0.1 + 0.23 * length(r.xz)) * h) - 1.0; let kv = exp(-deep * (2.5 + 0.8 * abs(r.y)) * h) - 1.0; vel += r * vec3f(kh, kv, kh);
  let d = x[ROPE_N] - x[0]; let l = length(d); let full = seg * f32(ROPE_N);
  if (l > full) { let q = EA / (full * mass); vel += d * (max(q * (l - full) - 0.4 * sqrt(q) * dot(vel, d) / l, 0.0) * h / l); }
  was[0] = x[0]; x[0] += vel * h;
}
/* A point of the rope: weight in the water and drag */
fn drift(i: i32, h: f32) {
  let G = body.gravity; let fall = G * (ROPE_RHO - body.rho) / (ROPE_RHO + body.rho); var p = x[i]; var u = v[i]; was[i] = p;
  u.y -= fall * h; let q = u - waterRuns(max(told.top - p.y, 0.0), told.flow, told.rate); u += q * (1.0 / (1.0 + 4.7 * length(q) * h) - 1.0); v[i] = u; x[i] = p + u * h;
}
fn tie(h: f32) {
  let free = x[0]; let L = seg * clamp(distance(x[0], end) / (seg * f32(ROPE_N)), 1.0, GIVE);
  for (var it = 0; it < 2; it++){
    for (var i = 0; i < ROPE_N; i++) { pull(i, L); }
    for (var i = ROPE_N - 1; i >= 0; i--) { pull(i, L); }
    for (var i = 0; i < ROPE_N; i++){
      var p = x[i]; let e = p - end; let far = dot(e, e); let most = f32(ROPE_N - i) * L;
      if (far > most * most) { p = end + e * most / sqrt(far); }
      if (i > 0) { p.y = max(p.y, bed[i]); }
      x[i] = p;
    }
  }
  vel = (x[0] - was[0]) / h; pos = x[0] - (was[0] - pos);
  /* the lean: after the slope of the water and the pull of the rope aside */
  let force = (x[0].xz - free.xz) / (h * h) / body.gravity;
  lead += (clamp(force, vec2f(-0.8), vec2f(0.8)) - lead) * (1.0 - exp(-6.0 * h));
  spin += min(under, 1.0) * (12.0 * (told.water.yz + 0.6 * lead - tilt) - 6.0 * spin) * h; tilt += spin * h;
}
var<private> under: f32;   /* the volume under the water over that in calm water */
fn upNow() -> vec3f { return normalize(vec3f(-0.8 * tilt.x, 1.0, -0.8 * tilt.y)); }
/* The hull at p by the shortest turn from upright to its lean */
fn stand(p: vec3f, up: vec3f) -> Pose { let k = 1.0 / (1.0 + up.y); return poseOf(p, vec3f(1.0 - up.x * up.x * k, -up.x, -up.x * up.z * k), up, vec3f(-up.x * up.z * k, -up.z, 1.0 - up.z * up.z * k)); }
/* A smooth line through the points of the rope (Catmull — Rom), j — quarters of a piece */
fn lineAt(j: i32) -> vec3f {
  let i = min(j / ROPE_K, ROPE_N - 1); let t = f32(j) / f32(ROPE_K) - f32(i); let a = x[max(i - 1, 0)]; let b = x[i]; let c = x[i + 1]; let d = x[min(i + 2, ROPE_N)];
  return b + 0.5 * t * (c - a + t * (2.0 * a - 5.0 * b + 4.0 * c - d + t * (3.0 * (b - c) + d - a)));
}
@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) lane: u32) {
  let j = i32(lane); let first = lane == 0u; let fresh = state[0].w != f32(body.born) || state[1].w != body.depth;   /* in a sea of another depth it is moored anew */
  seg = ROPE_LEN * body.depth / f32(ROPE_N); mass = 1025.0 * hullShape[0].w;
  if (first) {
    if (fresh) { lay(); } else {
      pos = state[0].xyz; vel = state[1].xyz; tilt = state[2].xy; spin = state[2].zw; lead = state[3].xy; rate = state[3].z; flow = state[4].xy; anchor = vec3f(state[4].zw, state[5].x); end = ring();
    }
    told.at = pos.xz;
  }
  if (!fresh && j < POINTS) { x[j] = state[AT_X + j].xyz; v[j] = state[AT_V + j].xyz; }
  workgroupBarrier();
  if (j < POINTS) { bed[j] = ground(x[j].xz) + ROPE_R; }
  if (j < 5) { let e = array<vec2f, 5>(vec2f(0.0), vec2f(0.25, 0.0), vec2f(-0.25, 0.0), vec2f(0.0, 0.25), vec2f(0.0, -0.25))[j]; tops[j] = waterHeightAt(told.at + e + body.home, sea.windD); }
  workgroupBarrier();
  let n = i32(ceil(body.dt / 0.034)); let h = body.dt / f32(max(n, 1)); let at = told.at;
  if (first) {
    let w = vec3f(tops[0], capped(2.0 * (tops[1] - tops[2])), capped(2.0 * (tops[3] - tops[4]))); told.water = w;
    if (!fresh && body.dt > 0.0) {   /* how fast the water rises: by its height here now and at the last frame there */
      let up = (w.x - state[5].y - dot(w.yz, at - state[5].zw)) / body.dt; rate += (clamp(up, -25.0, 25.0) - rate) * (1.0 - exp(-body.dt / 0.018));
    }
  }
  for (var i = 0; i < n; i++) {
    if (first && !fresh) {
      let w = told.water; flow += (-body.gravity * w.yz / (1.0 + dot(w.yz, w.yz)) - 0.08 * flow) * h;
      told.top = w.x + dot(w.yz, pos.xz - at) - rate * f32(n - 1 - i) * h; told.pose = stand(pos, upNow()); told.flow = flow; told.rate = rate;
    }
    workgroupBarrier();
    if (!fresh) { if (lane < HULL_DIRS) { wedges[lane] = hullWedge(told.pose, lane, told.top, told.water.yz, vec2f(told.pose.m0.w, told.pose.m2.w)).w; } if (j > 0 && j < ROPE_N) { drift(j, h); } }
    workgroupBarrier();
    if (first && !fresh) { var wet = 0.0; for (var q = 0u; q < HULL_DIRS; q++) { wet += wedges[q]; } advance(h, wet); tie(h); }
    workgroupBarrier();
    if (!fresh && j > 0 && j < ROPE_N) { let lies = select(1.0, exp(-4.0 * h), x[j].y <= bed[j] + 1e-3); v[j] = (x[j] - was[j]) / h * vec3f(lies, 1.0, lies); }
    workgroupBarrier();
  }
  /* the poses */
  let home = vec3f(body.home.x, 0.0, body.home.y); let o = body.first;
  if (first) {
    let up = upNow(); x[0] = pos + EYE * up; x[ROPE_N] = end; v[0] = vec3f(0.0);
    state[0] = vec4f(pos, f32(body.born)); state[1] = vec4f(vel, body.depth); state[2] = vec4f(tilt, spin); state[3] = vec4f(lead, rate, 0.0); state[4] = vec4f(flow, anchor.xy); state[5] = vec4f(anchor.z, told.water.x, at);
    let hull = stand(home + pos, up); posesOut[o] = hull;
    if (distance(cam.eye, home + pos) > 2.2) { posesOut[o + 1u] = hull; } else { posesOut[o + 1u] = poseOf(home + pos, vec3f(0.0), vec3f(0.0), vec3f(0.0)); }
    let c = cos(anchor.z); let s = sin(anchor.z); posesOut[o + 2u] = poseOf(home + vec3f(anchor.x, end.y - RING.y, anchor.y), vec3f(c, 0.0, -s), vec3f(0.0, 1.0, 0.0), vec3f(s, 0.0, c));
  }
  workgroupBarrier();
  if (j < POINTS) { state[AT_X + j] = vec4f(x[j], 0.0); state[AT_V + j] = vec4f(v[j], 0.0); }
  /* the rings: all turned by one direction, that across the rope, which no piece of it runs along, so they do not twist */
  let last = ROPE_N * ROPE_K; let way = x[ROPE_N].xz - x[0].xz; let side = select(vec3f(1.0, 0.0, 0.0), vec3f(-way.y, 0.0, way.x), dot(way, way) > 0.01);
  for (var q = j; q <= last; q += 64){
    let f = normalize(lineAt(min(q + 1, last)) - lineAt(max(q - 1, 0)) + vec3f(0.0, 1e-7, 0.0));
    let u = normalize(side - dot(side, f) * f + vec3f(1e-6, 0.0, 0.0)); posesOut[o + 3u + u32(q)] = poseOf(home + lineAt(q), u, cross(f, u), f);
  }
}
