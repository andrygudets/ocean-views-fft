uniform vec3 uF, uR, uU, uCam;
/* the ray ends on the water, by the heights of the coarse and the middle cascade (uHeights): waves below 7 m do not matter for haze */
uniform float uHs, uJit, uWindSpd;      /* uJit — frame number for step jitter */
uniform float uRare;                    /* 1 — plumes are rare: most rays meet none (webgl/scene/render.js) */
in vec2 vUV;
out vec4 frag;

/* Spray fog: volumetric sea spray haze plumes, a ray from the camera at half resolution.
   The layer (sprayWay, common/spray.glsl), SPRAY_STEPS steps with jitter by pixel and frame.
   Output — premultiplied alpha (colour already after tone mapping, alpha = 1 - transmittance). */
const float G_HG = 0.6;                 /* Henyey — Greenstein: strong glow towards the sun */

/* haze density at point p above water of height h: sea spray haze plumes */
float fogDens(vec3 p, float h){
  float rho = plumeDens(p, h);
  if (!(rho > 0.0)) return 0.0;
  /* torn strands: volumetric noise of two levels, drifts along the wind */
  vec2 wd = vec2(cos(uWindAng), sin(uWindAng));
  vec3 q = (p + vec3(uOrg.x, 0.0, uOrg.y) - vec3(wd.x, 0.0, wd.y) * (0.6 * uWindSpd * uTime)) * 0.45;
  float nz = 0.65 * mistNoise(q) + 0.35 * mistNoise(q * 2.3 + 7.1);
  return rho * smoothstep(0.3, 0.7, nz);
}
void main(){
  vec3 d = normalize(uF + uR * vUV.x + uU * vUV.y);
  if (rayStartsUnder(d)){ frag = vec4(0.0); return; }   /* the ray starts under water: no spray is visible */
  vec2 way = sprayWay(uCam.y, d.y, uHs);
  float t0 = way.x, t1 = way.y;
  if (t1 <= t0){ frag = vec4(0.0); return; }
  float jit = hash21(gl_FragCoord.xy + vec2(mod(uJit, 64.0) * 37.0, mod(uJit, 64.0) * 11.0));
  float dt = (t1 - t0) / float(SPRAY_STEPS);
  /* Where plumes are rare, they alone are looked for first: a step without one adds nothing, and the height of the water at it, two fetches of the three, is not asked. last — how many steps there are to the last plume */
  int last = SPRAY_STEPS;
  if (uRare > 0.5){
    last = 0;
    for (int i = 0; i < SPRAY_STEPS; i++) if (plumeSample(uPlume, (uCam + d * (t0 + (float(i) + jit) * dt)).xz / TILE1_M).r >= 1e-3) last = i + 1;
    if (last == 0){ frag = vec4(0.0); return; }
  }
  float cosT = dot(d, uSun);
  float phase = (1.0 - G_HG * G_HG) / pow(1.0 + G_HG * G_HG - 2.0 * G_HG * cosT, 1.5);   /* 1 — isotropic */
  vec3 sunC = uSunE;
  vec3 amb = skySun(vec3(0.0, 1.0, 0.0), uSun) * 0.6;       /* diffuse sky light from above */
  float T = 1.0;
  vec3 L = vec3(0.0);
  for (int i = 0; i < last; i++){
    float t = t0 + (float(i) + jit) * dt;
    vec3 p = uCam + d * t;
    float h = waterH(uHeights, p.xz, dt);
    if (p.y < h) break;                                       /* the ray has reached the water */
    float fade = sprayFade(t);
    float rho = fogDens(p, h) * fade;
    if (!(rho >= 1e-4)) continue;
    /* cheap self-shadow: density 1.5 m towards the sun */
    float sh = exp(-SIGMA * fogDens(p + uSun * 1.5, h) * fade * 1.5);
    float tr = exp(-SIGMA * rho * dt);
    L += T * (1.0 - tr) * (sunC * phase * sh + amb);
    T *= tr;
    if (T < 0.02) break;
  }
  float al = 1.0 - T;
  if (!(al > 1e-4) || !(al <= 1.0)){ frag = vec4(0.0); return; }
  vec3 col = toneCurve(L / al);   /* always as on the screen: linear brightness does not fit into 8 bits */
  col = mix(vec3(0.0), col, greaterThanEqual(col, vec3(0.0)));
  col = min(col, vec3(1.0));
  frag = vec4(col * al, al);
}
