uniform vec3 uF, uR, uU, uCam;
uniform sampler2D uAux1, uAux2;         /* G — height of the coarse and middle cascades: the ray ends on the water (waves below 7 m do not matter for haze) */
uniform sampler2D uPlume;               /* plumes: R — density, G — age, s */
uniform float uHs, uJit, uWindSpd;      /* uJit — frame number for step jitter */
in vec2 vUV;
out vec4 frag;

/* Spray fog: volumetric sea spray haze plumes, a ray from the camera at half resolution.
   The layer y from -0.6*Hs to 1.6*Hs + 4, no farther than 130 m, 16 steps with jitter by pixel and frame.
   By 80–130 m the density fades smoothly: distant waves give no fine noise at the horizon.
   Output — premultiplied alpha (colour already after tone mapping, alpha = 1 - transmittance). */
const float SIGMA = 0.6;                /* attenuation per unit density, 1/m */
const float G_HG = 0.6;                 /* Henyey — Greenstein: strong glow towards the sun */
const float SPRAY_FAR = 130.0, SPRAY_FADE0 = 80.0;   /* ray limit and start of the density fade, m */
const int SPRAY_STEPS = 16;             /* trace steps */

float waterH(vec2 xz, float step){
  vec2 l = log2(max(step * 256.0 / vec2(uL1, TILE2_M), 1.0));
  return textureLod(uAux1, xz / uL1, l.x).g + textureLod(uAux2, tile2(xz), l.y).g;
}
/* haze density at point p above water of height h: sea spray haze plumes */
float fogDens(vec3 p, float h){
  vec2 pl = plumeSample(uPlume, p.xz / uL1);
  if (!(pl.r >= 1e-3)) return 0.0;
  float z = max(p.y - h, 0.0);
  float a = pl.g;
  float H = 0.4 + 1.2 * a;                                   /* with age the plume rises */
  float rho = pl.r * exp(-z / H) / (1.0 + 1.5 * a);           /* spreading, it thins out */
  /* torn strands: volumetric noise of two levels, drifts along the wind */
  vec2 wd = vec2(cos(uWindAng), sin(uWindAng));
  vec3 q = (p + vec3(uOrg.x, 0.0, uOrg.y) - vec3(wd.x, 0.0, wd.y) * (0.6 * uWindSpd * uTime)) * 0.45;
  float nz = 0.65 * vnoise3(q) + 0.35 * vnoise3(q * 2.3 + 7.1);
  return rho * smoothstep(0.3, 0.7, nz);
}
void main(){
  vec3 d = normalize(uF + uR * vUV.x + uU * vUV.y);
  if (rayStartsUnder(d)){ frag = vec4(0.0); return; }   /* the ray starts under water: no spray is visible */
  float y0 = -0.6 * uHs, y1 = 1.6 * uHs + 4.0;
  float t0 = 0.0, t1 = SPRAY_FAR;
  if (abs(d.y) > 1e-4){
    float ta = (y0 - uCam.y) / d.y, tb = (y1 - uCam.y) / d.y;
    t0 = max(t0, min(ta, tb));
    t1 = min(t1, max(ta, tb));
  } else if (uCam.y < y0 || uCam.y > y1){
    t1 = -1.0;
  }
  if (t1 <= t0){ frag = vec4(0.0); return; }
  float jit = hash21(gl_FragCoord.xy + vec2(mod(uJit, 64.0) * 37.0, mod(uJit, 64.0) * 11.0));
  float dt = (t1 - t0) / float(SPRAY_STEPS);
  float cosT = dot(d, uSun);
  float phase = (1.0 - G_HG * G_HG) / pow(1.0 + G_HG * G_HG - 2.0 * G_HG * cosT, 1.5);   /* 1 — isotropic */
  vec3 sunC = uSunE;
  vec3 amb = skySun(vec3(0.0, 1.0, 0.0), uSun) * 0.6;       /* diffuse sky light from above */
  float T = 1.0;
  vec3 L = vec3(0.0);
  for (int i = 0; i < SPRAY_STEPS; i++){
    float t = t0 + (float(i) + jit) * dt;
    vec3 p = uCam + d * t;
    float h = waterH(p.xz, dt);
    if (p.y < h) break;                                       /* the ray has reached the water */
    float fade = 1.0 - smoothstep(SPRAY_FADE0, SPRAY_FAR, t);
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
