/* The water seen from under it, by the triangles of the mesh. In the cone overhead the sky is seen through the surface, outside the cone — total internal reflection of the water body. Foam from below — dark spots.
   Instead of haze — the water body. Where the lens stands in the surface itself, scene/water.wgsl draws the rest of the frame: the pixels whose rays start in the air. The surface itself — scene/watersurface.wgsl */
var<private> frag: vec4f;

/* The sky seen from under water through a surface whose slopes are spread by sig on each axis around the normal N (up): a mean over 8 facets, two rings of
   Gauss quadrature; the edge of Snell's window of each facet is as wide as the gap between them, so the copies merge. body — what total reflection shows */
fn skyThrough(I: vec3f, N: vec3f, sig: f32, body: vec3f) -> vec3f {
  var c = vec3f(0.0);
  for (var k = 0; k < 8; k++){
    let a = 1.5707963 * f32(k) + (select(0.7853982, 0.0, k < 4)); let r = sig * (select(2.613, 1.082, k < 4));
    let n = normalize(N + r * vec3f(cos(a), 0.0, sin(a)));
    let ci = max(dot(I, n), 0.0); let c2 = 1.0 - 1.7689 * (1.0 - ci * ci); let e = 1.2 * sig + 0.01; let ct = sqrt(max(c2, 0.0));
    var open = smoothstep(-e, e, c2);
    if (open > 0.0){
      var d = 1.33 * I + (ct - 1.33 * ci) * n;
      d = normalize(vec3f(d.x, max(d.y, 0.01), d.z));
      let x = 1.0 - ct; let x2 = x * x;
      let kW = skyAt(d);
      open *= 0.98 - 0.98 * x2 * x2 * x;
      c += (select(0.0366, 0.2134, k < 4)) * open * (addSun(kW.rgb, d, sea.sun, 0.0, kW.a) * 1.7689 - body);
    }
  }
  return body + c;
}
/* What a ray d meets that the surface throws down again: the water and the floor, by its mean colour, for the picture is torn by the waves. What stands there is laid over it below, by their picture */
fn mirrored(d: vec3f) -> vec3f {
  let ty = -d.y; let z = cam.floorHere + vWorld.y; let t = z / max(ty, 1e-3);
  let c = waterCt(0.5);
  if (sea.bottom < 0.5 || ty < 0.02 || min(c.r, min(c.g, c.b)) * t > 5.0) { return underBody(d, 0.0); }
  return underIn(d, 0.0, t) + floorAlbMean() * sea.edUp * exp(-sea.kdT * z - c * t) * 0.31831;
}
fn paint() {
  fourNow();
  if (!fromMesh(pixel.xy)) { discard; }
  /* The other side of the lens. A pixel of it is counted on up to the last derivative if its quad of 2 × 2 has a pixel of this side */
  let mine = pixelStartsUnder(sea.pxS);
  if (cam.nearSurf > 0.5){
    var own = f32(mine);
    own += abs(dpdx(own)); own += abs(dpdy(own));
    if (own < 0.5) { discard; }
  }
  S = sea.sun;
  restAt(vRest, vLip);
  dQx = gX; dQy = gY;
  wavesAt(vWorld, true);
  var dNx = dpdx(N.xz); var dNy = dpdy(N.xz);
  /* over the edge of a crest the normal of the neighbour belongs to another wave (scene/water.wgsl) */
  let gR = dot(dQy, dQy) / max(dot(dQx, dQx), 1e-12);
  if (gEx) { if (gEy) { dNx = vec2f(0.0); } else { dNx = dNy * sqrt(min(1.0 / gR, 9.0)); } }
  if (gEy) { if (gEx) { dNy = vec2f(0.0); } else { dNy = dNx * sqrt(min(gR, 9.0)); } }
  if (!mine) { discard; }   /* no derivatives below */
  roughAt(dNx, dNy);

  let I = -V;                                  /* from the camera to the surface */
  let tx1 = TILE1_M / sea.foamN;
  /* The glow of the plankton goes by its density at the surface. After it underInit sets the mean along the ray, the clouds seen in the water: without the glow nobody asks for the density here */
  var bioL = vec3f(0.0);
  if (sea.bio > 0.0){
    if (sea.plkQ.z > 0.5) { gPlk = plkField(rest, 1.0, fpx); }
    bioL = bioGlow(vec2f(0.0), select(0.0, frontAt(), sea.brk > 0.0), tx1);
    gPlk = 1.0;
  }
  underInit(dist);
  /* Blur by the water: particles turn the light by small angles, and what they have turned comes to the eye from another place of the surface. The
     share sharp of the picture stays clear, that of the waves a metre long (imageKeep); the rest is seen as from a spot of size foot: waves shorter than it are not
     seen, their slopes go into the roughness, as with the size of a pixel. The spot is ~0.07 rad wide and grows as a root of the number of scatterings, of which 0.6 count: the others
     turn the light by less than ~2° (an estimate by the forward peak of Petzold's functions) */
  let sharp = imageKeep(waterBp(0.5).g, dist, KEEP_PATTERN); let foot = max(dist * min(0.07 * sqrt(1.0 + 0.6 * beamB().g * dist), 0.5), fpR);
  let lF = log2(max(foot / vec3f(tC1, tC2, tC3), vec3f(1.0)));
  let sF = textureSampleLevel(wavesT, wrapS, uv1, 0, lF.x).xy + textureSampleLevel(wavesT, wrapS, uv2, 1, lF.y).xy + textureSampleLevel(wavesT, wrapS, uv3, 2, lF.z).xy;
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
  let fb = mix(textureSampleLevel(foamT, wrapS, rest / TILE1_M, max(log2(foot / tx1), 0.0)).rg, textureSampleLevel(foamT, wrapS, rest / TILE1_M, max(log2(fpx / tx1), 0.0)).rg, sharp);
  var lampF = vec3f(0.0);
  if (LAMPS) { cU += lampsOn(vWorld, -I, -nM, true, vM, fpx * fpx, qB - ripOff, &lampF) * exp(-beamB() * 0.924 * dist); }
  let lit = sea.edUp * 0.31831;
  cU = mix(cU, lit * vec3f(0.75, 0.9, 0.93), (1.0 - exp(-14.0 * sea.bub.x * fb.g)) * sea.foamK);
  cU = mix(cU, (lit + lampF) * 0.6, 0.85 * smoothstep(0.15, 0.8, sea.foamAmt * fb.r) * sea.foamK);
  cU += bioL;
  frag = vec4f(tone(underFog(cU, I, dist)), 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { pixel = at; paint(); return frag; }
