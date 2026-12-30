/* Map of the nodes of the water mesh (common/scene/radial.js), counted once per frame right after the camera is known; whoever needs the water of this frame reads it: the mesh itself
   (scene/water.vert) and the search for what is seen through the water and in it. A texel is a vertex (column, row). Besides its place on the wave a node holds what of the floor is seen through the
   surface there: it is counted only while there is a floor. The ripples are not in it: they are finer than its cells. */
uniform float uL1, uJT, uBreak, uHs;   /* uJT — threshold of foam birth by the Jacobian (by the wind); uWindAng, uBottom — in SCENE */
uniform float uTexN;                         /* side of the FFT textures (N) */
uniform sampler2D uDisp1, uDisp2, uDisp3;
uniform sampler2DArray uWaves, uHeights;    /* slopes and heights of the waves, common/lighting.glsl */
uniform sampler2D uJac;                      /* components of the smoothed Jacobian (A, B, C) on a coarse cascade tile */
uniform vec3 uCam;
layout(location = 0) out vec4 oPlace;        /* xyz — place, local coordinates; w — height of the floor under it, m (if the floor is on) */
layout(location = 1) out vec4 oRest;         /* xy — rest point; zw — horizontal shift of the lip, m */
layout(location = 2) out vec4 oDown;         /* xy — xz of the direction of the refracted ray; z — is the floor seen along it: 0 — not at all, 1 — yes, between them it fades away; −1 — the
                                                 node is seen from the water, no floor is looked for; w — 0. Without a floor all are 0 */
#if NODE_SLOPES
layout(location = 3) out vec4 oSlope;        /* xz of the normal toward the camera's side; spread of the slopes the node does not show, on an axis; how long the cell is, m */
#endif
/* What of the floor is seen, for a camera in the air. How far the pattern of the floor and its even tone are seen in the water of the frame is counted before (common/scene/sight.js): until s = B / (c + K·|y|) metres of a ray with the
   vertical part y. Here they are carried to the place: the image is lost in its own water (scene/watermap.frag); less of it comes through the surface; and it must be brighter to be noticed over the light of the place, the mirror of the
   sky, the haze of the air, the flying spray and the path of the sun or the moon, than over calm mean water seen straight down (leastOver, common/noticed.glsl). What the light of the lamps of a host adds is asked by itself. The glow of the plankton is left out.
   The picture goes by these numbers (scene/water.frag). What is seen of a certain object — scene/objsee.frag */
uniform vec3 uSeePattern, uSeeTone;          /* the two limits: B, c, K */
uniform vec3 uSeeTint, uTintBy;              /* limit of the floor as another tint; the colour that ends it: shares */
uniform vec2 uTintMean;                      /* as uSeeMean, for that colour */
uniform vec2 uSeeMean;                       /* the mean water, by luminance: what a metre takes from the image, 1/m; the least brightness noticed over it, seen from above (sightMean) */
uniform vec3 uFloorC, uSunB;                 /* mean colour of the floor; direct beam of the sun or the moon */
uniform float uPixAng;                       /* angle of one pixel, rad */
uniform float uRipR, uLostK, uLostVar[16];   /* slopes finer than the cell, as in watersurface.glsl */
uniform float uSprayOn;                      /* 1 — there is spray in the air, 0 — none */
uniform vec3 uKdT;                           /* attenuation of the light by depth, 1/m, for the lamps */
uniform float uHaze;                         /* attenuation of the light in clear air, 1/m */
/* 1 — with the light of the lamps of a host; the chunks common/bend.glsl and common/lamps.glsl then stand right here (webgl/scene/programs.js): they need uKdT */
#define NODES_LAMPS 0

/* Bilinear sample of level 0 with weights in float: 4 texelFetch, tile repeat — by mod (as with REPEAT textures).
   The hardware filter computes weights in fixed point, and the grid moves with the camera: near vertices
   jump between weight steps (for the 1000 m cascade the step is ~15 mm), and from 1 m above the water this shows as jitter. */
