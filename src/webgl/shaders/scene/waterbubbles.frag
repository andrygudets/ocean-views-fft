/* The bubbles under the crest and in the trail behind it (channel G of the foam texture, foam.frag), a pass of their own before the water: their light at one pixel of 4 × 4. They are blurred spots of a metre and more, so they need
   no more, and in a storm they lie under most of the sea. Nothing is drawn, the water scatters more light there. They lie under the water, so each of the two layers (0.5 m under the surface — the fresh
   cloud, and uBub.y, 1.2–3 m — the old trail) is looked up where the refracted view ray T reaches its depth: the waves bend the picture, and it shifts against the foam with the camera. For a layer parallel to the surface of the
   large wave (normal nL) the shift along the water is T·path + nL·depth, path = depth / (−T·nL). The light weakens on the way down (Kd) and back (c): the deeper, the bluer. The deeper layer is softer: the field from a coarser
   level and only large swirls (from 3.5 m; the upper one from 0.9 m); there is no threshold, so no hard edges and no solid fill. The ripples are left out: they turn the ray too little to be seen here.
   uBub (render.js) — from the wave height, the wind and the foam sliders; at «Foam» 0 there are no bubbles.
   To save a sampler of the water shader the points stand in the texture of the foam (scene/waterfoam.frag), in a strip over it: its width takes four rows of them one after another (bubblesHere, scene/water.frag).
   frag, bits from the low ones: 8, 8 and 8 — light of the bubbles, a share of the light that has entered the water, of BUBBLES_MOST, by its root; 8 — distance to the eye, by its logarithm: by it the water does not take the bubbles
   of another wave behind the edge of a crest. Read by scene/water.frag: change them together */
uniform float uPixAng;   /* angle of one pixel, rad */
out highp uint frag;
void main(){
  /* the pixel of the frame: the third of four each way */
  ivec2 frame = textureSize(uPlace, 0), at = ivec2(gl_FragCoord.xy) - ivec2(0, frame.y);
  int side = (frame.x + 3) >> 2;
  vec2 px = min(vec2(4 * ivec2(at.x % side, 4 * at.y + at.x / side)) + 2.5, vec2(frame) - 0.5);
  frag = 0u;
  if ((texelFetch(uPlace, ivec2(px), 0).g & 0x4000u) == 0u || !fromMesh(px)) return;
  float far = length(rayAt(px)) * gDepth;
  frag = uint(clamp((log2(far) + 4.0) / 20.0, 0.0, 1.0) * 255.0 + 0.5) << 24;
  FOUR = NOISE_SIDE >> 7;
  S = uSun;
  restAt(vRest, vLip);
  if (textureLod(uFoamTex, rest / TILE1_M, 3.0).g <= 0.004) return;   /* none about: on most of a calm sea */
  dust = min(hash21(gl_FragCoord.xy), 0.999);
  dQx = 4.0 * gX; dQy = 4.0 * gY;   /* the step to the next point here */
  float tx1 = TILE1_M / uFoamN;
  vec2 wd = uWindD;
  wavesAt(false);
  nodesHere();
  /* Its size on the drawn surface, as for the foam (scene/waterfoam.frag) */
  float pxD = 4.0 * dist * uPixAng, g0 = max(abs(V.y), 0.02);
  vec2 sN = n1.xy + textureLod(uWaves, vec3(uv2, 1.0), LODJ).xy, sL = sN * (1.0 - smoothstep(0.15, 1.0, pxD / g0));
  float fpS = pxD / max(abs(dot(normalize(vec3(-sL.x, 1.0, -sL.y)), V)), 0.5 * g0);
  /* A layer is looked up where the refracted ray reaches its depth (scene/water.frag) */
  towardEye();
  vec3 T = refract(-V, N, 0.75), nL = normalize(vec3(-sN.x, 1.0, -sN.y));
  float cosL = max(-dot(T, nL), 0.4);
  float massT = waterMass(rest - uDriftPos, fpx);
  if (uBottom > 0.5 && uFloorMapH.w > 0.5) gSilt = siltPlace(max(uFloorDepth + uFloorDrop, 2.0 - vFloorY));   /* as in scene/water.frag */
  vec3 light = vec3(0.0), left = vec3(1.0);   /* left — what the upper layer lets through of the lower one */
  for (int i = 0; i < FOUR / 2; i++){
    float dp = (i == 0) ? 0.5 : uBub.y, path = dp / cosL, lv = float(i);
    vec2 pB = rest + T.xz * path + nL.xz * dp;
    float tl = tx1 * exp2(lv), wF = smoothstep(0.5 * tl, tl, fpS), b = 0.0;
    if (wF < 1.0) b = (1.0 - wF) * bicubicRG(uFoamTex, pB / TILE1_M, uFoamN / exp2(lv), lv).g;
    if (wF > 0.0) b += wF * textureLod(uFoamTex, pB / TILE1_M, max(lv, log2(fpS / tx1))).g;
    if (i == 0) b *= smoothstep(0.1, 0.45, b);   /* bubbles near the surface — only while the cloud is fresh */
    if (b < 0.004) continue;
    vec2 xB = pB - uPatPos;
    xB = vec2(dot(xB, wd) / uBub.z, dot(xB, vec2(-wd.y, wd.x)));
    float sB = (i == 0) ? 0.2 : 0.12, aB = 1.0, nB = 0.0;
    xB = xB * sB + 31.7 * lv;
    for (int k = 0; k < 3 - i; k++){
      nB += aB * (1.0 - smoothstep(0.12, 0.35, sB * fpS)) * fnoise(xB + vec2(float(k) * 13.1, -float(k) * 7.7), sB * fpS);
      xB = mat2(0.8, 0.6, -0.6, 0.8) * xB * 2.4; sB *= 2.4; aB *= 0.55;
    }
    float dB = b * smoothstep(-0.6, 0.9, nB * uBub.w);   /* soft swirls; without the noise — 0.35 of the field */
    vec3 lB = waterBubbles(uBub.x * dB, 1.0, T.y, massT) * exp(-waterCt(massT) * path - uKdT * dp);
    light += left * lB * mix(vec3(1.0), vec3(0.92, 1.1, 0.97), smoothstep(0.1, 0.5, b));   /* slightly greener while fresh — by eye */
    left *= 1.0 - lB / BUBBLES_MOST;
  }
  light = sqrt(light / BUBBLES_MOST);
  frag |= bits(light.r, 8) | bits(light.g, 8) << 8 | bits(light.b, 8) << 16;
}
