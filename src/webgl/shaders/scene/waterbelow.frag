/* The water seen from under it, by the triangles of the mesh. In the cone overhead the sky is seen through the surface, outside the cone — total internal reflection of the water body. Foam from below — dark spots.
   Instead of haze — the water body. Where the lens stands in the surface itself, scene/water.frag draws the rest of the frame: the pixels whose rays start in the air. The surface itself — scene/watersurface.glsl */
out vec4 frag;
in vec4 vLook;                   /* metres of the reflected (xy) and of the refracted ray (zw) between which an object may be met, by the waves at the vertices (scene/nodemarks.frag); from > to — nowhere */
in vec3 vWorld;
in vec2 vRest;
in vec2 vLip;   /* lip horizontal shift, m (water.vert) */
uniform vec2 uPxS;               /* 2 / size of the frame, pixels */
/* The sky seen from under water through a surface whose slopes are spread by sig on each axis around the normal N (up). body — what total reflection shows. The facets of a pixel either let the sky through or, beyond the critical angle (its cosine is 0.6593), mirror the water:
   open is the share of the light that comes through all of them, and the sky is read once, by the ray of the mean facet of those that are open. Both are fitted to the integral over a normal distribution of the slopes, for sig up to 0.35: the share within 0.006 on the mean; the colours of
   the screen within 1.7 of 255 on the mean, with eight facets in place of the integral within 3.2 and with four within 5. x — soft steps over the critical angle: of the share, of the mean facet */
