/* The water seen from under it, by the triangles of the mesh. In the cone overhead the sky is seen through the surface, outside the cone — total internal reflection of the water body. Foam from below — dark spots.
   Instead of haze — the water body. Where the lens stands in the surface itself, scene/water.wgsl draws the rest of the frame: the pixels whose rays start in the air. The surface itself — scene/watersurface.wgsl */
var<private> frag: vec4f;

/* The sky seen from under water through a surface whose slopes are spread by sig on each axis around the normal N (up). body — what total reflection shows. The facets of a pixel either let the sky through or, beyond the critical angle (its cosine is 0.6593), mirror the water:
   open is the share of the light that comes through all of them, and the sky is read once, by the ray of the mean facet of those that are open. Both are fitted to the integral over a normal distribution of the slopes, for sig up to 0.35: the share within 0.006 on the mean; the colours of
   the screen within 1.7 of 255 on the mean, with eight facets in place of the integral within 3.2 and with four within 5. x — soft steps over the critical angle: of the share, of the mean facet */
fn skyThrough(I: vec3f, N: vec3f, sig: f32, body: vec3f) -> vec3f {
  let c0 = clamp(dot(I, N), 0.0, 1.0); let s0 = sqrt(max(1.0 - c0 * c0, 1e-8));
  let w = vec2f(1.0, 2.632) * (sig * s0) + vec2f(0.0114, 0.0066); let x = (c0 - 0.6593) / w; let y = x * vec2f(2.77, 2.544);
  let ci = min(0.6593 + w * vec2f(0.5363, 0.393) * (max(y, vec2f(0.0)) + log(1.0 + exp(-abs(y)))), vec2f(1.0)); let ct = sqrt(max(1.0 - 1.7689 * (1.0 - ci * ci), vec2f(0.0)));
  let q = 1.0 - ct.x; let q2 = q * q; let open = (0.98 - 0.98 * q2 * q2 * q) / (1.0 + exp(-1.377 * x.x));
  if (open < 0.002) { return body; }
  /* the mean facet stands in the plane of I and N, turned from N toward I: c — the cosine of the angle at which I meets it */
  let c = max(ci.y, c0); let k = sqrt(max(1.0 - c * c, 0.0)) / s0; let turn = ct.y - 1.33 * c;
  var d = 1.33 * I + turn * ((c - c0 * k) * I + k * N);
  d = normalize(vec3f(d.x, max(d.y, 0.01), d.z));
  let kW = skyOf(d); var sky = kW.rgb;
  /* the glow around the sun, as addSun gives it, is as sharp as the disc: the spread of the rays makes it wider and weaker */
  let e = discOff(d, sea.sun, sea.discQ.y);
  let t2 = dot(e, e); let r2 = 2.2 * sea.discQ.x * sea.discQ.x; let wide = 2.0 * sig * sig * turn * turn;
  if (sea.discQ.z + sea.haloC.r > 0.0) { sky += sea.glareC * (pow(1.0 + t2 / (r2 + wide), -1.3) * r2 / (r2 + wide) * exp(-3.2 * kW.a)) + sea.haloC * (exp(-20.0 * t2) * kW.a * (1.0 - kW.a) * 1.2); }
  return body + open * (sky * 1.7689 - body);
}
/* What a ray d meets that the surface throws down again: the water and the floor, by its mean colour, for the picture is torn by the waves. What stands there is laid over it below, by their picture */
fn mirrored(d: vec3f) -> vec3f {
  let ty = -d.y; let z = cam.floorHere + vWorld.y; let t = z / max(ty, 1e-3);
  let c = waterCt(0.5);
  if (sea.bottom < 0.5 || ty < 0.02 || min(c.r, min(c.g, c.b)) * t > 5.0) { return underBody(d, 0.0); }
  return underIn(d, 0.0, t) + floorAlbMean() * sea.edUp * exp(-sea.kdT * z - c * t) * 0.31831;
}
fn paint() {
  surfaceHere(true);

  let I = -V;                                  /* from the camera to the surface */
  let tx1 = TILE1_M / sea.foamN;
  /* The glow of the plankton goes by its density at the surface. After it underInit sets the mean along the ray, the clouds seen in the water: without the glow nobody asks for the density here */
  var bioL = vec3f(0.0);
  if (sea.bio > 0.0){
    if (sea.plkQ.z > 0.5) { gPlk = plkField(rest, 1.0, fpx); }
    bioL = bioGlow(vec2f(0.0), select(0.0, frontAt(tile2(rest - ripOff)), sea.brk > 0.0), tx1);
    gPlk = 1.0;
  }
  underInit(dist);
  /* Blur by the water: particles turn the light by small angles, and what they have turned comes to the eye from another place of the surface. The
     share sharp of the picture stays clear, that of the waves a metre long (imageKeep); the rest is seen as from a spot of size foot: waves shorter than it are not
     seen, their slopes go into the roughness, as with the size of a pixel. The spot is ~0.07 rad wide and grows as a root of the number of scatterings, of which 0.6 count: the others
     turn the light by less than ~2° (an estimate by the forward peak of Petzold's functions) */
  let sharp = imageKeep(waterBp(0.5).g, dist, KEEP_PATTERN); let foot = max(dist * min(0.07 * sqrt(1.0 + 0.6 * beamB().g * dist), 0.5), fpR);
  let lF = log2(max(foot / vec3f(tC1, tC2, tC3), vec3f(1.0)));
  /* the point a few centimetres aside, where the ripples have carried it: the coordinates of wavesAt would wait for these fetches through the splines (scene/water.wgsl) */
  let pR = rest - ripOff;
  let sF = textureSampleLevel(wavesT, wrapS, pR / TILE1_M, 0, lF.x).xy + textureSampleLevel(wavesT, wrapS, tile2(pR), 1, lF.y).xy + textureSampleLevel(wavesT, wrapS, tile3(pR), 2, lF.z).xy;
  let lf = clamp(log2(foot / 0.05), 0.0, 15.0);
  let jf = i32(floor(lf));
  let vF = mix(lostVar(jf), lostVar(min(jf + 1, 15)), lf - f32(jf)) + gust * sea.ripR;
  /* Both parts in one: the mean slope and the variance of their mixture. The slopes the pixel does not show (varU) count too: with one facet per pixel it saw
     either the sky or the dark mirror, and the far surface was strewn with single white pixels */
  let sN = -N.xz / max(N.y, 0.2); let dF = sN - sF;
  let sh = sharp; let vM = mix(vF, varU, sh) + sh * (1.0 - sh) * dot(dF, dF);
  var nM = normalize(vec3f(-mix(sF, sN, sh), 1.0).xzy);
  /* Where the normal turns away from the eye it is bent back smoothly, as on the crests seen from above (nvL): with a hard limit such places lost all the light of the sky and the sun and stood as dark dashes */
  let cE = dot(nM, I); let cL = max(0.35 * abs(I.y), 0.02); let cB = clamp(cE, 0.0, 2.0 * cL);
  if (cE < 2.0 * cL) { nM = normalize(nM + I * (cL + cB * cB / (4.0 * cL) - cE)); }
  var dR = reflect(I, -nM);
  dR.y = -max(abs(dR.y), 0.02);
  let mir = mirrored(normalize(dR)); var cU = skyThrough(I, nM, sqrt(0.5 * vM), mir);
  if (WATER_OBJECTS && sea.objOn > 0.5 && (vLook.x < vLook.y || vLook.z < vLook.w)){
    /* Objects by the two rays of this side: refracted — in the air above, reflected — in the water. They are solid: the blur of the surface (sharp) does not mix them with it */
    let ci = max(dot(nM, I), 0.0); let c2 = 1.0 - 1.7689 * (1.0 - ci * ci); let ct = sqrt(max(c2, 0.0)); var sO: f32; var x5 = 1.0 - ct; var open: f32; let turn = sqrt(0.5 * vM);
    x5 *= x5 * x5 * x5 * x5;
    open = select(0.0, 0.98 - 0.98 * x5, c2 > 0.0);
    if (vLook.z < vLook.w && open > 0.0){
      let dU = normalize(1.33 * I + (ct - 1.33 * ci) * nM);
      let ob = objMeet(vWorld, dU, vLook.zw, vLook.z, vec2f(fpx, fpx / dist + turn), false, false, &sO);
      cU = mix(cU, ob.rgb * 1.7689 * open + cU * (1.0 - open), ob.a);
    }
    if (vLook.x < vLook.y){
      let dD = normalize(dR);
      let ob = objMeet(vWorld, dD, vec2f(vLook.x, min(vLook.y, max(sea.seen[0].w - dist, 0.0))), vLook.x, vec2f(fpx, fpx / dist + 2.0 * turn), true, true, &sO);
      if (ob.a > 0.0) { cU += ob.a * (1.0 - open) * (underLit(ob.rgb, vWorld + dD * sO, -dD.y * sO, FLOOR_BLUR_K * sO, 1.0) * exp(-waterCt(0.5) * sO) + underIn(dD, 0.0, sO) - mir); }
    }
  }
  /* The sun through the rough surface: refraction by the facets the pixel does not show (Walter et al. 2007, eq. 21), with the same blurred
     slope and roughness as the sky: with its own sharp one it strewed the horizon with white pixels. Water turns a ray by no more than 41°, that is as far from the sun as it is seen, by whatever wave. What particles scatter out of the beam is the glow around it (sunIn) */
  let bt = smoothstep(1.0 / 1.33, 1.0 / 1.33 + 0.08, dot(S, I)) * throughOf(S, -I, nM, 1.0, 1.33, vM);
  if (bt > 0.0) { cU += sea.sunB * sea.scatK * bt * exp(-beamB() * 0.924 * dist); }
  /* Foam and bubbles hide the sky and let diffuse light through: darker than the sky overhead, brighter than the dark mirror outside the cone */
  let fb = mix(textureSampleLevel(foamT, wrapS, pR / TILE1_M, max(log2(foot / tx1), 0.0)).rg, textureSampleLevel(foamT, wrapS, pR / TILE1_M, max(log2(fpx / tx1), 0.0)).rg, sharp);
  var lampF = vec3f(0.0);
  if (LAMPS) { cU += lampsOn(vWorld, -I, -nM, true, vM, fpx * fpx, qB - ripOff, &lampF) * exp(-beamB() * 0.924 * dist); }
  let lit = sea.edUp * 0.31831;
  cU = mix(cU, lit * vec3f(0.75, 0.9, 0.93), (1.0 - exp(-14.0 * sea.bub.x * fb.g)) * sea.foamK);
  cU = mix(cU, (lit + lampF) * 0.6, 0.85 * smoothstep(0.15, 0.8, sea.foamAmt * fb.r) * sea.foamK);
  cU += bioL;
  frag = vec4f(frameStep(tone(underFog(cU, I, dist)), pixel.xy), 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = at; paint(); return frag; }
