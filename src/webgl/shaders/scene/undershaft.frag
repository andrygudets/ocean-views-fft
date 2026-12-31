/* Along each view ray under water, at a third of the width and height of the frame: how much more or less light of the direct beam there is than on the mean (shafts of light
   from the waves, scene/sunmap.frag) and how much plankton. The ray goes to the flat surface, to the floor or to the range of sight:
   the values are smooth, the exact distance is taken by the passes that read them (common/underwater.glsl).
   With the lamps of a host: how the water that they light glows, as light that is laid over the frame (scene/shaftcomp.frag). */
uniform vec3 uF, uR, uU, uCam;
uniform sampler2D uSunT;
uniform vec4 uSunWin;
uniform float uRays, uRange;   /* slider «Shafts of light»; range of sight, m */
in vec2 vUV;
layout(location = 0) out vec4 frag;
/* 1 — with the glow of the water around the lamps; the chunks common/bend.glsl and common/lamps.glsl then stand right here (webgl/scene/programs.js) */
#define SHAFT_LAMPS 0
#if SHAFT_LAMPS
uniform sampler2D uLampT;     /* the map of scene/sunmap.frag around the eye */
uniform vec4 uLampWin;
layout(location = 1) out vec4 fragL;   /* light of the glow; the way, m, on which half of it is gathered */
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
#if SHAFT_LAMPS
/* The water that a lamp lights glows: along the ray, every place scatters to the eye a part of the light that comes to it. Nothing is drawn around the lamp itself, and rays are only what the waves gather of a lamp over them */
const int LAMP_STEPS = 12;
const float LAMP_LENS = 0.15;    /* size of a lantern, m: a ray that passes nearer to a lamp in the water gets the light of one that passes so near, or a single pixel would flash */
/* Light that was scattered goes on and is scattered again, and the sum counts it anew at every such place: so it is divided by 1 + LAMP_AGAIN·b·way. Fitted to a Monte Carlo of a point lamp in even water, Henyey — Greenstein
   0.924, a, b_p and b_w of the Caribbean and of Surin, 5 and 15 m from the eye, 5°–60° off the lamp: green and blue within a factor of 1.4, without it up to 4 times too bright. Red is right at 5 m and about half at 15 m:
   uKdT takes more of it than the way of a beam does */
const float LAMP_AGAIN = 0.4;
/* Light of lamp j that the water along the ray d scatters to the eye, up to tE metres of the way. mean — of the map uLampT; plk — there are clouds of plankton; mid — the way on which half of that light is gathered, m.
   The steps are even in the angle at the point Q where the ray passes nearest to the lamp, or, under a lamp over the water, to the place on the surface below it: the light grows there as 1/r². The square puts more of them
   on the side of the eye, where the light comes toward it and the particles scatter the most. Between the steps the light is a straight line, so that the jitter of the steps does not show as grain */
