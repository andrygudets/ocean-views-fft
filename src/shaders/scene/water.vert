layout(location = 0) in vec2 aPos;          /* (u, v) in [0,1]: azimuth and angle below the horizon in camera coordinates */
uniform mat4 uVP;
uniform float uL1, uJT, uBreak, uHs;   /* uJT — threshold of foam birth by the Jacobian (by the wind); uWindAng, uBottom — in SCENE */
uniform float uTexN;                         /* side of the FFT textures (N) */
uniform float uYaw0, uPhi, uPsiLo, uPsiHi, uHm;
uniform vec2 uEyeXZ, uGrid;                  /* fan vertex in the xz plane, slightly behind the camera; (RAD_COLS, RAD_ROWS) */
uniform sampler2D uDisp1, uDisp2, uDisp3;
uniform sampler2D uJac;                      /* components of the smoothed Jacobian (A, B, C) on a coarse cascade tile */
uniform sampler2D uBreakM;                   /* breaking mask with mip levels (simulation/breakmask.frag) */
out vec3 vWorld;
out vec2 vRest;
out vec2 vLip;                               /* horizontal shift of the lip, m */
out float vBreak;
out float vFloorY;                           /* height of the floor under the vertex, m (if the floor is on) */
/* What is worth looking for under the water is known here, at the vertices, and not anew in every pixel: a cell is ~23 × 4 pixels, and depth, angle and light change
   slowly over it. vSee — share of the picture of the floor that comes to the eye, from above; vObj — above 0 there may be an object of the host near the refracted ray */
out float vSee, vObj;
uniform vec3 uCam, uSeeC, uSeeD;             /* attenuation of the clearest water of the frame, 1/m: of the picture, along the ray; of the light on its way down, by depth */
uniform float uPixAng;
uniform float uObjOn;
uniform highp sampler2D uShaft;              /* picture of the objects with mip levels, while uObjOn is 1 (scene/objpack.frag) */
const float SEE_MIN = 0.01;                  /* same as in water.frag */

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

  vWorld = vec3(p0.x + d.x + nB.x * lip, d.y - 0.25 * lip * qB, p0.y + d.z + nB.y * lip);
  vRest = p0;
  vLip = nB * lip;
  vBreak = uBreak * mB;
  /* The floor height — at the vertices, not in every pixel: in the fragment it is only the initial estimate of the ray path to the floor
     (three steps over the exact height refine it) and the threshold of surf foam, and the floor of every sea lies deeper than 1 m under the water. */
  vFloorY = (uBottom > 0.5) ? floorHc(vWorld.xz, 0.0) : 0.0;
  gl_Position = uVP * vec4(vWorld, 1.0);

  vSee = 0.0; vObj = 0.0;
  if (uBottom < 0.5 && uObjOn < 0.5) return;
  vec3 v = uCam - vWorld;
  float dist = max(length(v), 0.01), c0 = min(abs(v.y) / dist, 1.0), sT = 0.75 * sqrt(1.0 - c0 * c0), cT = sqrt(1.0 - sT * sT), len = 1e4;
  if (uBottom > 0.5){
    /* margins for the slopes the vertices do not have: the ray goes steeper and reflects less than on flat water */
    float h = max(vWorld.y - vFloorY, 0.0), cR = 1.0 - min(c0 + 0.3, 1.0);
    vec3 e = exp(-h * (uSeeC / min(cT + 0.1, 1.0) + uSeeD));
    vSee = max(e.r, max(e.g, e.b)) * (1.0 - cR * cR * cR * cR * cR);
    len = h / cT;
  }
  if (uObjOn > 0.5){
    vec3 k = uSeeC + uSeeD * cT;
    len = min(len, -log(SEE_MIN) / min(k.r, min(k.g, k.b)));
    vec4 a = gl_Position, b = uVP * vec4(vWorld + vec3(-v.xz / max(length(v.xz), 1e-3) * sT, -cT).xzy * len, 1.0);
    if (a.w < 0.2 || b.w < 0.2) vObj = 1.0;
    else {
      /* one texel of a coarse level over the whole way of the ray, its turn by the waves and the cell of the mesh */
      vec2 n = vec2(textureSize(uShaft, 0)), qa = 0.5 + 0.5 * a.xy / a.w, qb = 0.5 + 0.5 * b.xy / b.w;
      float rad = 0.5 * length((qb - qa) * n) + (0.3 * len + max(st, sr * c0)) / (dist * 2.0 * uPixAng) + 1.0;
      vObj = abs(textureLod(uShaft, 0.5 * (qa + qb), log2(2.0 * rad)).a) > 0.0 ? 1.0 : 0.0;
    }
  }
}
