/* The water seen from the air: over the screen, the place in the mesh is read from a picture of it (scene/waterplace.frag). The surface itself — scene/watersurface.glsl; from under the water — scene/waterbelow.frag */
uniform float uSoftEdge;   /* 1 / width of the soft horizon, 1/rad: in a high sea narrow, or it hides the crests that stand over the horizon */
uniform float uCamAbove;   /* camera height above the water under it, m (probe, ≥ 0): the near end of the haze layer */
/* Sky in the reflected ray d; a ray below the horizon meets the water again: sky by Fresnel, the rest — water body Lsea */
vec3 reflSky(vec3 d, vec3 Lsea){
  /* without a branch: above the horizon F2 = 1 and the water body does not enter. With a branch, a wave where the
     fetch has rays both above and below the horizon (96 % of them) counted the sky twice. d — reflection of a unit vector off a unit normal. */
  float x2 = clamp(1.0 + d.y, 0.0, 1.0), x22 = x2 * x2;
  float F2 = d.y < 0.0 ? 0.02 + 0.98 * x22 * x22 * x2 : 1.0;
  return skyOf(d).rgb * F2 + Lsea * (1.0 - F2);   /* no disc: the sun on the water is the glint */
}
uniform float uGround;   /* 1 — the floor is in the picture that the refracted rays look into (webgl/scene/ground.js) */
uniform highp usampler2D uFoamDrawn;   /* the foam of the frame (scene/waterfoam.frag) and over it the bubbles (scene/waterbubbles.frag) */
out vec4 frag;
/* The foam is drawn without the ripples, and they rock it here: it is taken from the pixel whose water they have brought. d — where from, m on the water at rest. The answer — the step to that pixel, up to 31 each way.
   Not from another wave behind the edge of a crest: there the pixel's own */
ivec2 foamStep(vec2 d){
  float k = gX.x * gY.y - gX.y * gY.x;
  vec2 px = vec2(gY.y * d.x - gY.x * d.y, gX.x * d.y - gX.y * d.x) / (abs(k) > 1e-12 ? k : 1e-12);
  px *= min(1.0, 24.0 * inversesqrt(max(dot(px, px), 1e-6)));
  ivec2 at = ivec2(gl_FragCoord.xy), q = ivec2(floor(gl_FragCoord.xy + px)) - at;
  if (q == ivec2(0)) return q;
  uvec2 g = texelFetch(uPlace, at + q, 0).rg;
  ivec2 c = abs(ivec2(g & 0xFFFu) - ivec2(gCell & 0xFFFu, gCell >> 12 & 0xFFFu));
  return g.r < 0x8000u || max(c.x, c.y) > 3 ? ivec2(0) : q;
}
ivec2 foamPx(uint b){ return ivec2(gl_FragCoord.xy) + ivec2(b & 63u, b >> 6 & 63u) - 32; }   /* the pixel of the foam by the packed step (foamAt, below) */
uniform float uPixAng, uAgeK;   /* angle of one pixel, rad; the «Foam breakup» slider: how late the foam is old */
/* The foam q (scene/waterfoam.frag) where the ripples squeeze it J times: x — how much of the water it hides, y — how light it is against the fresh one. The density goes up, and white threads come out of the thin film; between
   the crests it is torn.
   The whiter the foam at the point, the more it weighs against the water under it: white threads cover the water, dark places let
   it through. Mixed by opacity alone, melting foam was a grey film and seemed to sink; one weight for all the foam made it too
   bright. thin — the last remnants: there the choice is steeper and wider (1/8–8 times against 1/4–4), so that their threads stay
   white and only the film between them goes. The holes of the burst bubbles come after the weight: before it the weight of white foam
   filled them again, and the bubbles were hardly seen. Where the pixel is fine enough to show bubbles, the choice is softer (4–5 against 8–20): the thin
   film of the shreds stays, for the single bubbles live in it.
   k — how much of the pattern is shown: in full from the default of the slider «Foam texture»; not where the fibres are finer than the pixel */
