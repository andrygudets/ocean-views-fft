uniform sampler2D uJac, uPrev;             /* uJac — components of the smoothed Jacobian (A, B, C) on a coarse cascade tile */
uniform sampler2D uPrevS;                 /* previous spray field */
uniform float uL1, uDt, uJT, uJW, uDecay, uJB, uBreak;
uniform float uJacMip;                    /* 1 — uJac has mip levels */
uniform float uBubK;                      /* bubble decay, 1/s */
uniform float uSRate;                     /* spray field decay, 1/s */
uniform vec2 uWd;
uniform float uCrest;                     /* speed of the breaking crest, m/s (~0.8 of the peak phase speed) */
uniform float uFoamN;                     /* side of the foam texture (FOAM_N) */
uniform vec2 uDrift;                      /* surface current, m/s: the drift by the wind (~3 % of its speed) and the own current of the sea */
uniform float uSprayOn;                  /* 1 — spray on (the spray field accumulates), 0 — off */
uniform float uReserve;                   /* breaking foam reserve, «layers» (the «Foam breakup» slider: 4 / 2 / 1) */
layout(location = 0) out vec4 oFoam;
layout(location = 1) out vec4 oSpray;

/* Previous foam at point uv: bilinear, weights in float (texelFetch of level 0, the tile repeats). The drift shift
   per frame is hundredths of a cell, and a hardware filter weight is a multiple of ~1/256: the drift speed was
   off by +14 / −24 %, and the foam density slid away from the pattern that travels by the exact drift D. */
vec2 prevAt(vec2 uv){
  vec2 x = uv * uFoamN - 0.5;
  vec2 i = floor(x), f = x - i;
  int m = int(uFoamN) - 1;   /* FOAM_N is a power of two */
  ivec2 a = ivec2(i) & m, b = (ivec2(i) + 1) & m;
  vec2 t00 = texelFetch(uPrev, a, 0).rg, t10 = texelFetch(uPrev, ivec2(b.x, a.y), 0).rg;
  vec2 t01 = texelFetch(uPrev, ivec2(a.x, b.y), 0).rg, t11 = texelFetch(uPrev, b, 0).rg;
  return mix(mix(t00, t10, f.x), mix(t01, t11, f.x), f.y);
}

float jac(vec2 uv){
  vec3 j = textureLod(uJac, uv, 0.0).xyz;
  return (1.0 - j.x) * (1.0 - j.y) - j.z * j.z;
}
void main(){
  vec2 px = vec2(1.0 / uFoamN);
  vec2 uv = gl_FragCoord.xy * px;
  /* Foam is born only where the mask of breaking (4th channel) is above 0 within a few metres. Its level 2, cells of 16 m, holds all of them: most of the sea ends here. Without mip levels every point is asked */
  float inj = 0.0, act = 0.0, bub = 0.0;
  if (uJacMip < 0.5 || textureLod(uJac, uv, 2.0).a > 0.0){
    float J = jac(uv);
    /* Foam is born only on the crest top, not on the whole slope before it: the active breaking zone is
       a small area on the front slope at the very top. Foam accumulates in rest coordinates, and the crest
       travels through them at the phase speed, so the trail behind the crest builds up by itself and decays in seconds. */
    /* crest-top mask: the Jacobian here is not higher than ~2 m ahead and behind along the wave */
    float Jf = jac(uv + uWd * px * 2.0), Jb = jac(uv - uWd * px * 2.0);
    float crest = 1.0 - smoothstep(0.0, 0.03, J - min(Jf, Jb));
    /* the sharper the crest, the denser the foam: the strength is set straight by the collapse depth, with no
       accumulation over time, or a fast crest would not have time to leave a trail */
    /* The threshold uJT follows the foam norm for the wind, not the «Foam» slider: the slider changes only the display (water.frag) */
    inj = crest * pow(clamp((uJT - J) / uJW, 0.0, 1.0), 0.7);

    /* The crest runs out of breath. A real breaker loses energy, and the active stage of breaking is short; an FFT
       crest loses no energy and would break without end, leaving a solid trail. So the trail length is limited:
       when fresh foam from the crest lies tA seconds behind it (on the path travelled in tA), it no longer
       births foam and runs clean until the trail behind it melts. tA varies over the sea (0.6–1.4 s, patches
       ~20 m) so that trails of a long crest do not add up into an even dotted line. */
    float cells = floor(uL1 / 20.0 + 0.5);                       /* noise cells per tile: step ~20 m */
    float tA = mix(0.6, 1.4, clamp(0.5 + 0.75 * gnoiseP(uv * cells, cells), 0.0, 1.0));
    float back = textureLod(uPrev, uv - uWd * (uCrest * tA / uL1), 0.0).r;
    float spent = smoothstep(0.6, 1.0, back);
    inj *= 1.0 - spent;
    /* Active breaking A: the crest breaks here and now — exactly where foam is born.
       Spray takes its place from it (below). The lip (water.vert) and the white water (waterfoam.frag) take the same
       threshold uJT, but on the smoothed Jacobian with a soft ramp: A has a sharp crest mask and cells of ~1 m,
       and the white-water edge would jump along it. */
    act = inj;

    /* Breaking: at the breaking point there is more foam — up to 2 «layers»: above 1 (solid foam) it holds ~1.5 s,
       then the foam breaks up into a veil. Breaking also fades when the crest has run out of breath (spent). The patch is wider than the crest sideways (~2 m) and covers ~1 m behind the crest, but not in front of it:
       a point gets foam if the crest breaks in it, beside it or slightly ahead of it along the wave. */
    if (uBreak > 0.0){
      vec2 sd = vec2(-uWd.y, uWd.x);
      float Jm = min(J, jac(uv + uWd * px));
      Jm = min(Jm, min(jac(uv + sd * px * 2.0), jac(uv - sd * px * 2.0)));
      inj = max(inj, (1.0 - spent) * crest * uBreak * uReserve * sqrt(clamp((uJB - Jm) / uJW, 0.0, 1.0)));
    }
    /* Bubbles the breaker drives into the water (G, 0..1): the harder the crest breaks here (depth of the collapse below the
       threshold) and the higher the slider «Crest breaking», the more of them. The same current carries them; the lifetime
       follows the foam decay and the wave height (simulate.js). They are not drawn: waterbubbles.frag takes them as extra
       scattering of the water, the glow around and behind the foam. */
    bub = crest * (1.0 - spent) * pow(clamp((uJT - J) / uJW, 0.0, 1.0), 0.7) * mix(0.3, 1.0, uBreak);
  }
  /* Foam is a passive admixture: the surface current carries it.
     Semi-Lagrangian step: the previous foam is taken from the point it was brought from during the step. */
  vec2 uvP = uv - uDrift * (uDt / uL1);
  vec2 prev = prevAt(uvP);
  oFoam = vec4(max(prev.r * exp(-uDt * uDecay), inj), max(prev.g * exp(-uDt * uBubK), bub), 0.0, 1.0);

  /* Spray field (0..1): spray is torn off where the crest breaks (A). It melts linearly: in 8 bits
     exponential decay gets stuck at small values, linear reaches exactly zero. */
  float sPrev = (uSprayOn > 0.5) ? texelFetch(uPrevS, ivec2(gl_FragCoord.xy), 0).r : 0.0;
  oSpray = vec4(max(sPrev - uDt * uSRate, act), 0.0, 0.0, 1.0);
}
