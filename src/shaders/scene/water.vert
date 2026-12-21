layout(location = 0) in vec2 aPos;          /* (u, v) in [0,1]: azimuth and angle below the horizon in camera coordinates */
uniform mat4 uVP;
uniform float uL1, uL2, uJT, uBreak, uHs;   /* uJT — threshold of foam birth by the Jacobian (by the wind); uWindAng, uBottom — in SCENE */
uniform float uTexN;                         /* side of the FFT textures (N) */
uniform float uYaw0, uPhi, uPsiLo, uPsiHi, uHm;
uniform vec2 uEyeXZ, uGrid;                  /* fan vertex in the xz plane, slightly behind the camera; (RAD_COLS, RAD_ROWS) */
uniform sampler2D uDisp1, uDisp2;
uniform sampler2D uJac;                      /* components of the smoothed Jacobian (A, B, C) on a coarse cascade tile */
out vec3 vWorld;
out vec2 vRest;
out vec2 vLip;                               /* horizontal shift of the lip, m */
out float vLipW;                             /* stretching by the lip: 0 — none, 1 — strong; the foam pattern is taken without the shift by this share */
out float vLipK;                             /* multiplier of the lip limit (no folds), for finding the rest point in water.frag */
out float vBreak;
out float vFloorY;                           /* height of the floor under the vertex, m (if the floor is on) */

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

/* Lip shift (x) and wave displacement along the wave direction (y) at rest point p, with ordinary samples from levels
   lod1, lod2: to estimate the lip stretching from neighbouring points. */
vec2 lipAlong(vec2 p, float lod1, float lod2, vec2 wd){
  vec3 d = textureLod(uDisp1, p / uL1, lod1).xyz + textureLod(uDisp2, p / uL2, lod2).xyz;
  float b = lipMask(uJac, p / uL1, lod1, uJT);
  float hp = clamp(d.y / (0.5 * uHs + 0.3), 0.0, 1.5);
  return vec2(uBreak * b * hp * hp * (0.25 * uHs + 0.2), dot(d.xz, wd));
}

void main(){
  float az  = uYaw0 + (aPos.x - 0.5) * 2.0 * uPhi;
  float psi = mix(uPsiHi, uPsiLo, aPos.y);                          /* v = 0 — near edge, v = 1 — far edge */
  float sp = sin(psi), cp = cos(psi);
  float r = uHm * cp / max(sp, 1e-4);                               /* distance from the point under the camera */
  vec2 p0 = uEyeXZ + r * vec2(cos(az), sin(az));
  float st = r * 2.0 * uPhi / uGrid.x;                              /* cell side along the arc */
  float sr = uHm * (uPsiHi - uPsiLo) / uGrid.y / max(sp * sp, 1e-6); /* cell side along the ray */
  float s = max(st, sr);                                            /* sample step — by the larger side */
  float lod1 = log2(max(s / (uL1 / 256.0), 1.0));
  float lod2 = log2(max(s / (uL2 / 256.0), 1.0));
  vec4 d1 = textureLod(uDisp1, p0 / uL1, lod1), d2 = textureLod(uDisp2, p0 / uL2, lod2);
  /* near the camera (lod1 < 1) the coarse cascade — bilinear with weights in float (see bilinFetch), by lod1 = 1 — an ordinary sample */
  if (lod1 < 1.0) d1 = mix(bilinFetch(uDisp1, p0 / uL1), d1, smoothstep(0.5, 1.0, lod1));
  /* near the camera (lod2 < 1) the fine cascade — through the B-spline, by lod2 = 1 we pass smoothly to an ordinary sample */
  if (lod2 < 1.0) d2 = mix(bspline(uDisp2, p0 / uL2), d2, smoothstep(0.5, 1.0, lod2));
  vec3 d = d1.xyz + d2.xyz;

  /* Breaking (whitecap): where the crest collapses harder than the foam birth threshold (the same uJT as in foam.frag,
     a soft ramp), the top moves forward along the wave. The shift ~ the square of the height above mean level:
     only the top moves, the slope overhangs. */
  /* the fine cascade in jacTex — with LODJ: ripples do not break the crest; one level coarser and a B-spline near the camera
     (common/lipmask.glsl) */
  float b = lipMask(uJac, p0 / uL1, lod1, uJT);
  float hp = clamp(d.y / (0.5 * uHs + 0.3), 0.0, 1.5);
  float lip = uBreak * b * hp * hp * (0.25 * uHs + 0.2);
  vec2 wd = vec2(cos(uWindAng), sin(uWindAng));

  /* Stretching by the lip along the wave: by how much the lip stretches (or compresses) the surface
     beyond the wave displacement, from neighbouring points one cell apart. It is computed at the vertices and interpolated
     smoothly: from derivatives in the fragment it would be constant within a triangle and break at the edges.
     The compression is limited to a share of 0.3: a stronger lip would fold the grid — a row of vertices would pass
     over its neighbour, triangles would turn inside out or stand edge-on, and a dark
     jagged band would run at the crest. The lip at this vertex shrinks by lipK times; the overhang becomes a steep wall. */
  vLipW = 0.0;
  float lipK = 1.0;
  if (uBreak > 0.0){
    float e = max(s, 0.3);
    vec2 fA = lipAlong(p0 + wd * e, lod1, lod2, wd), fB = lipAlong(p0 - wd * e, lod1, lod2, wd);
    float base = 1.0 + (fA.y - fB.y) / (2.0 * e);
    float dl = (fA.x - fB.x) / (2.0 * e);
    float dmin = -0.7 * max(base, 0.05);
    if (dl < dmin) lipK = dmin / dl;
    /* Across the wind (along the crest) the lip may exceed the lower of its two neighbours by at most 0.5 m per metre:
       without it the mask switched between neighbouring vertices along the crest, their lips differed by metres and the
       lip ribbon came out as teeth and folds one triangle wide. The limit only lowers the lip at a tooth. */
    if (lip * lipK > 0.0){
      vec2 wp = vec2(-wd.y, wd.x);
      float lC = lipAlong(p0 + wp * e, lod1, lod2, wd).x, lD = lipAlong(p0 - wp * e, lod1, lod2, wd).x;
      float lipMax = min(lC, lD) + 0.5 * e;
      if (lip * lipK > lipMax) lipK *= max(lipMax, 0.0) / (lip * lipK);
    }
    float sig = (base + lipK * dl) / max(base, 0.05);
    vLipW = smoothstep(0.1, 0.5, abs(log(max(sig, 0.05))));
  }
  lip *= lipK;

  vWorld = vec3(p0.x + d.x + wd.x * lip, d.y - 0.25 * lip * hp, p0.y + d.z + wd.y * lip);
  vRest = p0;
  vLip = wd * lip;
  vLipK = lipK;
  vBreak = uBreak * b;
  /* The floor height — at the vertices, not in every pixel: in the fragment it is only the initial estimate of the ray path to the floor
     (three steps over the exact height refine it) and the threshold of surf foam, and the floor of every sea lies deeper than 1 m under the water. */
  vFloorY = (uBottom > 0.5) ? floorHc(vWorld.xz, 0.0) : 0.0;
  gl_Position = uVP * vec4(vWorld, 1.0);
}