vec4 bilinFetch(sampler2D tex, vec2 uv){
  vec2 sz = vec2(uTexN);
  int m = int(uTexN) - 1;   /* N is a power of four (simulate.js): tile repeat — by mask */
  vec2 x = uv * sz - 0.5;
  vec2 i = floor(x), f = x - i;
  ivec2 a = ivec2(i) & m, b = (ivec2(i) + 1) & m;
  vec4 t00 = texelFetch(tex, a, 0),            t10 = texelFetch(tex, ivec2(b.x, a.y), 0);
  vec4 t01 = texelFetch(tex, ivec2(a.x, b.y), 0), t11 = texelFetch(tex, b, 0);
  return mix(mix(t00, t10, f.x), mix(t01, t11, f.x), f.y);
}

/* Cubic B-spline on mip level 0 in 4 bilinear samples (like bicubicR in water.frag, but all 4 channels).
   Waves of a few cells pulse in place under bilinear filtering instead of running. The spectrum of the displacement makes up for the
   smoothing of the spline (simulation/fft_first.frag): it goes exactly through the texels. */
vec4 bspline(sampler2D tex, vec2 uv){
  vec2 size = vec2(uTexN);
  uv = uv * size - 0.5;
  vec2 f = fract(uv);
  uv -= f;
  vec4 xc = cubicW(f.x), yc = cubicW(f.y);
  vec4 c = uv.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 o = (c + vec4(xc.yw, yc.yw) / s) / size.xxyy;
  vec4 s0 = bilinFetch(tex, o.xz), s1 = bilinFetch(tex, o.yz);   /* filter weights in float, not hardware */
  vec4 s2 = bilinFetch(tex, o.xw), s3 = bilinFetch(tex, o.yw);
  return mix(mix(s3, s2, s.x), mix(s1, s0, s.x), s.z);   /* s.x + s.y = 1, s.z + s.w = 1: B-spline pair weights */
}

/* Metres of a ray with the vertical part y to which something is seen, by its limit l; q — logarithm of what the surface leaves of the contrast; k — loss of the image here to that of the mean water */
float seenTo(vec3 l, float q, float k, float y){ return max((l.x + q) / (l.y * k + l.z * abs(y)), 0.0); }
/* What of it is left at way metres: all up to 0.8 of the limit far, nothing from the limit on */
float seenAt(float way, float far){ return smoothstep(0.0, 1.0, (far - way) / max(0.2 * far, 1e-3)); }
float schlick(float c){ float f = 1.0 - clamp(c, 0.0, 1.0); return 0.02 + 0.98 * f * f * f * f * f; }
/* Glint of the sun or the moon on the wave N, V — to the eye, all the finer slopes, of the variance a, as its roughness: the lobe of glintOf in watersurface.glsl, as glintAt of scene/objsee.frag */
vec3 glintHere(vec3 V, vec3 N, float a){
  float nl = dot(N, uSun), nv = max(dot(N, V), 1e-3);
  if (nl <= 0.0) return vec3(0.0);
  vec3 h = normalize(V + uSun), x = cross(N, h);
  a = min(a + 0.0005, 0.5);
  float s2 = dot(x, x), g = a / (a * (1.0 - s2) + s2);
  return uSunB * schlick(dot(h, V)) * g * g / (3.1416 * a) * nl * 0.5 / (nl * sqrt(nv * nv * (1.0 - a) + a) + nv * sqrt(nl * nl * (1.0 - a) + a));
}
#if NODES_LAMPS
/* The light of the lamps at the end of the refracted ray T of the node P, which lies between the metres way.x and way.y: brightness of a white matte surface turned to each of them, for each lamp at the point nearest to it. The lamps
   are here at their full power, also those dark now (F.sources, common/scene/lamps.js): a flash must not switch the floor on and off */
