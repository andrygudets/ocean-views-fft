/* Map of the nodes of the water mesh (js/scene/radial.js), counted once per frame right after the camera is known; whoever needs the water of this frame reads it: the mesh itself
   (scene/water.vert) and the search for what is seen through the water and in it. A texel is a vertex (column, row). Besides its place on the wave a node holds the two rays the camera's ray
   splits into there. The ripples are not in it: they are finer than its cells. */
uniform float uL1, uJT, uBreak, uHs;   /* uJT — threshold of foam birth by the Jacobian (by the wind); uWindAng, uBottom — in SCENE */
uniform float uTexN;                         /* side of the FFT textures (N) */
uniform sampler2D uDisp1, uDisp2, uDisp3;
uniform sampler2D uNrm1, uNrm2, uNrm3;       /* slopes of the waves */
uniform sampler2D uJac;                      /* components of the smoothed Jacobian (A, B, C) on a coarse cascade tile */
uniform sampler2D uBreakM;                   /* breaking mask with mip levels (simulation/breakmask.frag) */
uniform vec3 uCam;
layout(location = 0) out vec4 oPlace;        /* xyz — place, local coordinates; w — height of the floor under it, m (if the floor is on) */
layout(location = 1) out vec4 oRest;         /* xy — rest point; zw — horizontal shift of the lip, m */
layout(location = 2) out vec4 oDown;         /* refracted ray: xz of its direction; how noticeable the floor is, by its colour against the water (from above); metres along it until a white object is less noticeable than SEE_MIN, negative — not seen at all;
                                                 AIR_FAR — the ray goes in the air */
#if NODE_SLOPES
layout(location = 3) out vec4 oSlope;        /* xz of the normal toward the camera's side; spread of the slopes the node does not show, on an axis; how long the cell is, m */
#endif
/* The refracted ray goes on through the surface, the reflected one stays on the side of the camera: this gives the signs of y.
   Noticeable: the light of the object that comes to the eye over all the light of the water there — the sky reflected in it and its own. Everything is taken from the light of the frame, so it holds
   at night too, and from the water of the place (scene/watermap.frag). The sun glitter and the glow of the plankton are left out. What is seen of a certain object — scene/objsee.frag */
uniform vec3 uWhiteW, uWhiteA, uFloorC;      /* brightness of a white matte object just under the surface, in the air; colour of the floor */
uniform float uRipR, uLostK, uLostVar[16];   /* slopes finer than the cell, as in water.frag */
const float SEE_MIN = 0.01;                  /* same as in water.vert, water.frag */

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
   Waves of the fine cascade at the Nyquist limit (~2 cells per wavelength) pulse in place under bilinear
   filtering instead of running; the B-spline suppresses them and gives a smooth surface. Fine detail
   stays in the normal map of the fragment shader. */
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

/* Metres until SEE_MIN is left of what is noticeable, a by colours, along a ray in the water with the vertical part y */
float seenFor(vec3 a, float y, WaterHere w){
  vec3 m = log(max(a, vec3(1e-6)) / SEE_MIN) / (0.5 * (w.up + w.low) + w.light * abs(y));
  return max(m.r, max(m.g, m.b));
}
float most(vec3 a){ return min(max(a.r, max(a.g, a.b)), 100.0); }
float schlick(float c){ float f = 1.0 - clamp(c, 0.0, 1.0); return 0.02 + 0.98 * f * f * f * f * f; }
const float AIR_FAR = 2e4;                   /* in the air nothing here is too far */