float foamMass(uint q){ float d = float(q >> 20 & 31u) / 31.0; return 2.0 * d * d; }   /* without the pattern */
vec2 foamCover(uint q, float J){
  const float WHITE_MID = 0.9;
  float px = dist * uPixAng / max(abs(V.y), 0.02), d = foamMass(q) / J;
  float k = smoothstep(0.0, 0.1, uTex) * min(uTex / 0.6, 1.0) * (1.0 - smoothstep(0.4, 1.0, px));
  float al = smoothstep(0.18, 0.80, (0.05 + 1.2 / 255.0 * float(q & 255u)) / J), old = 1.0 - smoothstep(0.7 * uAgeK, 1.6 * uAgeK, d);   /* 0 fresh, 1 melting */
  float white = mix(WHITE_MID, (0.80 + 0.20 * al) * (0.86 + 0.28 / 31.0 * float(q >> 15 & 31u)), k), thin = 1.0 - smoothstep(0.2, 0.6, d);
  float sharp = mix(mix(4.0, 5.0, thin), mix(8.0, 20.0, thin), smoothstep(0.004, 0.016, px)), f = exp2(clamp(sharp * (white / WHITE_MID - 1.0), -2.0 - thin, 2.0 + thin));
  float a = al * float(q >> 8 & 7u) / 7.0;
  return vec2(float(q >> 11 & 15u) / 15.0 * f * a / (1.0 + (f - 1.0) * a), mix(1.0, 0.62 / 0.92, old) * (1.0 - 0.2 * k * (1.0 - al)));   /* albedo by age: fresh ~0.92, old duller and thinner ~0.62 */
}
/* Light of the bubbles at the pixel, a share of BUBBLES_MOST, between the four points around it (scene/waterbubbles.frag). What stands much nearer or farther is another wave and hardly counts */
vec3 bubblesHere(){
  ivec2 frame = textureSize(uPlace, 0), side = (frame + 3) >> 2;
  vec2 p = (gl_FragCoord.xy - 2.5) / 4.0, f = fract(p);
  ivec2 b0 = ivec2(floor(p));
  float here = (log2(dist) + 4.0) / 20.0 * 255.0;
  vec4 a = vec4(0.0);
  for (int k = 0; k < 4; k++){
    ivec2 o = ivec2(k & 1, k >> 1), b = clamp(b0 + o, ivec2(0), side - 1);
    uint q = texelFetch(uFoamDrawn, ivec2(b.x + side.x * (b.y & 3), frame.y + (b.y >> 2)), 0).r;
    vec2 s = mix(1.0 - f, f, vec2(o));
    float off = 0.25 * (float(q >> 24) - here);
    vec3 c = vec3(q & 255u, q >> 8 & 255u, q >> 16 & 255u) / 255.0;
    a += (s.x * s.y + 1e-3) / (1.0 + off * off * off * off) * vec4(c * c, 1.0);
  }
  return a.rgb / a.a;
}
void main(){
  if (!fromMesh(gl_FragCoord.xy)) discard;
  FOUR = NOISE_SIDE >> 7;
  S = uSun;
  restAt(vRest, vLip);
  dQx = gX; dQy = gY;
  wavesAt(true);
  vec2 dNx = dFdx(N.xz), dNy = dFdy(N.xz);
  /* over the edge of a crest the normal of the neighbour belongs to another wave: its change goes as along the other axis, by the size of the pixel */
  float gR = dot(dQy, dQy) / max(dot(dQx, dQx), 1e-12);
  if (gEx) dNx = gEy ? vec2(0.0) : dNy * sqrt(min(1.0 / gR, 9.0));
  if (gEy) dNy = gEx ? vec2(0.0) : dNx * sqrt(min(gR, 9.0));
  if (!gMine) discard;   /* no derivatives below */
  roughAt(dNx, dNy);
  nodesHere();
  vec4 clip = uVP * vec4(vWorld, 1.0);
  gl_FragDepth = 0.5 + 0.5 * clip.z / clip.w;
  /* For the glow of the crests (below): how thin the crest is, 0…1.
     The thickness thinP: how much the point is above the water around it — its height minus the height averaged over ~5 m (mip levels of displacement); largest at the edge, zero on a gentle swell, below
     zero in a trough. A breaking edge is the thinnest water: the lip shift lam in fractions of its largest shift raises it. Its fetches are made only where the glow is not 0: high enough and against the sun.
     Counted after the ripples: there the shader is the fullest, and the answer would wait through them */
  float hG = vWorld.y * uOver.x, thinP = 0.0;
  if (uScatK > 0.0 && uGlow.x > 0.0 && hG > uGlow.y && dot(uCam - vWorld, S) < 0.0){
    /* where the ripples have carried the point, centimetres aside: the coordinates of the waves would wait for it through the splines, six numbers */
    vec2 p = rest - ripOff;
    uv1 = p / TILE1_M; uv2 = tile2(p); uv3 = tile3(p);
    vec3 tC = vec3(TILE1_M, TILE2_M, TILE3_M) / TEX_N, lS = log2(max(length(abs(dQx) + abs(dQy)) / tC, 1.0)), lM = max(lS, log2(5.0 / tC));   /* cells of the cascades, m; levels: the pixel, ~5 m */
    float cN = (textureLod(uHeights, vec3(uv1, 0.0), lS.x).y - textureLod(uHeights, vec3(uv1, 0.0), lM.x).y
              + textureLod(uHeights, vec3(uv2, 1.0), lS.y).y - textureLod(uHeights, vec3(uv2, 1.0), lM.y).y
              + textureLod(uHeights, vec3(uv3, 2.0), lS.z).y - textureLod(uHeights, vec3(uv3, 2.0), lM.z).y) / 0.8;
    float cP = 0.5 * (cN + sqrt(cN * cN + 0.0225));
    thinP = cP / (cP + 0.7);
    if (uBreak > 0.0) thinP = max(thinP, clamp(lam * uOver.y, 0.0, 1.0));
  }

  float tx1 = TILE1_M / uFoamN;
  /* The foam here. Under solid foam the water is not seen: nothing of it is counted but the waves and the ripples that carry the foam and light it */
  /* Found here and wanted at the end, so it waits in one number: whatever waits holds registers through the whole shader. 0 — neither foam nor haze over it here. Bits from the low ones: 6 and 6 — step to its pixel, 8 — how much of the water it hides,
     5 — how light it is, 7 — density of the haze over it */
  uint foamAt = 0u;
  bool hid = false;
  if (gFoamy && uFoamK > 0.0){
    ivec2 q = foamStep(-ripOff);
    uint fd = texelFetch(uFoamDrawn, ivec2(gl_FragCoord.xy) + q, 0).r;
    vec2 c = fd != 0u ? foamCover(fd, ripJ) : vec2(0.0);
    hid = c.x > 0.997;
    /* the haze lies over all the foam, also where it is too thin to be seen: straight from its field. By the level, not by the steps to the next pixel: those held 24 registers more */
    float over = uMist > 0.0 ? min(1.2 * uFoamAmt * textureLod(uFoamTex, (rest - ripOff) / TILE1_M, max(log2(fpx / tx1), 0.0)).r / ripJ, 1.0) : 0.0;
    if (fd != 0u || over > 0.004) foamAt = uint(q.x + 32) | uint(q.y + 32) << 6 | uint(c.x * 255.0 + 0.5) << 12 | uint(c.y * 31.0 + 0.5) << 20 | uint(over * 127.0 + 0.5) << 25;
  }
  vec2 skin = qB - ripOff;   /* where the glints lie. One pair waits for them, not two */
  float hFloor = uBottom > 0.5 ? vWorld.y - vFloorY : 0.0;

  vec3 bioL = vec3(0.0);   /* glow of the plankton */
  if (WATER_GLOW && uBio > 0.0){ vec3 tB = refract(-V, N, 0.75); bioL = bioGlow(tB.xz / max(-tB.y, 0.4), uBreak > 0.0 ? frontAt(tile2(rest - ripOff)) : 0.0, tx1); }

  towardEye();
  /* Water body and floor. Water model — common/lighting.glsl: absorption and scattering of the Jerlov type of the selected sea,
     from them image attenuation cT, water body reflectance R_rs and diffuse attenuation. Particle amount varies
     by sea with slow "water mass" noise (patches ~180, ~48 and ~9 m), which moves with the current. */
  vec3 T = refract(-V, N, 0.75);
  float massT = hid ? 0.5 : waterMass(rest - uDriftPos, fpx);
  if (uBottom > 0.5 && uFloorMapH.w > 0.5) gSilt = siltPlace(max(uFloorDepth + uFloorDrop, 2.0 - vFloorY));   /* over a map of heights: the silt of the ground here, without the relief of the tile, 2 m high on the mean, and never as over a ground higher than the sea floor: so is that at the camera (floorHere, webgl/scene/floortex.js) */
  vec3 cT = waterCt(massT);
  /* Deep water body radiance — what is seen in water without floor and without crest see-through: r_rs of this water × irradiance
     of a horizontal plane (sun by S.y and sky). Not by the facet tilt N·S: light from the water body is scattered at depths
     of metres and tens of metres and entered through the whole surface around, while r_rs (QAA, Lee) is referenced to horizontal
     irradiance. The facet sets only the direction of the refracted ray T and the transmittance 1 − F. Irradiance by N·S
     coloured the water body like a matte object — the slope toward the sun lighter — and that ripple damped the ripple of the sky reflection: the water
     up close looked matte. The «Light in water» slider — a multiplier of the sun part. */
  vec3 Linf = waterLinf(T, massT);
#if WATER_LAMPS
  vec3 lampF, lampE = lampsIn(vWorld);   /* the glints of the lamps — below, with that of the sun */
  Linf += waterRad(T, lampE, massT) / (1.7689 * (1.0 - 1.7 * waterRrs(massT)));   /* as waterLinf */
#endif
  vec3 under = Linf;
  float sigV = sqrt(0.5 * varU);   /* spread of the slopes that the pixel does not show, along one axis. From here on varU and alpha2 come from it: one number waits in place of three */
  /* What lies in the water: the floor and the objects of a host stand in one picture as they are seen through flat water (webgl/scene/ground.js), and the ray turned by the waves takes its point from it. The water adds the rest: the light that is
     left at that depth with the veins of the waves, and what it takes and gives on the way to the eye, by the same law as underFog (common/underwater.glsl). On the way out into the air the radiance drops by n² = 1.7689, like that of the
     body (Linf already has it). vSee — what the eye notices of the floor there (scene/nodes.frag); the floor fades by it alike everywhere, also where an object may be met: what stands higher than the floor there does not (show) */
  bool things = uObjOn > 0.5 && vLook.z < vLook.w, floorHere = hFloor > 0.0 && vSee > 0.0;
  if (!hid && (floorHere || things)){
    /* len — the way to the floor by the nodes, near — the nearest place where the ray may meet anything: a thing (scene/nodemarks.frag) or the floor */
    float ty = max(-T.y, 0.1), sO = 0.0, len = hFloor > 0.0 ? hFloor / ty : 1e5, near = things ? min(vLook.z, len) : len;
    gHit = 0;
    vec4 ob = uGround < 0.5 && !things ? vec4(0.0) : objMeet(vWorld, T, vec2(0.0, uBottom > 0.5 ? (vWorld.y + floorDeep() + 1.0) / ty : min(vLook.w, seenEnd(ty))), near,
                      vec2(fpx, max(fpx / dist, (1.0 - 0.75 * clamp(dot(N, V), 0.0, 1.0) / ty) * sigV)), true, false, sO);
    /* where the ray has met nothing for sure, the floor lies as deep as the nodes say; nothing is nearer than near. By the guess of objMeet alone far sand comes up to the surface and shines through */
    if (hFloor > 0.0) sO = gHit > 1 || (gHit > 0 && !things) ? len : things ? max(sO, near) : sO;
    float show = !things ? vSee : hFloor > 0.0 ? mix(vSee, 1.0, smoothstep(0.3, 1.2, (len - sO) * ty)) : 1.0;   /* by how high over the floor the ray has ended, m */
    if (floorHere && ob.a < 0.99){   /* beyond the picture: the mean colour of the floor */
      vec3 p = vWorld + T * len;
      under = mix(Linf, floorColorFar(p, S) / 1.7689 * exp(-cT * len) + Linf * (1.0 - exp(-(cT + uKdT * -T.y) * len)), vSee);
    }
    if (ob.a > 0.0) under = mix(under, underLit(ob.rgb, vWorld + T * sO, -T.y * sO, FLOOR_BLUR_K * sO, imageKeep(uSeen[2].x, sO, KEEP_PATTERN)) / 1.7689 * exp(-cT * sO) + Linf * (1.0 - exp(-(cT + uKdT * -T.y) * sO)), ob.a * show);
  }
  /* The four reflected rays. The sun disc is removed from the reflection: the sun on the water is the glint below, with roughness alpha2.
     A ray reflected below the horizon meets the water again (as Bruneton et al. say: otherwise at grazing
     view there is extra light): it reflects the sky once more by Fresnel, the rest — dark water body. Formerly such a ray took
     the sky at the very horizon — the brightest — and the water looking away from the sun turned dull.
     Objects may be met also where such a ray goes down: on a steep wave it still meets what stands lower. */
  /* Four fetches always: as σ → 0 they converge to one. Switching from one fetch to four by a σ threshold gave
     a contour (up to 13 levels) where ripples fade with pixel size. */
  float dz = 1.41421 * sigV;
  vec3 refl = vec3(0.0);
  for (int k = 1; k <= FOUR && !hid; k++){
    vec2 z = vec2(k == 1 ? dz : k == 2 ? -dz : 0.0, k == 3 ? dz : k == 4 ? -dz : 0.0);
    vec3 R = reflect(-V, normalize(N - vec3(z.x, 0.0, z.y)));
    float sO = 0.0;
    vec4 ob = vec4(0.0);
    if (WATER_OBJECTS && uObjOn > 0.5 && vLook.x < vLook.y) ob = objMeet(vWorld, R, vLook.xy, vLook.x, vec2(fpx, fpx / dist + 2.0 * sigV), false, true, sO);
    refl += mix(reflSky(R, uLsea), ob.rgb, ob.a);
  }
  refl *= 0.25;

  /* The bubbles, ready with their light (scene/waterbubbles.frag): they lie in the water, under the reflection, so they are mixed in here */
  if (gBubbly && !hid && uFoamK > 0.0 && uBub.x > 0.0) under = mix(under, uEdUp * (BUBBLES_MOST / 1.7689), bubblesHere());

  /* Glow of the crests against the sun: an artistic term after the scheme of «Atlas» (Mihelich, Tcheblokov, GDC 2019), not a
     scattering integral. It grows with the height of the point, with the view toward the sun (V against S) and with the
     tilt of the normal away from the sun; thinP — a thin edge glows more. The colour is that of the sea: exp(−μ·path),
     μ — diffuse attenuation (waterMuD), path 1.5 m at a thin edge … 6 m in the body of a wave. The former term asked for
     N·S < 0: with the sun at 30° that held for ≤ 0.15 % of the pixels, and the crests did not glow.
     The slider «Glow from height» moves its lower edge along the wave; at two crest heights (hG = 2, the tallest crests) the
     strength stays the same. «Light in water» 0 or «Crest glow» 0 — no glow. */
  if (!hid && uScatK > 0.0 && uGlow.x > 0.0 && hG > uGlow.y && dot(V, S) < 0.0){
    float xS = -dot(V, S), yS = 0.5 - 0.5 * dot(N, S), gl = uGlow.x * 2.0 * (hG - uGlow.y) * uOver.w * (0.25 + 0.75 * thinP) * xS * xS * xS * yS * yS;
    under += uSunE * uScatK * gl * exp(-waterMuD(massT) * mix(6.0, 1.5, thinP));
  }

  /* (Computed here, after the water body and floor: values do not live through their loops — fewer registers.)
     Fresnel and sky reflection over a rough surface (Bruneton, Neyret, Holzschuch 2010, «Real-time Realistic
     Ocean Lighting using Seamless Transitions from Geometry to BRDF»). Slopes the pixel does not show
     (waves and ripples finer than a pixel, normal spread in the pixel: variance varU, the same as for the glint) are accounted for
     in the sky reflection too: mean Fresnel — a fit of eq. 26 of the paper, σv — slope spread toward the view
     (isotropic: half of the full variance); sky — the mean over the slope distribution (eq. 22), four
     reflection directions from facets with slopes ±√2·σv along two axes (they give the same variance as the Gaussian
     distribution); water body light — with transmittance 1 − F̄ (eq. 28). Where ripples are shown, σv is small and this is the usual
     Fresnel by Schlick; where they fade with pixel size, their contribution to the mean brightness moves here without a jump.
     Checked in numpy: the fit matches the mean Fresnel over visible facets within ~10 %. */
  float cosv = clamp(dot(N, V), 0.0, 1.0);
  float F = 0.02 + 0.98 * pow(1.0 - cosv, 5.0 * exp(-2.69 * sigV)) / (1.0 + 22.7 * sigV * sqrt(sigV));
  vec3 col = under * (1.0 - F) + refl * F;

  /* Sun glint. Irradiance of the direct beam — uSunB, one light that enters the water body (waterEd) and lights foam: one light unit for the whole shader */
  float hidden = 2.0 * sigV * sigV;   /* varU */
  col += uSunB * glintOf(S, V, N, roughOf(hidden), hidden, aPx, skin, S.y > -0.05 && !hid, uStorm, false, true);
#if WATER_LAMPS
  /* Not before the floor, the objects and the foam: a card reserves its registers for the fullest place of a shader, and the count of the sparkles with all of that at hand made the whole water with lamps 8–14 % slower */
  col += lampsOn(vWorld, V, N, false, hidden, aPx, skin, lampF);   /* under the densest foam too: it is lit by them (lampF) */
#endif

  /* Foam, drawn before the water (scene/waterfoam.frag): how much of it is here and how white. The light falls on it here.
     Matte foam: scatters light almost equally across the visible range, no specular glint. Colour = albedo × irradiance, almost colourless (slightly cooler).
     Irradiance: sun by the wave normal with wrapped Lambert (a slope away from the sun is not black) plus sky — horizon colour opposite the sun (without cloud noise). */
  float foam = float(foamAt >> 12 & 255u) / 255.0;   /* its opacity */
  if (foam > 0.0){
    uint fd = texelFetch(uFoamDrawn, foamPx(foamAt), 0).r;
    vec3 lightF = uSunE * 0.55 * clamp((dot(N, S) + 0.4) / 1.4, 0.0, 1.0) + uSkyAnti * 0.6;
#if WATER_LAMPS
    lightF += lampF;
#endif
    vec3 foamCol = float(fd >> 25) * (FOAM_SHADE / 127.0) * float(foamAt >> 20 & 31u) / 31.0 * vec3(0.97, 0.99, 1.0) * mix(vec3(1.0), vec3(0.84, 0.92, 0.97), 0.8 - 0.8 / 15.0 * float(fd >> 11 & 15u)) * lightF;
    col = mix(col, foamCol, foam);
  }

  col += bioL * (1.0 - 0.45 * foam);   /* foam lets about half of the light from below through */

  /* Sea spray haze: denser above foam and crests, plus a layer near the surface along the ray */
  if (uMist > 0.0){   /* slider 0 or wind up to 12 m/s — no haze */
    col = mix(col, uMistC, uMist * float(foamAt >> 25) / 127.0 * 0.5);   /* denser haze above the breaking point */
    /* the layer follows the water, not the mean level: the height above the water goes linearly from the camera's height
       above the water under it to 0 at this point. Counted from y = 0, a trough sat in the densest haze and a high crest
       above it (troughs whitish, crests dark blue); counted from this point alone, a wave above the camera got surface
       density along the whole ray and turned white. */
    col = applyMist(col, uCamAbove, 0.0, dist, S);
  }

  /* Clear-air haze */
  /* Haze colour — the sky at the horizon in the view direction. The former formula normalize(vec3(-V.x, 0.02, -V.z))
     at the nadir (the horizontal part of the view tends to zero) lifted the direction to the zenith and rotated it
     in a circle, passing through the sun: a small bright wedge (the sun disc in the haze colour) and a dark spot (zenith)
     right under the camera. Now the direction is the horizon at a constant angle ~1° toward the view, and at the nadir
     the colour passes smoothly to the horizon without azimuth (across the sun, without sun glint). */
  vec2 hzV = -V.xz;
  float lhV = length(hzV);
  /* The sun disc is not part of the haze colour: a low sun drew a bright vertical stripe over the water down to the camera */
  vec3 hazeC = vHaze;
  vec3 dH = vec3(hzV.x, 0.0, hzV.y) / max(lhV, 1e-5);
  col = applyHaze(col, hazeC, dist);

  /* Soft horizon: in the last ~0.3–1° under the edge of the mesh the water passes into exactly the colour the sky pass gives there (sky at
     the horizon, haze), so the end of the mesh is not seen. By the angle from the edge, not by distance: the same width from any height. */
  float farK = dist * uOver.z;
  if (farK > 0.03){
    float aH = max(uCam.y, 1.0) * max(1.0 / dist - uOver.z, 0.0);
    vec3 dE = normalize(vec3(dH.x, -uCam.y * uOver.z, dH.z));   /* to the edge of the mesh. Without the disc: it sets behind the edge, and its lower rim was smeared down the water as a dark leg */
    vec3 edge = min(addSun(hazeC, dE, S, 0.0, 0.0), vec3(2.0));
    if (uMist > 0.0) edge = mix(edge, uMistC, 1.0 - exp(-3.0 * uMist * exp(-max(uCam.y, 0.0) / 4.0)));
    col = mix(col, edge, exp(-aH * uSoftEdge) * smoothstep(0.03, 0.3, farK));
  }

  frag = vec4(frameStep(tone(col), gl_FragCoord.xy), 1.0);
}
