/* The water seen from under it, by the triangles of the mesh. In the cone overhead the sky is seen through the surface, outside the cone — total internal reflection of the water body. Foam from below — dark spots.
   Instead of haze — the water body. Where the lens stands in the surface itself, scene/water.frag draws the rest of the frame: the pixels whose rays start in the air. The surface itself — scene/watersurface.glsl */
out vec4 frag;
in vec4 vLook;                   /* metres of the reflected (xy) and of the refracted ray (zw) between which an object may be met, by the waves at the vertices (scene/mirror.frag); from > to — nowhere */
in vec3 vWorld;
in vec2 vRest;
in vec2 vLip;   /* lip horizontal shift, m (water.vert) */
uniform vec2 uPxS;               /* 2 / size of the frame, pixels */
/* The sky seen from under water through a surface whose slopes are spread by sig on each axis around the normal N (up): a mean over 8 facets, two rings of
   Gauss quadrature; the edge of Snell's window of each facet is as wide as the gap between them, so the copies merge. body — what total reflection shows */
vec3 skyThrough(vec3 I, vec3 N, float sig, vec3 body){
  vec3 c = vec3(0.0);
  for (int k = 0; k < 8; k++){
    float a = 1.5707963 * float(k) + (k < 4 ? 0.0 : 0.7853982), r = sig * (k < 4 ? 1.082 : 2.613);
    vec3 n = normalize(N + r * vec3(cos(a), 0.0, sin(a)));
    float ci = max(dot(I, n), 0.0), c2 = 1.0 - 1.7689 * (1.0 - ci * ci), e = 1.2 * sig + 0.01, ct = sqrt(max(c2, 0.0));
    float open = smoothstep(-e, e, c2);
    if (open > 0.0){
      vec3 d = 1.33 * I + (ct - 1.33 * ci) * n;
      d = normalize(vec3(d.x, max(d.y, 0.01), d.z));
      float x = 1.0 - ct, x2 = x * x;
      vec4 kW = skyAt(d);
      open *= 0.98 - 0.98 * x2 * x2 * x;
      c += (k < 4 ? 0.2134 : 0.0366) * open * (addSun(kW.rgb, d, uSun, 0.0, kW.a) * 1.7689 - body);
    }
  }
  return body + c;
}
/* What a ray d meets that the surface throws down again: the water and the floor with what stands there, by its prints (js/scene/imprint.js): the picture is torn by the waves, and things themselves would show no more. wide — spread of the rays, rad */
vec3 mirrored(vec3 d, float wide){
  float ty = -d.y, z = uFloorHere + vWorld.y, t = z / max(ty, 1e-3);
  vec3 c = waterCt(0.5);
  if (!WATER_PRINTS || uBottom < 0.5 || uPrintK.y < 0.5 || ty < 0.02 || min(c.r, min(c.g, c.b)) * t > 5.0) return underBody(d, 0.0);
  vec2 way = d.xz / ty, w = vWorld.xz + uOrg + way * z, g;
  float fp = max(wide, 0.002) * t, dark, h = printLift(w, way, fp, g);
  t -= h / ty;
  vec4 lie = groundPrint(w - way * h, fp, 1e5, dark);
  return underIn(d, 0.0, t) + (floorAlbMean() * lie.a + lie.rgb) * (1.0 - dark) * uEdUp * exp(-uKdT * (z - h) - c * t) * 0.31831;
}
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
  wavesAt(vWorld, true);
  vec2 dNx = dFdx(N.xz), dNy = dFdy(N.xz);
  if (!mine) discard;   /* no derivatives below */
  roughAt(dNx, dNy);

  vec3 I = -V;                                  /* from the camera to the surface */
  float tx1 = TILE1_M / uFoamN;
  /* The glow of the plankton goes by its density at the surface. After it underInit sets the mean along the ray, the clouds seen in the water: without the glow nobody asks for the density here */
  vec3 bioL = vec3(0.0);
  if (uBio > 0.0){
    if (uPlkQ.z > 0.5) gPlk = plkField(rest, 1.0, fpx);
    bioL = bioGlow(vec2(0.0), uBreak > 0.0 ? frontAt() : 0.0, tx1);
    gPlk = 1.0;
  }
  underInit();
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
  vec3 cU = skyThrough(I, nM, sqrt(0.5 * vM), mirrored(normalize(dR), 2.0 * sqrt(0.5 * vM)));
  vec2 lookU = uObjOn > 0.5 ? vLook.zw : vec2(1.0, 0.0), lookR = uObjOn > 0.5 ? vLook.xy : vec2(1.0, 0.0);
  if (WATER_OBJECTS && uObjOn > 0.5 && (lookU.x < lookU.y || lookR.x < lookR.y)){
    /* Objects by the two rays of this side: refracted — in the air above, reflected — in the water. They are solid: the blur of the surface (sharp) does not mix them with it */
    float ci = max(dot(nM, I), 0.0), c2 = 1.0 - 1.7689 * (1.0 - ci * ci), ct = sqrt(max(c2, 0.0)), sO, x5 = 1.0 - ct, open;
    x5 *= x5 * x5 * x5 * x5;
    open = c2 > 0.0 ? 0.98 - 0.98 * x5 : 0.0;
    if (lookU.x < lookU.y && open > 0.0){
      vec3 dU = normalize(1.33 * I + (ct - 1.33 * ci) * nM);
      vec4 ob = objMeet(vWorld, dU, lookU, false, sO);
#if WATER_LAMPS
      if (ob.a > 0.0) ob.rgb *= lampsReal(vWorld + dU * sO, min(-dU.y * sO, -1e-3), uWhiteA, vec3(1.0));
#endif
      cU = mix(cU, ob.rgb * 1.7689 * open + cU * (1.0 - open), ob.a);
    }
    if (lookR.x < lookR.y){
      vec3 dD = normalize(dR);
      vec4 ob = objMeet(vWorld, dD, lookR, true, sO);
      if (ob.a > 0.0){
        vec3 cO = objLit(ob.rgb, vWorld + dD * sO, -dD.y * sO, FLOOR_BLUR_K * sO);
        cU += ob.a * (1.0 - open) * (cO * exp(-waterCt(0.5) * sO) + underIn(dD, 0.0, sO) - underBody(dD, 0.0));
      }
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
  frag = vec4(tone(underFog(cU, I, dist)), 1.0);
}