vec3 lampsAlong(vec3 P, vec3 T, vec2 way){
  vec3 l, sum = vec3(0.0);
  for (int i = 0; i < uLampN; i++){
    vec3 end = P + T * clamp(dot(uLampP[i].xyz - P, T), way.x, way.y);
    sum += 0.31831 * lampTo(i, end, max(-end.y, 1e-3), l);
  }
  return sum;
}
#endif

const float FAR_SOFT = 0.0077;               /* rad */
uniform vec2 uFarWave;                       /* length of the main waves, m; how much of the height of the large waves is kept far away: 0 — in a low sea, 1 — in a storm */
const float FAR_SEEN = 12000.0;              /* how far the last row looks for crests, m */
const float FAR_DROP = 6.77e-8;              /* the sea falls away with the square of the distance: 1 / (2 · radius of the Earth, 1.16 of it for the refraction in the air), 1/m */
/* A far row is deeper than a wave is long, and the crests between two rows were lost: the horizon came out flat. So the node is lifted to the highest crest inside its row as the camera sees it, by the angle. It stays at its place, and only
   its height changes: the highest of heights that change smoothly changes smoothly too. at — its rest point, deep — the depth of the row along the ray, m */
float farTop(vec2 at, float deep, float soft, bool last){
  vec2 way = at - uEyeXZ;
  float R = length(way), from = max(R - 0.5 * deep, 0.5 * R), to = last ? FAR_SEEN : R + 0.5 * deep, top = -1e9;
  int n = clamp(int(ceil((to - from) * 10.0 / uFarWave.x)), 1, 192);
  float l1 = log2(max(soft / (uL1 / 256.0), 1.0)), l2 = log2(max(soft / (TILE2_M / 256.0), 1.0));
  for (int i = 0; i < n; i++){
    float r = mix(from, to, (float(i) + 0.5) / float(n));
    vec2 p = uEyeXZ + way * (r / R);
    top = max(top, (textureLod(uDisp1, p / uL1, l1).y + textureLod(uDisp2, tile2(p), l2).y - uCam.y) / r - FAR_DROP * r);
  }
  return uCam.y + top * R;
}
void main(){
  vec2 aPos = floor(gl_FragCoord.xy) / uGrid;                       /* place in the mesh: across the frame, from the near edge to the far one */
  FanPlace fan = fanAt(aPos, vRow);
  FanRest node = fanRest(fan, vec2(fan.across, fan.along) / uGrid);
  vec2 p0 = node.p;                                                 /* rest point */
  float s = node.step;                                              /* sample step — by the larger side of the cell */
  float lod1 = log2(max(s / (uL1 / 256.0), 1.0));
  float lod2 = log2(max(s / (TILE2_M / 256.0), 1.0)), lod3 = log2(max(s / (TILE3_M / 256.0), 1.0));
  /* The displacement is smoothed far away more than the cells need: every small crest in its full height would stand before the next one and give a sharp edge of its own, 1–2 pixels high. A pixel covers R² / h of its angle
     along the water, R — the way to the camera, h — its height */
  vec2 away = p0 - uEyeXZ;
  float sf = max(s, FAR_SOFT * (dot(away, away) + uFan.x * uFan.x) / uFan.x), keep = uFarWave.x / 16.0;
  if (sf > keep) sf = max(mix(sf, keep, uFarWave.y), s);   /* the small crests are smoothed, the large waves are not */
  float sm1 = log2(max(sf / (uL1 / 256.0), 1.0)), sm2 = log2(max(sf / (TILE2_M / 256.0), 1.0)), sm3 = log2(max(sf / (TILE3_M / 256.0), 1.0));
  vec2 uv2 = tile2(p0), uv3 = tile3(p0);
  vec4 d1 = textureLod(uDisp1, p0 / uL1, sm1), d2 = textureLod(uDisp2, uv2, sm2), d3 = textureLod(uDisp3, uv3, sm3);
  /* near the camera (level < 1) — through the B-spline, by level 1 we pass smoothly to an ordinary sample */
  if (sm1 < 1.0) d1 = mix(bspline(uDisp1, p0 / uL1), d1, smoothstep(0.5, 1.0, sm1));
  if (sm2 < 1.0) d2 = mix(bspline(uDisp2, uv2), d2, smoothstep(0.5, 1.0, sm2));
  if (sm3 < 1.0) d3 = mix(bspline(uDisp3, uv3), d3, smoothstep(0.5, 1.0, sm3));
  vec3 d = d1.xyz + d2.xyz + d3.xyz;

  /* Breaking: the front of a breaking wave leans forward along its own direction n, the top more than the slope
     (common/breakfield.glsl): smooth fields in world coordinates and the height of the large wave, so neighbouring
     vertices along a crest get close shifts and the shape does not depend on the mesh or the camera. */
  vec2 wd = vec2(cos(uWindAng), sin(uWindAng));
  vec2 nB = breakDir(uJac, p0 / uL1, wd);
  float mB = breakAmp(uJac, p0 / uL1);
  float qB = max(breakH(uDisp1, uDisp2, p0, uL1) / (0.5 * uHs + 0.3), 0.0);   /* height of the large wave */
  float lip = uBreak * (0.25 * uHsW + 0.2) * BRK_GAIN * mB * breakPhi(qB);

  vec3 P = vec3(p0.x + d.x + nB.x * lip, d.y - 0.25 * lip * qB, p0.y + d.z + nB.y * lip);
  /* row — the depth of the row itself: right under the camera the way along the ray grows without an end to the sides, and by it the near water was taken for the far one and lifted up to the camera */
  float along = dot(away, uFanF), row = along > 0.0 ? fan.along / uGrid.y : 0.0, deep = row > 0.0 ? row * length(away) / along : 0.0, lift = uFarWave.y * smoothstep(0.1, 0.3, row / uFarWave.x) * smoothstep(0.5, 1.0, length(away) / uFarWave.x);
  if (lift > 0.0) P.y = mix(P.y, farTop(p0, deep, keep, aPos.y > 1.0 - 0.5 / uGrid.y), lift);
  /* The floor height — at the nodes, not in every pixel: in the pixel it is only the initial estimate of the ray path to the floor
     (three steps over the exact height refine it) and the threshold of surf foam, and the floor of every sea lies deeper than 1 m under the water. */
  oPlace = vec4(P, uBottom > 0.5 ? floorHc(P.xz, 0.0) : 0.0);
  oRest = vec4(p0, nB * lip);

  /* Without a floor nothing is looked for along the rays: only the slopes are left, for a host with objects */
  oDown = vec4(0.0);
#if !NODE_SLOPES
  if (uBottom < 0.5) return;
#endif
  /* The slope of the waves that the cell of the mesh shows */
  vec2 g = textureLod(uWaves, vec3(p0 / uL1, 0.0), lod1).xy + textureLod(uWaves, vec3(uv2, 1.0), lod2).xy + textureLod(uWaves, vec3(uv3, 2.0), lod3).xy;
  vec3 I = normalize(P - uCam), N = normalize(vec3(-g.x, 1.0, -g.y));
  bool below = dot(I, N) > 0.0;                                     /* the back of the wave: seen from the water or, over the crest, not at all */
  float lm = clamp(log2(max(s * uLostK, 1e-4) / 0.05), 0.0, 15.0);
  int li = int(lm);
  float sig = sqrt(0.5 * (uRipR + mix(uLostVar[li], uLostVar[min(li + 1, 15)], lm - float(li))));   /* slope spread on each axis that the node does not show */
#if NODE_SLOPES
  oSlope = vec4(below ? -N.xz : N.xz, sig, s);
  if (uBottom < 0.5) return;
#endif
  /* From the water the floor is seen directly, not through the surface */
  if (below && uCam.y <= P.y){ oDown.z = -1.0; return; }

  /* The ray through the surface. On the top of a crest the normal turns away from the camera; it is bent back, as in water.frag: the pixels between a node before the crest and one behind it look for the floor too */
  float c = -dot(I, N), low = max(0.35 * abs(I.y), 0.02), dist = distance(P, uCam);
  if (c < low){ N = normalize(N - I * (low - c)); c = -dot(I, N); }
  vec3 T = refract(I, N, 0.75), R = reflect(I, N);
  WaterHere w = waterAtFan(aPos);
  /* The way to the ground: first by its height under the node; over a map of heights two steps more by the height at the end of the ray, and the shortest of the ways found */
  float ty = max(-T.y, 0.1), way = max(P.y - oPlace.w, 0.0) / ty;
  if (uFloorMapH.w > 0.5){
    float len = way;
    for (int i = 0; i < 2; i++){ len = max(P.y - floorHc(P.xz + T.xz * len, s), 0.0) / ty; way = min(way, len); }
  }
  /* The mean Fresnel of a rough surface, as in water.frag; of it and of the smooth one — what shows more. The sky: also higher than the ray, where the facets look */
  float Fd = min(schlick(c), 0.02 + 0.98 * pow(1.0 - min(c, 1.0), 5.0 * exp(-2.69 * sig)) / (1.0 + 22.7 * sig * sqrt(sig)));
  vec3 sky = min(skyAt(R).rgb, skyAt(normalize(vec3(R.x, abs(R.y) + sig, R.z))).rgb);
  /* the haze of the air and of the spray before the water (applyHaze, common/lighting.glsl) */
  float hC = max(uCam.y - P.y, 0.1), e = exp(-dist * (uHaze + 0.005 * uMist * (1.0 - exp(-hC / 4.0)) * 4.0 / hC));
  if (uSprayOn > 0.5) e *= sprayLeft(uHeights, uCam, P, uHs);   /* and its flying plumes */
  vec3 all = Fd * sky + (1.0 - Fd) * w.body;
  float dense = pathDense(dist * uPixAng / sqrt(max(-I.y, 0.02)));
  if (dense > 0.0 && uSunB.g > 0.0) all += dense * glintHere(-I, N, 2.0 * sig * sig);
  /* all the light of the place, and how much of what is under the surface comes through */
  vec3 there = max(e * all + skyAt(vec3(I.x, 0.0, I.z)).rgb * (1.0 - e), vec3(1e-7)), loss = 0.5 * (w.up + w.low);
  float show = (1.0 - Fd) * (1.0 - w.hidden) * e;
  float q = log(clamp(show * uSeeMean.y / leastOver(dot(LUMA, there)), 1e-6, 1.0)), k = dot(LUMA, loss) / uSeeMean.x;
  float far = max(seenTo(uSeePattern, q, k, T.y), seenTo(uSeeTone, q, k, T.y));
  q = log(clamp(show * uTintMean.y / tintOver(dot(uTintBy, there)), 1e-6, 1.0)); k = dot(uTintBy, loss) / uTintMean.x;
  float shown = seenAt(way, max(far, seenTo(uSeeTint, q, k, T.y)));
#if NODES_LAMPS
  /* the lamps: on the floor where the ray meets its mean level, the relief is ~2 m high on the mean; with a map — in the brightest place of the ray between its highest and its lowest level. The light of the day fades with the depth, that of
     a lamp in the water does not */
  if (uLampN > 0){
    vec2 ends = max(P.y + uFloorDepth + uFloorDrop - 2.0 - min(vec2(uFloorMapH.x + uFloorMapH.y, uFloorMapH.x), uFloorMapH.z), 0.0) / ty;
    vec3 x = show * uFloorC / 1.7689 * lampsAlong(P, T, ends) * exp(-loss * way);
    float lit = smoothstep(1.0, 2.0, min(dot(LUMA, x) / (SEE_MIN * dot(LUMA, there)), dot(LUMA, toneCurve(there + x) - toneCurve(there)) / SEE_STEP));
    shown = max(shown, lit);
  }
#endif
  oDown = vec4(T.xz, shown, 0.0);
}
