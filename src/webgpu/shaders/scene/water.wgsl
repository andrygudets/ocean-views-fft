/* The water seen from the air: over the screen, the place in the mesh is read from a picture of it (scene/waterplace.frag). The surface itself — scene/watersurface.wgsl; from under the water — scene/waterbelow.frag */

/* Sky in the reflected ray d; a ray below the horizon meets the water again: sky by Fresnel, the rest — water body Lsea */
fn reflSky(d: vec3f, Lsea: vec3f) -> vec3f {
  /* without a branch: above the horizon F2 = 1 and the water body does not enter. With a branch, a wave where the
     fetch has rays both above and below the horizon (96 % of them) counted the sky twice. d — reflection of a unit vector off a unit normal. */
  let x2 = clamp(1.0 + d.y, 0.0, 1.0); let x22 = x2 * x2;
  let F2 = select(1.0, 0.02 + 0.98 * x22 * x22 * x2, d.y < 0.0);
  return skyOf(d).rgb * F2 + Lsea * (1.0 - F2);   /* no disc: the sun on the water is the glint */
}
var<private> frag: vec4f;
/* The foam is drawn without the ripples, and they rock it here: it is taken from the pixel whose water they have brought. d — where from, m on the water at rest. The answer — the step to that pixel, up to 31 each way.
   Not from another wave behind the edge of a crest: there the pixel's own */
fn pixelAt() -> vec2i { return vec2i(floor(pixel.xy)); }   /* found anew where it is wanted: the whole numbers of fromMesh would wait for it through the shader */
fn pixelMid() -> vec2f { return vec2f(pixelAt()) + 0.5; }
fn foamStep(d: vec2f) -> vec2i {
  let k = gX.x * gY.y - gX.y * gY.x;
  var px = vec2f(gY.y * d.x - gY.x * d.y, gX.x * d.y - gX.y * d.x) / (select(1e-12, k, abs(k) > 1e-12));
  px *= min(1.0, 24.0 * inverseSqrt(max(dot(px, px), 1e-6)));
  let at = pixelAt(); let q = vec2i(floor(pixelMid() + px)) - at;
  if (all(q == vec2i(0))) { return q; }
  let g = textureLoad(placeT, at + q, 0).rg;
  if (g.r < 0x8000u) { return vec2i(0); }
  let t = triOf(g);   /* the water looked for has to be near that triangle, no farther than its longest side */
  return select(q, vec2i(0), distance(waterReady[t].at, rest + d) > 3.0 * length(waterReady[t].way) + 0.5);
}
fn foamPx(b: u32) -> vec2i { return pixelAt() + vec2i(vec2u(b & 63u, (b >> 6) & 63u)) - 32; }   /* the pixel of the foam by the packed step (foamAt, below) */

/* The foam q (scene/waterfoam.wgsl) where the ripples squeeze it J times: x — how much of the water it hides, y — how light it is against the fresh one. The density goes up, and white threads come out of the thin film; between
   the crests it is torn.
   The whiter the foam at the point, the more it weighs against the water under it: white threads cover the water, dark places let
   it through. Mixed by opacity alone, melting foam was a grey film and seemed to sink; one weight for all the foam made it too
   bright. thin — the last remnants: there the choice is steeper and wider (1/8–8 times against 1/4–4), so that their threads stay
   white and only the film between them goes. The holes of the burst bubbles come after the weight: before it the weight of white foam
   filled them again, and the bubbles were hardly seen. Where the pixel is fine enough to show bubbles, the choice is softer (4–5 against 8–20): the thin
   film of the shreds stays, for the single bubbles live in it.
   k — how much of the pattern is shown: in full from the default of the slider «Foam texture»; not where the fibres are finer than the pixel */
