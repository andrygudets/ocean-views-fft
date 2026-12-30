/* Foam, bubbles and spray of the next step. FOAM_STORE, SPRAY_STORE — the formats that this card can write (js/webgpu/ocean/targets.js) */
@group(0) @binding(AUTO) var foamOut: texture_storage_2d<FOAM_STORE, write>;
@group(0) @binding(AUTO) var sprayOut: texture_storage_2d<SPRAY_STORE, write>;

/* Previous foam at point uv: bilinear, weights in float (texelFetch of level 0, the tile repeats). The drift shift
   per frame is hundredths of a cell, and a hardware filter weight is a multiple of ~1/256: the drift speed was
   off by +14 / −24 %, and the foam density slid away from the pattern that travels by the exact drift D. */
fn prevAt(uv: vec2f) -> vec2f {
  let x = uv * sea.foamN - 0.5;
  let i = floor(x); let f = x - i;
  let m = i32(sea.foamN) - 1;   /* FOAM_N is a power of two */
  let a = vec2i(i) & vec2i(m); let b = (vec2i(i) + 1) & vec2i(m);
  let t00 = textureLoad(foamT, a, 0).rg; let t10 = textureLoad(foamT, vec2i(b.x, a.y), 0).rg;
  let t01 = textureLoad(foamT, vec2i(a.x, b.y), 0).rg; let t11 = textureLoad(foamT, b, 0).rg;
  return mix(mix(t00, t10, f.x), mix(t01, t11, f.x), f.y);
}

fn jac(uv: vec2f) -> f32 {
  let j = textureSampleLevel(jacT, wrapS, uv, 0.0).xyz;
  return (1.0 - j.x) * (1.0 - j.y) - j.z * j.z;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) q: vec3u) {
  pixel = vec4f(vec2f(q.xy) + 0.5, 0.0, 1.0);
  let px = vec2f(1.0 / sea.foamN);
  let uv = pixel.xy * px;
  /* Foam is born only where the mask of breaking (4th channel) is above 0 within a few metres. Its level 2, cells of 16 m, holds all of them: most of the sea ends here. */
  var inj = 0.0; var act = 0.0; var bub = 0.0;
  if (textureSampleLevel(jacT, wrapS, uv, 2.0).a > 0.0){
    let J = jac(uv);
    /* Foam is born only on the crest top, not on the whole slope before it: the active breaking zone is
       a small area on the front slope at the very top. Foam accumulates in rest coordinates, and the crest
       travels through them at the phase speed, so the trail behind the crest builds up by itself and decays in seconds. */
    /* crest-top mask: the Jacobian here is not higher than ~2 m ahead and behind along the wave */
    let Jf = jac(uv + sea.windD * px * 2.0); let Jb = jac(uv - sea.windD * px * 2.0);
    let crest = 1.0 - smoothstep(0.0, 0.03, J - min(Jf, Jb));
    /* the sharper the crest, the denser the foam: the strength is set straight by the collapse depth, with no
       accumulation over time, or a fast crest would not have time to leave a trail */
    /* The threshold sea.jT follows the foam norm for the wind, not the «Foam» slider: the slider changes only the display (water.wgsl) */
    inj = crest * pow(clamp((sea.jT - J) / sea.jW, 0.0, 1.0), 0.7);

    /* The crest runs out of breath. A real breaker loses energy, and the active stage of breaking is short; an FFT
       crest loses no energy and would break without end, leaving a solid trail. So the trail length is limited:
       when fresh foam from the crest lies tA seconds behind it (on the path travelled in tA), it no longer
       births foam and runs clean until the trail behind it melts. tA varies over the sea (0.6–1.4 s, patches
       ~20 m) so that trails of a long crest do not add up into an even dotted line. */
    let cells = floor(sea.l1 / 20.0 + 0.5);                       /* noise cells per tile: step ~20 m */
    let tA = mix(0.6, 1.4, clamp(0.5 + 0.75 * gnoiseP(uv * cells, cells), 0.0, 1.0));
    let back = textureSampleLevel(foamT, wrapS, uv - sea.windD * (sea.crest * tA / sea.l1), 0.0).r;
    let spent = smoothstep(0.6, 1.0, back);
    inj *= 1.0 - spent;
    /* Active breaking A: the crest breaks here and now — exactly where foam is born.
       Spray takes its place from it (below). The lip (water.wgsl) and the white water (waterfoam.wgsl) take the same
       threshold sea.jT, but on the smoothed Jacobian with a soft ramp: A has a sharp crest mask and cells of ~1 m,
       and the white-water edge would jump along it. */
    act = inj;

    /* Breaking: at the breaking point there is more foam — up to 2 «layers»: above 1 (solid foam) it holds ~1.5 s,
       then the foam breaks up into a veil. Breaking also fades when the crest has run out of breath (spent). The patch is wider than the crest sideways (~2 m) and covers ~1 m behind the crest, but not in front of it:
       a point gets foam if the crest breaks in it, beside it or slightly ahead of it along the wave. */
    if (sea.brk > 0.0){
      let sd = vec2f(-sea.windD.y, sea.windD.x);
      var Jm = min(J, jac(uv + sea.windD * px));
      Jm = min(Jm, min(jac(uv + sd * px * 2.0), jac(uv - sd * px * 2.0)));
      inj = max(inj, (1.0 - spent) * crest * sea.brk * sea.reserve * sqrt(clamp((sea.jB - Jm) / sea.jW, 0.0, 1.0)));
    }
    /* Bubbles the breaker drives into the water (G, 0..1): the harder the crest breaks here (depth of the collapse below the
       threshold) and the higher the slider «Crest breaking», the more of them. The same current carries them; the lifetime
       follows the foam decay and the wave height (simulate.js). They are not drawn: waterbubbles.wgsl takes them as extra
       scattering of the water, the glow around and behind the foam. */
    bub = crest * (1.0 - spent) * pow(clamp((sea.jT - J) / sea.jW, 0.0, 1.0), 0.7) * mix(0.3, 1.0, sea.brk);
  }
  /* Foam is a passive admixture: the surface current carries it.
     Semi-Lagrangian step: the previous foam is taken from the point it was brought from during the step. */
  let uvP = uv - sea.drift * (sea.dt / sea.l1);
  let prev = prevAt(uvP);
  textureStore(foamOut, q.xy, vec4f(max(prev.r * exp(-sea.dt * sea.decay), inj), max(prev.g * exp(-sea.dt * sea.bubK), bub), 0.0, 1.0));

  /* Spray field (0..1): spray is torn off where the crest breaks (A). It melts linearly: in 8 bits
     exponential decay gets stuck at small values, linear reaches exactly zero. */
  var sPrev: f32; if (sea.sprayOn > 0.5) { sPrev = textureLoad(sprayT, vec2i(pixel.xy), 0).r; } else { sPrev = 0.0; }
  textureStore(sprayOut, q.xy, vec4f(max(sPrev - sea.dt * sea.sprayFade, act), 0.0, 0.0, 1.0));
}
