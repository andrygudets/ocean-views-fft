/* A plain material: the colour of the vertices; skin.x — how much of the own light of the thing this part gives */
struct Own { colour: vec3f, rough: f32, normal: vec3f, glow: vec3f, }
fn ownMove(w: vec3f, sway: vec4f, place: vec3f, size: f32, base: vec3f) -> vec3f { return w; }
fn ownLook(q: Corner, to: vec3f, k: f32) -> Own { return Own(q.colour.rgb, q.colour.a, normalize(q.normal), q.glow * q.skin.x); }