fn foamMass(q: u32) -> f32 { let d = f32((q >> 20) & 31u) / 31.0; return 2.0 * d * d; }   /* without the pattern */
fn foamCover(q: u32, J: f32) -> vec2f {
  const WHITE_MID = 0.9;
  let px = dist * sea.pixAng / max(abs(V.y), 0.02); let d = foamMass(q) / J;
  let k = smoothstep(0.0, 0.1, sea.tex) * min(sea.tex / 0.6, 1.0) * (1.0 - smoothstep(0.4, 1.0, px));
  let al = smoothstep(0.18, 0.80, (0.05 + 1.2 / 255.0 * f32(q & 255u)) / J); let old = 1.0 - smoothstep(0.7 * sea.ageK, 1.6 * sea.ageK, d);   /* 0 fresh, 1 melting */
  let white = mix(WHITE_MID, (0.80 + 0.20 * al) * (0.86 + 0.28 / 31.0 * f32((q >> 15) & 31u)), k); let thin = 1.0 - smoothstep(0.2, 0.6, d);
  let sharp = mix(mix(4.0, 5.0, thin), mix(8.0, 20.0, thin), smoothstep(0.004, 0.016, px)); let f = exp2(clamp(sharp * (white / WHITE_MID - 1.0), -2.0 - thin, 2.0 + thin));
  let a = al * f32((q >> 8) & 7u) / 7.0;
  return vec2f(f32((q >> 11) & 15u) / 15.0 * f * a / (1.0 + (f - 1.0) * a), mix(1.0, 0.62 / 0.92, old) * (1.0 - 0.2 * k * (1.0 - al)));   /* albedo by age: fresh ~0.92, old duller and thinner ~0.62 */
}
/* Light of the bubbles at the pixel, a share of BUBBLES_MOST, between the four points around it (scene/waterbubbles.wgsl). What stands much nearer or farther is another wave and hardly counts */
fn bubblesHere() -> vec3f {
  let frame = vec2i(textureDimensions(placeT, 0)); let side = (frame + 3) >> vec2u(2);
  let p = (pixelMid() - 2.5) / 4.0; let f = fract(p);
  let b0 = vec2i(floor(p));
  let here = (log2(dist) + 4.0) / 20.0 * 255.0;
  var a = vec4f(0.0);
  for (var k = 0; k < 4; k++){
    let o = vec2i(k & 1, k >> 1); let b = clamp(b0 + o, vec2i(0), side - 1);
    let q = textureLoad(foamDrawnT, vec2i(b.x + side.x * (b.y & 3), frame.y + (b.y >> 2)), 0).r;
    let s = mix(1.0 - f, f, vec2f(o));
    let off = 0.25 * (f32(q >> 24) - here);
    let c = vec3f(vec3u(q & 255u, (q >> 8) & 255u, (q >> 16) & 255u)) / 255.0;
    a += (s.x * s.y + 1e-3) / (1.0 + off * off * off * off) * vec4f(c * c, 1.0);
  }
  return a.rgb / a.a;
}
fn paint() {
  surfaceHere(false);
  /* For the glow of the crests (below): how thin the crest is, 0…1.
     The thickness thinP: how much the point is above the water around it — its height minus the height averaged over ~5 m (mip levels of displacement); largest at the edge, zero on a gentle swell, below
     zero in a trough. A breaking edge is the thinnest water: the lip shift lam in fractions of its largest shift raises it. Its fetches are made only where the glow is not 0: high enough and against the sun.
     Counted after the ripples: there the shader is the fullest, and the answer would wait through them */
  var thinP = 0.0;
  if (sea.scatK > 0.0 && sea.glow.x > 0.0 && vWorld.y > sea.glow.y / sea.over.x && dot(cam.eye - vWorld, S) < 0.0){
    /* where the ripples have carried the point, centimetres aside: the coordinates of wavesAt would wait for it through the splines, six numbers */
    let p = rest - ripOff; uv1 = p / TILE1_M; uv2 = tile2(p); uv3 = tile3(p);
    let tC = vec3f(TILE1_M, TILE2_M, TILE3_M) / TEX_N; let lS = log2(max(length(abs(dQx) + abs(dQy)) / tC, vec3f(1.0))); let lM = max(lS, log2(5.0 / tC));   /* cells of the cascades, m; levels: the pixel, ~5 m */
    let cN = (textureSampleLevel(heightsT, wrapS, uv1, 0, lS.x).y - textureSampleLevel(heightsT, wrapS, uv1, 0, lM.x).y
              + textureSampleLevel(heightsT, wrapS, uv2, 1, lS.y).y - textureSampleLevel(heightsT, wrapS, uv2, 1, lM.y).y
              + textureSampleLevel(heightsT, wrapS, uv3, 2, lS.z).y - textureSampleLevel(heightsT, wrapS, uv3, 2, lM.z).y) / 0.8;
    let cP = 0.5 * (cN + sqrt(cN * cN + 0.0225));
    thinP = cP / (cP + 0.7);
    if (sea.brk > 0.0) { thinP = max(thinP, clamp(lam * sea.over.y, 0.0, 1.0)); }
  }

  let tx1 = TILE1_M / sea.foamN;
  /* The foam here. Under solid foam the water is not seen: nothing of it is counted but the waves and the ripples that carry the foam and light it */
  /* Found here and wanted at the end, so it waits in one number: whatever waits holds registers through the whole shader. 0 — neither foam nor haze over it here. Bits from the low ones: 6 and 6 — step to its pixel, 8 — how much of the water it hides,
     5 — how light it is, 7 — density of the haze over it */
  var foamAt = 0u;
  var hid = false;
  if (WATER_FOAM && gFoamy && sea.foamK > 0.0){
    let q = foamStep(-ripOff);
    let fd = textureLoad(foamDrawnT, pixelAt() + q, 0).r;
    var c: vec2f; if (fd != 0u) { c = foamCover(fd, ripJ); } else { c = vec2f(0.0); }
    hid = c.x > 0.997;
    /* the haze lies over all the foam, also where it is too thin to be seen: straight from its field. By the level, not by the steps to the next pixel: those held 24 registers more */
    var over: f32; if (sea.mist > 0.0) { over = min(1.2 * sea.foamAmt * textureSampleLevel(foamT, wrapS, (rest - ripOff) / TILE1_M, max(log2(fpx / tx1), 0.0)).r / ripJ, 1.0); } else { over = 0.0; }
    if (fd != 0u || over > 0.004) { foamAt = (((u32(q.x + 32) | (u32(q.y + 32) << 6)) | (u32(c.x * 255.0 + 0.5) << 12)) | (u32(c.y * 31.0 + 0.5) << 20)) | (u32(over * 127.0 + 0.5) << 25); }
  }
  let skin = qB - ripOff;   /* where the glints lie. One pair waits for them, not two */
  let hFloor = select(0.0, vWorld.y - vFloorY, sea.bottom > 0.5);

  var bioL = vec3f(0.0);   /* glow of the plankton */
  if (WATER_GLOW && sea.bio > 0.0){ let tB = refract(-V, N, 0.75); bioL = bioGlow(tB.xz / max(-tB.y, 0.4), select(0.0, frontAt(tile2(rest - ripOff)), sea.brk > 0.0), tx1); }

  towardEye();
  /* Water body and floor. Water model — common/lighting.wgsl: absorption and scattering of the Jerlov type of the selected sea,
     from them image attenuation cT, water body reflectance R_rs and diffuse attenuation. Particle amount varies
     by sea with slow "water mass" noise (patches ~180, ~48 and ~9 m), which moves with the current. */
  let T = refract(-V, N, 0.75);
  var massT: f32; if (hid) { massT = 0.5; } else { massT = massHere(); }
  if (sea.bottom > 0.5 && sea.floorMapH.w > 0.5) { gSilt = siltPlace(max(sea.floorDepth + sea.floorDrop, 2.0 - vFloorY)); }   /* over a map of heights: the silt of the ground here, without the relief of the tile, 2 m high on the mean, and never as over a ground higher than the sea floor: so is that at the camera (floorHere, webgl/scene/floortex.js) */
  let cT = waterCt(massT);
  /* Deep water body radiance — what is seen in water without floor and without crest see-through: r_rs of this water × irradiance
     of a horizontal plane (sun by S.y and sky). Not by the facet tilt N·S: light from the water body is scattered at depths
     of metres and tens of metres and entered through the whole surface around, while r_rs (QAA, Lee) is referenced to horizontal
     irradiance. The facet sets only the direction of the refracted ray T and the transmittance 1 − F. Irradiance by N·S
     coloured the water body like a matte object — the slope toward the sun lighter — and that ripple damped the ripple of the sky reflection: the water
     up close looked matte. The «Light in water» slider — a multiplier of the sun part. */
  var Linf = waterLinf(T, massT); var lampF = vec3f(0.0);
  if (LAMPS) { Linf += waterRad(T, lampsIn(vWorld), massT) / (1.7689 * (1.0 - 1.7 * waterRrs(massT))); }   /* the glints of the lamps — below, with that of the sun */
  var under = Linf;
  let sigV = sqrt(0.5 * varU);   /* spread of the slopes that the pixel does not show, along one axis. From here on varU and alpha2 come from it: one number waits in place of three */
  /* What lies in the water: the floor and the objects of a host stand in one picture as they are seen through flat water (webgl/scene/ground.js), and the ray turned by the waves takes its point from it. The water adds the rest: the light that is
     left at that depth with the veins of the waves, and what it takes and gives on the way to the eye, by the same law as underFog (common/underwater.wgsl). On the way out into the air the radiance drops by n² = 1.7689, like that of the
     body (Linf already has it). vSee — what the eye notices of the floor there (scene/nodes.wgsl); the floor fades by it alike everywhere, also where an object may be met: what stands higher than the floor there does not (show) */
  let things = sea.objOn > 0.5 && vLook.z < vLook.w; let floorHere = hFloor > 0.0 && vSee > 0.0;
  if (WATER_SEES && !hid && (floorHere || things)){
    /* len — the way to the floor by the nodes, near — the nearest place where the ray may meet anything: a thing (scene/objmarks.wgsl) or the floor */
    let ty = max(-T.y, 0.1); var sO = 0.0; let len = select(1e5, hFloor / ty, hFloor > 0.0); let near = select(len, min(vLook.z, len), things);
    gHit = 0;
    var ob: vec4f; if (sea.ground < 0.5 && !things) { ob = vec4f(0.0); } else { ob = objMeet(vWorld, T, vec2f(0.0, select(min(vLook.w, seenEnd(ty)), (vWorld.y + floorDeep() + 1.0) / ty, sea.bottom > 0.5)), near,
                      vec2f(fpx, max(fpx / dist, (1.0 - 0.75 * clamp(dot(N, V), 0.0, 1.0) / ty) * sigV)), true, false, &sO); }
    /* where the ray has met nothing for sure, the floor lies as deep as the nodes say; nothing is nearer than near. By the guess of objMeet alone far sand comes up to the surface and shines through */
    if (hFloor > 0.0) { sO = select(select(sO, max(sO, near), things), len, gHit > 1 || ((gHit > 0 && !things))); }
    var show = vSee; if (things) { show = select(1.0, mix(vSee, 1.0, smoothstep(0.3, 1.2, (len - sO) * ty)), hFloor > 0.0); }   /* by how high over the floor the ray has ended, m */
    if (floorHere && ob.a < 0.99){   /* beyond the picture: the mean colour of the floor */
      let p = vWorld + T * len;
      under = mix(Linf, floorColorFar(p, S) / 1.7689 * exp(-cT * len) + Linf * (1.0 - exp(-(cT + sea.kdT * -T.y) * len)), vSee);
    }
    if (ob.a > 0.0) { under = mix(under, underLit(ob.rgb, vWorld + T * sO, -T.y * sO, FLOOR_BLUR_K * sO, imageKeep(sea.seen[2].x, sO, KEEP_PATTERN)) / 1.7689 * exp(-cT * sO) + Linf * (1.0 - exp(-(cT + sea.kdT * -T.y) * sO)), ob.a * show); }
  }
  /* The four reflected rays. The sun disc is removed from the reflection: the sun on the water is the glint below, with roughness alpha2.
     A ray reflected below the horizon meets the water again (as Bruneton et al. say: otherwise at grazing
     view there is extra light): it reflects the sky once more by Fresnel, the rest — dark water body. Formerly such a ray took
     the sky at the very horizon — the brightest — and the water looking away from the sun turned dull.
     Objects may be met also where such a ray goes down: on a steep wave it still meets what stands lower. */
  /* Four fetches always: as σ → 0 they converge to one. Switching from one fetch to four by a σ threshold gave
     a contour (up to 13 levels) where ripples fade with pixel size. */
  let dz = 1.41421 * sigV;
  var refl = vec3f(0.0);
  for (var k = 1; k <= FOUR && !hid; k++){
    let z = vec2f(select(select(0.0, -dz, k == 2), dz, k == 1), select(select(0.0, -dz, k == 4), dz, k == 3));
    let R = reflect(-V, normalize(N - vec3f(z.x, 0.0, z.y)));
    var sO = 0.0;
    var ob = vec4f(0.0);
    if (WATER_OBJECTS && sea.objOn > 0.5 && vLook.x < vLook.y) { ob = objMeet(vWorld, R, vLook.xy, vLook.x, vec2f(fpx, fpx / dist + 2.0 * sigV), false, true, &sO); }
    refl += mix(reflSky(R, sea.lsea), ob.rgb, ob.a);
  }
  refl *= 0.25;

  /* The bubbles, ready with their light (scene/waterbubbles.wgsl): they lie in the water, under the reflection, so they are mixed in here */
  if (WATER_FOAM && gBubbly && !hid && sea.foamK > 0.0 && sea.bub.x > 0.0) { under = mix(under, sea.edUp * (BUBBLES_MOST / 1.7689), bubblesHere()); }

  /* Glow of the crests against the sun: an artistic term after the scheme of «Atlas» (Mihelich, Tcheblokov, GDC 2019), not a
     scattering integral. It grows with the height of the point, with the view toward the sun (V against S) and with the
     tilt of the normal away from the sun; thinP — a thin edge glows more. The colour is that of the sea: exp(−μ·path),
     μ — diffuse attenuation (waterMuD), path 1.5 m at a thin edge … 6 m in the body of a wave. The former term asked for
     N·S < 0: with the sun at 30° that held for ≤ 0.15 % of the pixels, and the crests did not glow.
     The slider «Glow from height» moves its lower edge along the wave; at two crest heights (hG = 2, the tallest crests) the
     strength stays the same. «Light in water» 0 or «Crest glow» 0 — no glow. */
  let hG = (cam.eye.y - V.y * dist) * sea.over.x;   /* height of the point, in halves of Hs; from the way to the eye, which waits anyway */
  if (!hid && sea.scatK > 0.0 && sea.glow.x > 0.0 && hG > sea.glow.y && dot(V, S) < 0.0){
    let xS = -dot(V, S); let yS = 0.5 - 0.5 * dot(N, S); let gl = sea.glow.x * 2.0 * (hG - sea.glow.y) * sea.over.w * (0.25 + 0.75 * thinP) * xS * xS * xS * yS * yS;
    under += sea.sunE * sea.scatK * gl * exp(-waterMuD(massT) * mix(6.0, 1.5, thinP));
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
  let cosv = clamp(dot(N, V), 0.0, 1.0);
  let F = 0.02 + 0.98 * pow(1.0 - cosv, 5.0 * exp(-2.69 * sigV)) / (1.0 + 22.7 * sigV * sqrt(sigV));
  var col = under * (1.0 - F) + refl * F;

  /* Sun glint. Irradiance of the direct beam — sea.sunB, one light that enters the water body (waterEd) and lights foam: one light unit for the whole shader */
  let hidden = 2.0 * sigV * sigV;   /* varU */
  col += sea.sunB * glintOf(S, V, N, roughOf(hidden), hidden, aPx, skin, S.y > -0.05 && !hid, sea.storm, false, true);
  if (LAMPS) { col += lampsOn(vWorld, V, N, false, hidden, aPx, skin, &lampF); }   /* under the densest foam too: it is lit by them (lampF) */

  /* Foam, drawn before the water (scene/waterfoam.wgsl): how much of it is here and how white. The light falls on it here.
     Matte foam: scatters light almost equally across the visible range, no specular glint. Colour = albedo × irradiance, almost colourless (slightly cooler).
     Irradiance: sun by the wave normal with wrapped Lambert (a slope away from the sun is not black) plus sky — horizon colour opposite the sun (without cloud noise). */
  let foam = f32((foamAt >> 12) & 255u) / 255.0;   /* its opacity */
  if (WATER_FOAM && foam > 0.0){
    let fd = textureLoad(foamDrawnT, foamPx(foamAt), 0).r;
    let lightF = sea.sunE * 0.55 * clamp((dot(N, S) + 0.4) / 1.4, 0.0, 1.0) + sea.skyAnti * 0.6 + lampF;
    let foamCol = f32(fd >> 25) * (FOAM_SHADE / 127.0) * f32((foamAt >> 20) & 31u) / 31.0 * vec3f(0.97, 0.99, 1.0) * mix(vec3f(1.0), vec3f(0.84, 0.92, 0.97), 0.8 - 0.8 / 15.0 * f32((fd >> 11) & 15u)) * lightF;
    col = mix(col, foamCol, foam);
  }

  col += bioL * (1.0 - 0.45 * foam);   /* foam lets about half of the light from below through */

  /* Sea spray haze: denser above foam and crests, plus a layer near the surface along the ray */
  if (sea.mist > 0.0){   /* slider 0 or wind up to 12 m/s — no haze */
    col = mix(col, sea.mistC, sea.mist * f32(foamAt >> 25) / 127.0 * 0.5);   /* denser haze above the breaking point */
    /* the layer follows the water, not the mean level: the height above the water goes linearly from the camera's height
       above the water under it to 0 at this point. Counted from y = 0, a trough sat in the densest haze and a high crest
       above it (troughs whitish, crests dark blue); counted from this point alone, a wave above the camera got surface
       density along the whole ray and turned white. */
    col = applyMist(col, cam.above, 0.0, dist, S);
  }

  /* Clear-air haze */
  /* Haze colour — the sky at the horizon in the view direction. The former formula normalize(vec3(-V.x, 0.02, -V.z))
     at the nadir (the horizontal part of the view tends to zero) lifted the direction to the zenith and rotated it
     in a circle, passing through the sun: a small bright wedge (the sun disc in the haze colour) and a dark spot (zenith)
     right under the camera. Now the direction is the horizon at a constant angle ~1° toward the view, and at the nadir
     the colour passes smoothly to the horizon without azimuth (across the sun, without sun glint). */
  let hzV = -V.xz;
  let lhV = length(hzV);
  /* The sun disc is not part of the haze colour: a low sun drew a bright vertical stripe over the water down to the camera */
  let hazeC = vHaze;
  let dH = vec3f(hzV.x, 0.0, hzV.y) / max(lhV, 1e-5);
  col = applyHaze(col, hazeC, dist);

  /* Soft horizon: in the last ~0.3–1° under the edge of the mesh the water passes into exactly the colour the sky pass gives there (sky at
     the horizon, haze), so the end of the mesh is not seen. By the angle from the edge, not by distance: the same width from any height. */
  let farK = dist * sea.over.z;
  if (farK > 0.03){
    let aH = max(cam.eye.y, 1.0) * max(1.0 / dist - sea.over.z, 0.0);
    let dE = normalize(vec3f(dH.x, -cam.eye.y * sea.over.z, dH.z));   /* to the edge of the mesh. Without the disc: it sets behind the edge, and its lower rim was smeared down the water as a dark leg */
    var edge = min(addSun(hazeC, dE, S, 0.0, 0.0), vec3f(2.0));
    if (sea.mist > 0.0) { edge = mix(edge, sea.mistC, 1.0 - exp(-3.0 * sea.mist * exp(-max(cam.eye.y, 0.0) / 4.0))); }
    col = mix(col, edge, exp(-aH * sea.softEdge) * smoothstep(0.03, 0.3, farK));
  }

  frag = vec4f(frameStep(tone(col), pixel.xy), 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = at; paint(); return frag; }