vec3 lampGlow(int j, vec3 d, float tE, float jit, vec4 mean, bool plk, out float mid){
  bool wet = uLampC[j].a > 0.0, waves = !wet && uRays > 0.0;
  vec3 c = waterCt(0.5), Q = (wet ? uLampP[j].xyz : vec3(uLampP[j].x, uCam.y + uCamDepth, uLampP[j].z)) - uCam, sum = vec3(0.0);
  float b = beamB().g, t0 = dot(Q, d), h = max(length(Q - d * t0), LAMP_LENS), a0 = atan(-t0 / h), a1 = atan((tE - t0) / h), sS = 0.0, sC = 0.0, got[LAMP_STEPS];
  for (int i = 0; i < LAMP_STEPS; i++){
    float u = (float(i) + jit) / float(LAMP_STEPS), s = h * tan(a0 + (a1 - a0) * u * u), t = max(t0 + s, 0.0), r2 = h * h + s * s, dt = 2.0 * u * (a1 - a0) * r2 / (h * float(LAMP_STEPS));
    vec3 p = uCam + d * t, l, E;
    float D = max(uCamDepth - d.y * t, 1e-3), C = 1.0, way;   /* way — of the light in the water */
    if (wet){
      vec3 v = uLampP[j].xyz - p;
      E = lampRayBy(j, p, D, 0.0, l, way) * min(max(dot(v, v), 1e-4) / r2, 1.0);
      l = d * (-s / sqrt(r2));   /* only the angle to the ray counts below */
    } else {
      /* the beam of a lamp is broken at flat water: x — its horizontal way in the air, ci, ct — its cosines in the air and in the water */
      vec2 v = p.xz - uLampP[j].xz;
      float A = max(-uLampC[j].a, 0.01), z = max(D, 0.01), L = length(v), x = bendAir(L, A, z), ci = A / sqrt(x * x + A * A), ct = sqrt(1.0 - 0.5625 * (1.0 - ci * ci)), far;
      E = lampRayBy(j, p, D, x, l, far);
      way = z / ct;
      if (waves){
        /* The bundle spreads: from the surface to the depth wide times along the beam's own plane and 1 / k times across it; x / L has a limit under the lamp. The map is of parallel light that comes from above: the
           spread makes the depth for it less, the tilt of the beam more, for the waves turn it by 1 − 0.75·ci/ct and not by 0.25 */
        float r = ci / ct, wide = 1.0 + 0.75 * z / A * r * r * r, k = L > 0.01 ? x / L : 1.0 / (1.0 + 0.75 * z / A);
        vec2 e = v / max(L, 1e-4), go = vec2((dot(d.xz, e) + d.y * sqrt(1.0 - ct * ct) / ct) / wide, (d.x * e.y - d.z * e.x) * k);   /* the entry moves so per metre of the ray */
        C = waveFocus(uLampT, uLampWin, mean, uLampP[j].xz + v * k, z * sqrt(k / wide) * (1.0 - 0.75 * r) / (0.25 * ct), D, way, 0.5 * dt * length(go), b, t);
      }
    }
    /* the density of the clouds, as in the sum of main: change them together */
    if (plk) gPlk = plkField(p.xz - uPlkSway, D, 0.1 * t) * mix(1.0, 0.3 + 1.4 * mistNoise(vec3((p.xz - uPlkSway - uPlkSlow) / 13.0, (p.y + 60.0) / 1.7)), min(uPlkQ.x, 1.0));
    float tau = b * (t + way);
    vec3 w = dt * exp(-c * t) * beamB() * beamPhase(d, -l, tau) / (1.0 + LAMP_AGAIN * tau) * E;   /* without the window of the range: that is for a matte surface */
    got[i] = dot(w, vec3(1.0));   /* all the colours together: a lamp may have no green */
    float part = i == 0 ? 0.5 + 0.5 * jit : i == LAMP_STEPS - 1 ? 1.5 - jit : 1.0;   /* the ends of the ray belong to the first and to the last step */
    sum += w * part; sS += got[i] * part; sC += got[i] * part * C;
  }
  gPlk = 1.0;
  float n = 0.0, g = 0.0, last = 0.0;
  for (int i = 0; i <= LAMP_STEPS; i++){   /* from step to step, first from the eye and at last to the end of the ray */
    float next = got[min(i, LAMP_STEPS - 1)], wide = i == 0 ? jit : i == LAMP_STEPS ? 1.0 - jit : 1.0, q = 0.5 * (last + next) * wide;
    if (q > 0.0 && g + q >= 0.5 * sS){ n += wide * (0.5 * sS - g) / q; break; }
    g += q; n += wide; last = next;
  }
  n /= float(LAMP_STEPS);
  mid = max(t0 + h * tan(a0 + (a1 - a0) * n * n), 0.0);
  /* the waves only shift the light: with the slider of the shafts at −1, and on a flat sea, the even part stays */
  float r = waves ? clamp(1.0 + (sC / max(sS, 1e-20) - 1.0) * SHAFT_GAIN, 0.0, 3.0) : 1.0;
  return sum * max(1.0 + (r - 1.0) * min(uRays, 1.0), 0.0);
}
#endif
/* The clouds of plankton along the ray: their mean density from the eye to each of the three distances MURK (common/underwater.glsl), weighed by what comes through the water. Neither the floor nor the surface ends the ray here: what stands in it takes the
   mean up to its own distance, or the water behind a rock would colour the rock, and by an edge that goes with the eye */
