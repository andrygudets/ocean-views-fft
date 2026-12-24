/* Along each view ray under water, at half the frame size: how much more or less light of the direct beam there is than on the mean (shafts of light
   from the waves, scene/sunmap.frag) and how much plankton. The ray goes to the flat surface, to the floor or to the range of sight:
   the values are smooth, the exact distance is taken by the passes that read them (common/underwater.glsl).
   With the lamps of a host that stand over the water: their shafts too, by the same map and at the same steps, but as light that is laid over the frame (scene/shaftcomp.frag). */
uniform vec3 uF, uR, uU, uCam;
uniform sampler2D uSunT;
uniform vec4 uSunWin;
uniform float uRays, uRange;   /* slider «Shafts of light»; range of sight, m */
in vec2 vUV;
layout(location = 0) out vec4 frag;
/* 1 — with the shafts of the lamps; the chunks common/bend.glsl and common/lamps.glsl then stand right here (js/scene/programs.js) */
#define SHAFT_LAMPS 0
#if SHAFT_LAMPS
uniform sampler2D uLampT;     /* the map of scene/sunmap.frag around the eye */
uniform vec4 uLampWin;
layout(location = 1) out vec4 fragL;   /* light of the shafts; the way, m, on which half of the light of the lamps is gathered */
#endif
const int STEPS = 16;
const float SHAFT_GAIN = 4.0;    /* a ray crosses many shafts, and their sum differs from the mean by ~5 %: amplified to what the eye notices (by eye) */
const float SHAFT_FAR = 45.0;   /* farther the shafts merge into even light, m */
/* Light that the waves bring to a place in the water, to the mean: map T of the window win, its mean m0; x — where the beam enters flat water, De — depth for the map, D — depth of the place, way — the way of the
   beam in the water, move — how far x moves over half a step, b — scattering, t — distance from the eye, m */