void main(){
  vec2 aPos = floor(gl_FragCoord.xy) / uGrid;                       /* (u, v) in [0,1]: azimuth and angle below the horizon in camera coordinates */
  float az  = uYaw0 + (aPos.x - 0.5) * 2.0 * uPhi;
  float psi = mix(uPsiHi, uPsiLo, aPos.y);                          /* v = 0 — near edge, v = 1 — far edge */
  float sp = sin(psi), cp = cos(psi);
  float r = uHm * cp / max(sp, 1e-4);                               /* distance from the point under the camera */
  vec2 p0 = uEyeXZ + r * vec2(cos(az), sin(az));
  float st = r * 2.0 * uPhi / uGrid.x;                              /* cell side along the arc */
  float sr = uHm * (uPsiHi - uPsiLo) / uGrid.y / max(sp * sp, 1e-6); /* cell side along the ray */
  float s = max(st, sr);                                            /* sample step — by the larger side */
  float lod1 = log2(max(s / (uL1 / 256.0), 1.0));
  float lod2 = log2(max(s / (TILE2_M / 256.0), 1.0)), lod3 = log2(max(s / (TILE3_M / 256.0), 1.0));
  vec2 uv2 = tile2(p0), uv3 = tile3(p0);
  vec4 d1 = textureLod(uDisp1, p0 / uL1, lod1), d2 = textureLod(uDisp2, uv2, lod2), d3 = textureLod(uDisp3, uv3, lod3);
  /* near the camera (lod1 < 1) the coarse cascade — bilinear with weights in float (see bilinFetch), by lod1 = 1 — an ordinary sample */
  if (lod1 < 1.0) d1 = mix(bilinFetch(uDisp1, p0 / uL1), d1, smoothstep(0.5, 1.0, lod1));
  /* near the camera (level < 1) the middle and the fine cascades — through the B-spline, by level 1 we pass smoothly to an ordinary sample */
  if (lod2 < 1.0) d2 = mix(bspline(uDisp2, uv2), d2, smoothstep(0.5, 1.0, lod2));
  if (lod3 < 1.0) d3 = mix(bspline(uDisp3, uv3), d3, smoothstep(0.5, 1.0, lod3));
  vec3 d = d1.xyz + d2.xyz + d3.xyz;

  /* Breaking: the front of a breaking wave leans forward along its own direction n, the top more than the slope
     (common/breakfield.glsl): smooth fields in world coordinates and the height of the large wave, so neighbouring
     vertices along a crest get close shifts and the shape does not depend on the mesh or the camera. */
  vec2 wd = vec2(cos(uWindAng), sin(uWindAng));
  vec2 nB = breakDir(uJac, p0 / uL1, wd);
  float mB = breakAmp(uBreakM, p0 / uL1);
  float qB = max(breakH(uDisp1, uDisp2, p0, uL1) / (0.5 * uHs + 0.3), 0.0);   /* height of the large wave */
  float lip = uBreak * (0.25 * uHsW + 0.2) * BRK_GAIN * mB * breakPhi(qB);

  vec3 P = vec3(p0.x + d.x + nB.x * lip, d.y - 0.25 * lip * qB, p0.y + d.z + nB.y * lip);
  /* The floor height — at the nodes, not in every pixel: in the pixel it is only the initial estimate of the ray path to the floor
     (three steps over the exact height refine it) and the threshold of surf foam, and the floor of every sea lies deeper than 1 m under the water. */
  oPlace = vec4(P, uBottom > 0.5 ? floorHc(P.xz, 0.0) : 0.0);
  oRest = vec4(p0, nB * lip);

  /* Rays: the slope of the waves that the cell of the mesh shows */
  vec2 g = textureLod(uNrm1, p0 / uL1, lod1).xy + textureLod(uNrm2, uv2, lod2).xy + textureLod(uNrm3, uv3, lod3).xy;
  vec3 I = normalize(P - uCam), N = normalize(vec3(-g.x, 1.0, -g.y));
  bool below = dot(I, N) > 0.0;                                     /* the camera sees this place from the water */
  if (below) N = -N;
  float c = -dot(I, N), n = below ? 1.33 : 0.75;
  vec3 T = refract(I, N, n);
  bool turned = dot(T, T) < 0.5;                                    /* total reflection: nothing goes through */
  float lm = clamp(log2(max(s * uLostK, 1e-4) / 0.05), 0.0, 15.0);
  int li = int(lm);
  float sig = sqrt(0.5 * (uRipR + mix(uLostVar[li], uLostVar[min(li + 1, 15)], lm - float(li))));   /* slope spread on each axis that the node does not show */
  vec3 R = reflect(I, N);
#if NODE_SLOPES
  oSlope = vec4(N.xz, sig, s);
#endif
  WaterHere w = waterAtFan(aPos);
  if (!below){
    /* The mean Fresnel of a rough surface, as in water.frag; of it and of the smooth one — what shows more. The sky: also higher than the ray, where the facets look */
    float F0 = schlick(c), F1 = 0.02 + 0.98 * pow(1.0 - min(c, 1.0), 5.0 * exp(-2.69 * sig)) / (1.0 + 22.7 * sig * sqrt(sig)), Fd = min(F0, F1), Fu = max(F0, F1);
    vec3 sky = min(skyAt(R).rgb, skyAt(normalize(vec3(R.x, abs(R.y) + sig, R.z))).rgb);
    /* the haze of the air and of the spray before the water (applyHaze, common/lighting.glsl) */
    float hC = max(uCam.y - P.y, 0.1), e = exp(-distance(P, uCam) * (1.7e-4 + 0.005 * uMist * (1.0 - exp(-hC / 4.0)) * 4.0 / hC));
    vec3 veil = skyAt(vec3(I.x, 0.0, I.z)).rgb * (1.0 - e), all = Fd * sky + (1.0 - Fd) * w.body, show = (1.0 - Fd) * (1.0 - w.hidden) * e / max(e * all + veil, vec3(1e-7));
    /* the floor: what it adds in place of the water that would be there */
    float deep = max(P.y - oPlace.w, 0.0);
    vec3 fl = uBottom > 0.5 ? show * abs(uFloorC * uWhiteW / 1.7689 - w.body) * exp(-(0.5 * (w.up + w.low) / max(-T.y, 0.1) + w.light) * deep) : vec3(0.0);
    oDown = vec4(T.xz, most(fl), seenFor(show * max(uWhiteW / 1.7689, w.body), T.y, w));
  } else {
    /* From the water: the sky through the surface and total reflection of the water; the water on the way to the surface hides both */
    float cA = turned ? 0.0 : abs(dot(T, N)), Fd = turned ? 1.0 : schlick(cA + 0.2), Fu = turned ? 1.0 : schlick(cA);
    vec3 body = 1.7689 * w.body, sky = turned ? body : 1.7689 * skyAt(T).rgb, e = exp(-0.5 * (w.up + w.low) * distance(P, uCam)), veil = body * (1.0 - e);
    vec3 a = (1.0 - Fd) * max(1.7689 * uWhiteA, sky) * e / max(((1.0 - Fd) * sky + Fd * body) * e + veil, vec3(1e-7));
    oDown = turned ? vec4(0.0, 0.0, 0.0, -1e3) : vec4(T.xz, most(a), AIR_FAR);
  }
}
