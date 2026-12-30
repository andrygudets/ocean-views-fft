/* A triangle of the floor (scene/floorsplit.wgsl): h — heights of its corners, m: the two ends of the longest side and the corner across from it; at — where that corner stands in the world and the way from it to the middle of the longest side, both in 1/32 m */
struct Bit { h: vec4f, at: vec4i }
const BIT_UNIT: f32 = 1.0 / 32.0;
/* The corners, local, m */
fn bitCorners(at: vec4i) -> array<vec2f, 3> { let m = at.xy + at.zw; let e = vec2i(-at.w, at.z); return array<vec2f, 3>(vec2f(m + e) * BIT_UNIT - sea.org, vec2f(m - e) * BIT_UNIT - sea.org, vec2f(at.xy) * BIT_UNIT - sea.org); }
fn bitHeight(p: vec2i) -> f32 { return floorGround(vec2f(p) * BIT_UNIT, 0.3).x - sea.floorDepth - sea.floorDrop; }
