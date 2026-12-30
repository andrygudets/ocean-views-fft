/* Bodies of a host that the card moves (webgpu/scene/bodies.js): each writes its poses, matrices from its own axes to the local coordinates of the frame, m. Things and lamps stand in a pose, by its number */
struct Pose { m0: vec4f, m1: vec4f, m2: vec4f, }   /* by rows */
fn posePoint(q: Pose, p: vec3f) -> vec3f { let v = vec4f(p, 1.0); return vec3f(dot(q.m0, v), dot(q.m1, v), dot(q.m2, v)); }
fn poseTurn(q: Pose, v: vec3f) -> vec3f { return vec3f(dot(q.m0.xyz, v), dot(q.m1.xyz, v), dot(q.m2.xyz, v)); }
/* The pose of a body at p with the axes x, y, z */
fn poseOf(p: vec3f, x: vec3f, y: vec3f, z: vec3f) -> Pose { return Pose(vec4f(x.x, y.x, z.x, p.x), vec4f(x.y, y.y, z.y, p.y), vec4f(x.z, y.z, z.z, p.z)); }
/* What the shader of a body gets: first — number of its first pose; born — another one than in its state: it has just come into the water and begins anew; dt — step of the world, s; home — its place, local, m; density of the water and of the
   air, kg/m³; gravity, m/s²; current — the own one of the sea at the surface, m/s; depth of the sea, m */
struct Body { home: vec2f, current: vec2f, dt: f32, rho: f32, air: f32, gravity: f32, depth: f32, first: u32, born: u32, }
/* The current at the depth z ≥ 0, m/s: currentAt (common/ocean/medium.js), change them together */
fn currentAt(own: vec2f, z: f32, depth: f32) -> vec2f {
  return 0.03 * sea.speed * (0.1 + 0.9 * exp(-z / (1.0 + 0.5 * sea.hs))) * sea.windD + pow(max(1.0 - z / depth, 0.0), 1.0 / 7.0) * own;
}
