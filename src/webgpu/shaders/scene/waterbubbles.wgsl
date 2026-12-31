/* The bubbles under the crest and in the trail behind it (channel G of the foam texture, foam.wgsl), a pass of their own before the water: their light at one pixel of 4 × 4. They are blurred spots of a metre and more, so they need
   no more, and in a storm they lie under most of the sea. Nothing is drawn, the water scatters more light there. They lie under the water, so each of the two layers (0.5 m under the surface — the fresh
   cloud, and sea.bub.y, 1.2–3 m — the old trail) is looked up where the refracted view ray T reaches its depth: the waves bend the picture, and it shifts against the foam with the camera. For a layer parallel to the surface of the
   large wave (normal nL) the shift along the water is T·path + nL·depth, path = depth / (−T·nL). The light weakens on the way down (Kd) and back (c): the deeper, the bluer. The deeper layer is softer: the field from a coarser
   level and only large swirls (from 3.5 m; the upper one from 0.9 m); there is no threshold, so no hard edges and no solid fill. The ripples are left out: they turn the ray too little to be seen here.
   sea.bub (render.js) — from the wave height, the wind and the foam sliders; at «Foam» 0 there are no bubbles.
   To save a sampler of the water shader the points stand in the texture of the foam (scene/waterfoam.wgsl), in a strip over it: its width takes four rows of them one after another (bubblesHere, scene/water.wgsl).
   frag, bits from the low ones: 8, 8 and 8 — light of the bubbles, a share of the light that has entered the water, of BUBBLES_MOST, by its root; 8 — distance to the eye, by its logarithm: by it the water does not take the bubbles
   of another wave behind the edge of a crest. Read by scene/water.wgsl: change them together */

var<private> frag: u32;
fn paint() {
  fourNow();
  /* the pixel of the frame: the third of four each way */
  let frame = vec2i(textureDimensions(placeT, 0)); let at = vec2i(pixel.xy) - vec2i(0, frame.y);
  let side = (frame.x + 3) >> 2;
  let px = min(vec2f(4 * vec2i(at.x % side, 4 * at.y + at.x / side)) + 2.5, vec2f(frame) - 0.5);
  frag = 0u;
  if ((textureLoad(placeT, vec2i(px), 0).g & 0x4000u) == 0u || !fromMesh(px)) { return; }
  let far = gDepth * length(rayAt(px));
  frag = u32(clamp((log2(far) + 4.0) / 20.0, 0.0, 1.0) * 255.0 + 0.5) << 24;
  S = sea.sun;
  restAt(vRest, vLip);
  if (textureSampleLevel(foamT, wrapS, rest / TILE1_M, 3.0).g <= 0.004) { return; }   /* none about: on most of a calm sea */
  dust = min(hash21(pixel.xy), 0.999);
  pixel = vec4f(px, 0.0, 1.0);   /* from here on that of the frame: by it the waves find the ray */
  dQx = 4.0 * gX; dQy = 4.0 * gY;   /* the step to the next point here */
  let tx1 = TILE1_M / sea.foamN;
  let wd = sea.windD;
  wavesAt(false);
  /* Its size on the drawn surface, as for the foam (scene/waterfoam.wgsl) */
  let pxD = 4.0 * dist * sea.pixAng; let g0 = max(abs(V.y), 0.02);
  let sN = n1.xy + textureSampleLevel(wavesT, wrapS, uv2, 1, LODJ).xy; let sL = sN * (1.0 - smoothstep(0.15, 1.0, pxD / g0));
  let fpS = pxD / max(abs(dot(normalize(vec3f(-sL.x, 1.0, -sL.y)), V)), 0.5 * g0);
  /* A layer is looked up where the refracted ray reaches its depth (scene/water.wgsl) */
  towardEye(); nodesHere();
  let T = refract(-V, N, 0.75); let nL = normalize(vec3f(-sN.x, 1.0, -sN.y));
  let cosL = max(-dot(T, nL), 0.4);
  let massT = massHere();
  if (sea.bottom > 0.5 && sea.floorMapH.w > 0.5) { gSilt = siltPlace(max(sea.floorDepth + sea.floorDrop, 2.0 - vFloorY)); }   /* as in scene/water.wgsl */
  var light = vec3f(0.0); var left = vec3f(1.0);   /* left — what the upper layer lets through of the lower one */
  for (var i = 0; i < FOUR / 2; i++){
    let dp = select(sea.bub.y, 0.5, (i == 0)); let path = dp / cosL; let lv = f32(i);
    let pB = rest + T.xz * path + nL.xz * dp;
    let tl = tx1 * exp2(lv); let wF = smoothstep(0.5 * tl, tl, fpS); var b = 0.0;
    if (wF < 1.0) { b = (1.0 - wF) * bicubicRG(foamT, pB / TILE1_M, sea.foamN / exp2(lv), lv).g; }
    if (wF > 0.0) { b += wF * textureSampleLevel(foamT, wrapS, pB / TILE1_M, max(lv, log2(fpS / tx1))).g; }
    if (i == 0) { b *= smoothstep(0.1, 0.45, b); }   /* bubbles near the surface — only while the cloud is fresh */
    if (b < 0.004) { continue; }
    var xB = pB - sea.patPos;
    xB = vec2f(dot(xB, wd) / sea.bub.z, dot(xB, vec2f(-wd.y, wd.x)));
    var sB = select(0.12, 0.2, (i == 0)); var aB = 1.0; var nB = 0.0;
    xB = xB * sB + 31.7 * lv;
    for (var k = 0; k < 3 - i; k++){
      nB += aB * (1.0 - smoothstep(0.12, 0.35, sB * fpS)) * fnoise(xB + vec2f(f32(k) * 13.1, -f32(k) * 7.7), sB * fpS);
      xB = mat2x2f(0.8, 0.6, -0.6, 0.8) * xB * 2.4; sB *= 2.4; aB *= 0.55;
    }
    let dB = b * smoothstep(-0.6, 0.9, nB * sea.bub.w);   /* soft swirls; without the noise — 0.35 of the field */
    let lB = waterBubbles(sea.bub.x * dB, 1.0, T.y, massT) * exp(-waterCt(massT) * path - sea.kdT * dp);
    light += left * lB * mix(vec3f(1.0), vec3f(0.92, 1.1, 0.97), smoothstep(0.1, 0.5, b));   /* slightly greener while fresh — by eye */
    left *= 1.0 - lB / BUBBLES_MOST;
  }
  light = sqrt(light / BUBBLES_MOST);
  frag |= (bits(light.r, 8) | (bits(light.g, 8) << 8)) | (bits(light.b, 8) << 16);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) u32 { pixel = at; paint(); return frag; }
