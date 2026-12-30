/* The glow of the water around the lamps laid over the frame (scene/undershaft.wgsl), after the particles. Before a solid thing only the glow of the water before it counts */
@group(0) @binding(AUTO) var glowT: texture_2d<f32>;
@group(0) @binding(AUTO) var solidT: texture_2d<f32>;   /* 1 — a thing of a host is seen here */
/* Share of the glow that stays before a solid thing at the point p of the view ray d. Where the lamp is behind the thing, the water before it lies in its shadow and does not glow: else the lamp would shine through it.
   Before a side that the lamp lights all of it stays, and before the lantern itself: the lamp is inside it. Of several lamps — the mean by their light at the ray */
fn lampBefore(p: vec3f, d: vec3f) -> f32 {
  var sum = 0.0; var all = 0.0;
  for (var j = 0; j < lampN(); j++){
    let v = lampP(j).xyz - p; let q = lampP(j).xyz - cam.eye;
    let w = dot(lampC(j).rgb, vec3f(1.0)) / max(length(q - d * dot(q, d)), 0.15);
    sum += w * (1.0 - smoothstep(-0.1, 0.35, dot(v, d) / max(length(v), 1e-3)) * smoothstep(0.2, 0.45, length(v))); all += w;
  }
  return sum / max(all, 1e-20);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  pixel = at; lampFrom = 2 * LAMPS_MAX; let uv = at.xy * sea.pxS - 1.0; let q = cam.fwd + cam.right * uv.x + cam.up * uv.y; let d = normalize(q);
  if (!rayStartsUnder(d)) { discard; }
  var s = textureSampleLevel(glowT, clampS, uv * 0.5 + 0.5, 0.0); let z = textureLoad(depthT, vec2i(at.xy), 0).r;
  if (textureLoad(solidT, vec2i(at.xy), 0).r > 0.5){   /* the floor and the surface end the ray by themselves */
    let way = depthWay(z) * length(q); let k = way / max(s.a, 1e-3); s = vec4f(s.rgb * ((1.0 - exp2(-k * k)) * lampBefore(cam.eye + d * way, d)), s.a);
  }
  return vec4f(toneNoise(s.rgb, (hash21(at.xy) - 0.5) / 255.0), 0.0);
}