vec3 skyThrough(vec3 I, vec3 N, float sig, vec3 body){
  float c0 = clamp(dot(I, N), 0.0, 1.0), s0 = sqrt(max(1.0 - c0 * c0, 1e-8));
  vec2 w = vec2(1.0, 2.632) * (sig * s0) + vec2(0.0114, 0.0066), x = (c0 - 0.6593) / w, y = x * vec2(2.77, 2.544);
  vec2 ci = min(0.6593 + w * vec2(0.5363, 0.393) * (max(y, 0.0) + log(1.0 + exp(-abs(y)))), 1.0), ct = sqrt(max(1.0 - 1.7689 * (1.0 - ci * ci), 0.0));
  float q = 1.0 - ct.x, q2 = q * q, open = (0.98 - 0.98 * q2 * q2 * q) / (1.0 + exp(-1.377 * x.x));
  if (open < 0.002) return body;
  /* the mean facet stands in the plane of I and N, turned from N toward I: c — the cosine of the angle at which I meets it */
  float c = max(ci.y, c0), k = sqrt(max(1.0 - c * c, 0.0)) / s0, turn = ct.y - 1.33 * c;
  vec3 d = 1.33 * I + turn * ((c - c0 * k) * I + k * N);
  d = normalize(vec3(d.x, max(d.y, 0.01), d.z));
  vec4 kW = skyOf(d);
  /* the glow around the sun, as addSun gives it, is as sharp as the disc: the spread of the rays makes it wider and weaker */
  vec3 e = discOff(d, uSun, uDiscQ.y);
  float t2 = dot(e, e), r2 = 2.2 * uDiscQ.x * uDiscQ.x, wide = 2.0 * sig * sig * turn * turn;
  if (uDiscQ.z + uHaloC.r > 0.0) kW.rgb += uGlareC * (pow(1.0 + t2 / (r2 + wide), -1.3) * r2 / (r2 + wide) * exp(-3.2 * kW.a)) + uHaloC * (exp(-20.0 * t2) * kW.a * (1.0 - kW.a) * 1.2);
  return body + open * (kW.rgb * 1.7689 - body);
}
/* What a ray d meets that the surface throws down again: the water and the floor, by its mean colour, for the picture is torn by the waves. What stands there is laid over it below, by their picture */
vec3 mirrored(vec3 d){
  float ty = -d.y, z = uFloorHere + vWorld.y, t = z / max(ty, 1e-3);
  vec3 c = waterCt(0.5);
  if (uBottom < 0.5 || ty < 0.02 || min(c.r, min(c.g, c.b)) * t > 5.0) return underBody(d, 0.0);
  return underIn(d, 0.0, t) + floorAlbMean() * uEdUp * exp(-uKdT * z - c * t) * 0.31831;
}
void eyeHere(){ V = uCam - vWorld; dist = length(V); V /= dist; }
void main(){
  /* The other side of the lens. A pixel of it is counted on up to the last derivative if its quad of 2 × 2 has a pixel of this side */
  bool mine = pixelStartsUnder(uPxS);
  if (uNearSurf > 0.5){
    float own = float(mine);
    own += abs(dFdx(own)); own += abs(dFdy(own));
    if (own < 0.5) discard;
  }
  FOUR = NOISE_SIDE >> 7;
  S = uSun;
  restAt(vRest, vLip);
  dQx = dFdx(qB); dQy = dFdy(qB);
  wavesAt(true);
  vec2 dNx = dFdx(N.xz), dNy = dFdy(N.xz);
  if (!mine) discard;   /* no derivatives below */
  roughAt(dNx, dNy);

  vec3 I = -V;                                  /* from the camera to the surface */
  float tx1 = TILE1_M / uFoamN;
  /* The glow of the plankton goes by its density at the surface. After it underInit sets the mean along the ray, the clouds seen in the water: without the glow nobody asks for the density here */
  vec3 bioL = vec3(0.0);
  if (uBio > 0.0){
    if (uPlkQ.z > 0.5) gPlk = plkField(rest, 1.0, fpx);
    bioL = bioGlow(vec2(0.0), uBreak > 0.0 ? frontAt(uv2) : 0.0, tx1);
    gPlk = 1.0;
  }
  underInit(dist);
  /* Blur by the water: particles turn the light by small angles, and what they have turned comes to the eye from another place of the surface. The
     share sharp of the picture stays clear, that of the waves a metre long (imageKeep); the rest is seen as from a spot of size foot: waves shorter than it are not
     seen, their slopes go into the roughness, as with the size of a pixel. The spot is ~0.07 rad wide and grows as a root of the number of scatterings, of which 0.6 count: the others
     turn the light by less than ~2° (an estimate by the forward peak of Petzold's functions) */
  float sharp = imageKeep(waterBp(0.5).g, dist, KEEP_PATTERN), foot = max(dist * min(0.07 * sqrt(1.0 + 0.6 * beamB().g * dist), 0.5), fpR);
  vec3 lF = log2(max(foot / vec3(tC1, tC2, tC3), 1.0));
  vec2 sF = textureLod(uWaves, vec3(uv1, 0.0), lF.x).xy + textureLod(uWaves, vec3(uv2, 1.0), lF.y).xy + textureLod(uWaves, vec3(uv3, 2.0), lF.z).xy;
  float lf = clamp(log2(foot / 0.05), 0.0, 15.0);
  int jf = int(floor(lf));
  float vF = mix(uLostVar[jf], uLostVar[min(jf + 1, 15)], lf - float(jf)) + gust * uRipR;
  /* Both parts in one: the mean slope and the variance of their mixture. The slopes the pixel does not show (varU) count too: with one facet per pixel it saw
     either the sky or the dark mirror, and the far surface was strewn with single white pixels */
  vec2 sN = -N.xz / max(N.y, 0.2), dF = sN - sF;
  float sh = sharp, vM = mix(vF, varU, sh) + sh * (1.0 - sh) * dot(dF, dF);
  vec3 nM = normalize(vec3(-mix(sF, sN, sh), 1.0).xzy);
  /* Where the normal turns away from the eye it is bent back smoothly, as on the crests seen from above (nvL): with a hard limit such places lost all the light of the sky and the sun and stood as dark dashes */
  float cE = dot(nM, I), cL = max(0.35 * abs(I.y), 0.02), cB = clamp(cE, 0.0, 2.0 * cL);
  if (cE < 2.0 * cL) nM = normalize(nM + I * (cL + cB * cB / (4.0 * cL) - cE));
  vec3 dR = reflect(I, -nM);
  dR.y = -max(abs(dR.y), 0.02);
  vec3 mir = mirrored(normalize(dR)), cU = skyThrough(I, nM, sqrt(0.5 * vM), mir);
  if (WATER_OBJECTS && uObjOn > 0.5 && (vLook.x < vLook.y || vLook.z < vLook.w)){
    /* Objects by the two rays of this side: refracted — in the air above, reflected — in the water. They are solid: the blur of the surface (sharp) does not mix them with it */
    float ci = max(dot(nM, I), 0.0), c2 = 1.0 - 1.7689 * (1.0 - ci * ci), ct = sqrt(max(c2, 0.0)), sO, x5 = 1.0 - ct, open, turn = sqrt(0.5 * vM);
    x5 *= x5 * x5 * x5 * x5;
    open = c2 > 0.0 ? 0.98 - 0.98 * x5 : 0.0;
    if (vLook.z < vLook.w && open > 0.0){
      vec3 dU = normalize(1.33 * I + (ct - 1.33 * ci) * nM);
      vec4 ob = objMeet(vWorld, dU, vLook.zw, vLook.z, vec2(fpx, fpx / dist + turn), false, false, sO);
      cU = mix(cU, ob.rgb * 1.7689 * open + cU * (1.0 - open), ob.a);
    }
    if (vLook.x < vLook.y){
      vec3 dD = normalize(dR);
      vec4 ob = objMeet(vWorld, dD, vec2(vLook.x, min(vLook.y, max(uSeen[0].w - dist, 0.0))), vLook.x, vec2(fpx, fpx / dist + 2.0 * turn), true, true, sO);
      if (ob.a > 0.0) cU += ob.a * (1.0 - open) * (underLit(ob.rgb, vWorld + dD * sO, -dD.y * sO, FLOOR_BLUR_K * sO, 1.0) * exp(-waterCt(0.5) * sO) + underIn(dD, 0.0, sO) - mir);
    }
  }
  /* The sun through the rough surface: refraction by the facets the pixel does not show (Walter et al. 2007, eq. 21), with the same blurred
     slope and roughness as the sky: with its own sharp one it strewed the horizon with white pixels. Water turns a ray by no more than 41°, that is as far from the sun as it is seen, by whatever wave. What particles scatter out of the beam is the glow around it (sunIn) */
  float bt = smoothstep(1.0 / 1.33, 1.0 / 1.33 + 0.08, dot(S, I)) * throughOf(S, -I, nM, 1.0, 1.33, vM);
  if (bt > 0.0) cU += uSunB * uScatK * bt * exp(-beamB() * 0.924 * dist);
#if WATER_LAMPS
  vec3 lampF;
  cU += lampsOn(vWorld, -I, -nM, true, vM, aPx, qB - ripOff, lampF) * exp(-beamB() * 0.924 * dist);
#endif
  /* Foam and bubbles hide the sky and let diffuse light through: darker than the sky overhead, brighter than the dark mirror outside the cone */
  vec2 fb = mix(textureLod(uFoamTex, rest / TILE1_M, max(log2(foot / tx1), 0.0)).rg, textureLod(uFoamTex, rest / TILE1_M, max(log2(fpx / tx1), 0.0)).rg, sharp);
  vec3 lit = uEdUp * 0.31831;
  cU = mix(cU, lit * vec3(0.75, 0.9, 0.93), (1.0 - exp(-14.0 * uBub.x * fb.g)) * uFoamK);
#if WATER_LAMPS
  lit += lampF;   /* after the bubbles: they take no light of lamps */
#endif
  cU = mix(cU, lit * 0.6, 0.85 * smoothstep(0.15, 0.8, uFoamAmt * fb.r) * uFoamK);
  cU += bioL;
  frag = vec4(frameStep(tone(underFog(cU, I, dist)), gl_FragCoord.xy), 1.0);
}