vec3 murkOn(vec3 d, float jit){
  float c = waterCt(0.5).g, a = 0.0, sP = 0.0, sQ = 0.0;
  vec3 o = vec3(1.0);
  for (int k = 0; k < 3; k++){
    float dt = (MURK[k] - a) / 4.0;
    for (int i = 0; i < 4; i++){
      float t = a + (float(i) + jit) * dt, v = dt * exp(-c * t);
      vec3 p = uCam + d * t;
      float P = plkField(p.xz - uPlkSway, max(uCamDepth - d.y * t, 0.0), 0.1 * t);   /* the waves carry the clouds to and fro as they do the particles */
      P *= mix(1.0, 0.3 + 1.4 * mistNoise(vec3((p.xz - uPlkSway - uPlkSlow) / 13.0, (p.y + 60.0) / 1.7)), min(uPlkQ.x, 1.0));
      sP += v * P; sQ += v;
    }
    o[k] = sP / max(sQ, 1e-6); a = MURK[k];
  }
  return o;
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
  else if (uBottom > 0.5) tE = min(tE, max(uFloorHere - uCamDepth, 0.1) / max(-d.y, 1e-3));
  float tM = min(tE, SHAFT_FAR), c = waterCt(0.5).g, k = c * (1.0 - d.y / mu), b = beamB().g;
  float jit = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
  vec2 r0 = uSunTr.xz / mu, lat = d.xz + d.y * r0;       /* the beam a ray point lies on moves by lat per metre of the ray */
  bool rays = uRays > 0.0 && uSun.y > 0.0, plk = uPlkQ.z > 0.5 && uPlkQ.x > 0.0;
  vec4 mean = max(textureLod(uSunT, vec2(0.5), 8.0), vec4(0.02));
  float sC = 0.0, sW = 0.0;
  for (int i = 0; i < STEPS; i++){
    float u = (float(i) + jit) / float(STEPS), t = tM * u * u, dt = 2.0 * tM * u / float(STEPS), C = 1.0;
    vec3 p = uCam + d * t;
    float D = max(uCamDepth - d.y * t, 0.0);
    if (rays) C = waveFocus(uSunT, uSunWin, mean, p.xz - D * r0, D, D, D / mu, 0.5 * dt * length(lat), b, t);
    float w = dt * exp(-k * t);
    sC += w * C; sW += w;
  }
  float rest = max(pathInt(vec3(k), tE).g - pathInt(vec3(k), tM).g, 0.0);
  frag.r = clamp(1.0 + ((sC + rest) / max(sW + rest, 1e-5) - 1.0) * SHAFT_GAIN, 0.0, 3.0);
  if (plk) frag.gba = murkOn(d, jit);
#if SHAFT_LAMPS
  vec4 meanL = uRays > 0.0 ? max(textureLod(uLampT, vec2(0.5), 8.0), vec4(0.02)) : vec4(1.0);
  vec3 sum = vec3(0.0);
  float whole = 0.0, way = 0.0;   /* of several lamps the way is the mean by their light */
  for (int j = 0; j < uLampN; j++){
    float mid;
    vec3 L = lampGlow(j, d, tE, jit, meanL, plk, mid);
    float w = dot(L, vec3(1.0));
    sum += L; whole += w; way += w * mid;
  }
  fragL = vec4(sum * uScatK, way / max(whole, 1e-20));
#endif
}
