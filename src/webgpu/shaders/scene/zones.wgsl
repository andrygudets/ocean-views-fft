/* How far the waves of a body run (scene/flow.wgsl), for the eye: a line on the drawn water, over the frame, along the edge of the egg, flowShape there. It lies on the rest points of the water, so it goes with the waves */
@group(0) @binding(AUTO) var<uniform> zone: Zone;   /* the egg, m: radius of the small circle, from the body to the far end, radius of the large circle */
const ZONE_MOST: f32 = 15.5;   /* as FLOW_MOST in scene/flow.wgsl */
/* How far the edge of the egg is, m, below 0 outside; m — from flowSeen.from_ */
fn zoneEdge(m: vec2f) -> f32 {
  let d = m - flowSeen.mid; let a = flowSeen.along;
  return min(eggEdge(vec2f(dot(d, a), d.y * a.x - d.x * a.y), zone.fore, zone.wide, zone.long - zone.wide), ZONE_MOST - length(d - 0.5 * (zone.long - zone.fore) * a));
}
/* A line where f is 0, half pixels to each side; go — how f changes to the next pixel, across and up */
fn zoneLine(f: f32, go: vec2f, half: f32) -> f32 { return 1.0 - smoothstep(half - 0.5, half + 0.5, abs(f) / max(length(go), 1e-9)); }
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  if (!fromMesh(at.xy) || flowSeen.on < 0.5) { discard; }
  let m = vRest - flowSeen.from_; let e = zoneEdge(m); let line = zoneLine(e, vec2f(zoneEdge(m + gX), zoneEdge(m + gY)) - e, 1.8);
  if (line <= 0.0) { discard; }
  return vec4f(toneOf(vec3f(1.0, 0.93, 0.0)) * line, line);
}