float waveFocus(sampler2D T, vec4 win, vec4 m0, vec2 x, float De, float D, float way, float move, float b, float t){
  vec2 q = (x - win.xy) / win.z, qa = abs(q);
  float lod = log2(max(move / (2.0 * win.z * win.w), 1.0)), l = clamp(log(max(De, 1.5) / 1.5) / 1.0986, 0.0, 3.0);
  vec4 m = textureLod(T, q * 0.5 + 0.5, lod) / m0, w = max(1.0 - abs(vec4(0.0, 1.0, 2.0, 3.0) - l), 0.0);
  float fade = min(D / 1.5, 1.0) * exp(-0.3 * b * way) * (1.0 - smoothstep(0.8, 1.0, max(qa.x, qa.y))) * (1.0 - smoothstep(0.6, 1.0, t / SHAFT_FAR));
  return max(1.0 + (dot(m, w) - 1.0) * fade * uRays, 0.0);
}
void main(){
  vec3 d = normalize(uF + uR * vUV.x + uU * vUV.y);
  frag = vec4(1.0);
#if SHAFT_LAMPS
  fragL = vec4(0.0);
#endif
  if (!rayStartsUnder(d)) return;
  float tE = uRange, mu = -uSunTr.y;
  if (d.y > 0.0) tE = min(tE, uCamDepth / max(d.y, 1e-4));
  else if (uBottom > 0.5) tE = min(tE, max(uFloorDepth + uFloorDrop - uCamDepth, 0.1) / max(-d.y, 1e-3));
  float tM = min(tE, SHAFT_FAR), c = waterCt(0.5).g, k = c * (1.0 - d.y / mu), b = beamB().g;
  float jit = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
  vec2 r0 = uSunTr.xz / mu, lat = d.xz + d.y * r0;       /* the beam a ray point lies on moves by lat per metre of the ray */
  bool rays = uRays > 0.0 && uSun.y > 0.0, plk = uPlkQ.z > 0.5 && uPlkQ.x > 0.0;
  vec4 mean = max(textureLod(uSunT, vec2(0.5), 8.0), vec4(0.02));
  float sC = 0.0, sW = 0.0, sP = 0.0, sQ = 0.0;
#if SHAFT_LAMPS
  vec4 meanL = max(textureLod(uLampT, vec2(0.5), 8.0), vec4(0.02));
  vec3 cL = waterCt(0.5), bL = beamB(), lW[8];   /* sums for each lamp: its light; the same with all channels together, for a lamp may have no green, even and by the waves; for each step: light of all the lamps */
  float lS[8], lC[8], lG[STEPS];
  for (int j = 0; j < uLampN; j++){ lW[j] = vec3(0.0); lS[j] = lC[j] = 0.0; }
#endif
  for (int i = 0; i < STEPS; i++){
    float u = (float(i) + jit) / float(STEPS), t = tM * u * u, dt = 2.0 * tM * u / float(STEPS), C = 1.0;
    vec3 p = uCam + d * t;
    float D = max(uCamDepth - d.y * t, 0.0);
    if (rays) C = waveFocus(uSunT, uSunWin, mean, p.xz - D * r0, D, D, D / mu, 0.5 * dt * length(lat), b, t);
    float w = dt * exp(-k * t);
    sC += w * C; sW += w;
#if SHAFT_LAMPS
    lG[i] = 0.0;
    for (int j = 0; j < uLampN; j++){
      /* the beam of a lamp is broken at flat water: x — its horizontal way in the air, ci, ct — its cosines in the air and in the water */
      vec2 v = p.xz - uLampP[j].xz;
      float A = max(-uLampC[j].a, 0.01), z = max(D, 0.01), L = length(v), x = bendAir(L, A, z), ci = A / sqrt(x * x + A * A), ct = sqrt(1.0 - 0.5625 * (1.0 - ci * ci)), r = ci / ct;
      /* The bundle spreads: from the surface to the depth wide times along the beam's own plane and 1 / s times across it; x / L has a limit under the lamp. The map is of parallel light that comes from above: the
         spread makes the depth for it less, the tilt of the beam more, for the waves turn it by 1 − 0.75·ci/ct and not by 0.25 */
      float wide = 1.0 + 0.75 * z / A * r * r * r, s = L > 0.01 ? x / L : 1.0 / (1.0 + 0.75 * z / A), way = z / ct, far;
      vec2 u = v / max(L, 1e-4), go = vec2((dot(d.xz, u) + d.y * sqrt(1.0 - ct * ct) / ct) / wide, (d.x * u.y - d.z * u.x) * s);   /* the entry moves so per metre of the ray */
      float CL = waveFocus(uLampT, uLampWin, meanL, uLampP[j].xz + v * s, z * sqrt(s / wide) * (1.0 - 0.75 * r) / (0.25 * ct), D, way, 0.5 * dt * length(go), b, t);
      vec3 l, E = lampRayBy(j, p, max(D, 1e-3), x, l, far), wL = dt * exp(-cL * t) * bL * beamPhase(d, -l, bL.g * (t + way)) * E;   /* without the window of the range: that is for a matte surface */
      float wS = dot(wL, vec3(1.0));
      lW[j] += wL; lS[j] += wS; lC[j] += wS * CL; lG[i] += wS;
    }
#endif
    if (plk && (i & 1) == 0){   /* clouds of plankton lie in thin layers; every second step is enough for them */
      float v = 2.0 * dt * exp(-c * t), P = plkField(p.xz - uPlkSway, D, 0.1 * t);   /* the waves carry the clouds to and fro as they do the particles */
      P *= mix(1.0, 0.3 + 1.4 * vnoise3(vec3((p.xz - uPlkSway - uPlkSlow) / 13.0, (p.y + 60.0) / 1.7)), min(uPlkQ.x, 1.0));
      sP += v * P; sQ += v;
    }
  }
  float rest = max(pathInt(vec3(k), tE).g - pathInt(vec3(k), tM).g, 0.0);
  frag.r = clamp(1.0 + ((sC + rest) / max(sW + rest, 1e-5) - 1.0) * SHAFT_GAIN, 0.0, 3.0);
  if (plk){
    float restP = max(pathInt(vec3(c), tE).g - pathInt(vec3(c), tM).g, 0.0);
    frag.g = (sP + restP) / max(sQ + restP, 1e-5);
  }
#if SHAFT_LAMPS
  /* Only what the waves have gathered above the mean: all the scattered light would be an even glow around the lamp. On a flat sea there is nothing */
  vec3 sum = vec3(0.0);
  for (int j = 0; j < uLampN; j++){
    float r = clamp(1.0 + (lC[j] / max(lS[j], 1e-20) - 1.0) * SHAFT_GAIN, 0.0, 3.0);
    float only = max(r - 1.0, 0.0);
    sum += lW[j] * only;
  }
  float whole = 0.0, got = 0.0, n = float(STEPS);
  for (int i = 0; i < STEPS; i++) whole += lG[i];
  for (int i = 0; i < STEPS; i++){
    if (lG[i] > 0.0 && got + lG[i] >= 0.5 * whole){ n = float(i) + (0.5 * whole - got) / lG[i]; break; }
    got += lG[i];
  }
  n /= float(STEPS);
  fragL = vec4(sum * uScatK * min(uRays, 1.0), tM * n * n);
#endif
}
