/* The page while it has no sea yet: an even background, lighter to the middle of the height. The sea takes its place */
@group(0) @binding(AUTO) var<uniform> frame: Frame;
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let y = at.y / frame.size.y;
  return vec4f(mix(vec3f(0.02, 0.10, 0.16), vec3f(0.30, 0.50, 0.62), 1.0 - abs(2.0 * y - 1.0)), 1.0);
}
