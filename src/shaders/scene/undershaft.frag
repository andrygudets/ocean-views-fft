/* Along each view ray under water, at half the frame size: how much more or less light of the direct beam there is than on the mean (shafts of light
   from the waves, scene/sunmap.frag) and how much plankton. The ray goes to the flat surface, to the floor or to the range of sight:
   the values are smooth, the exact distance is taken by the passes that read them (common/underwater.glsl). */
uniform vec3 uF, uR, uU, uCam;
uniform sampler2D uSunT;
uniform vec4 uSunWin;
uniform float uRays, uRange;   /* slider «Shafts of light»; range of sight, m */
in vec2 vUV;
out vec4 frag;
const int STEPS = 16;
const float SHAFT_GAIN = 4.0;    /* a ray crosses many shafts, and their sum differs from the mean by ~5 %: amplified to what the eye notices (by eye) */
const float SHAFT_FAR = 45.0;   /* farther the shafts merge into even light, m */
void main(){
  vec3 d = normalize(uF + uR * vUV.x + uU * vUV.y);
  frag = vec4(1.0);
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
  for (int i = 0; i < STEPS; i++){
    float u = (float(i) + jit) / float(STEPS), t = tM * u * u, dt = 2.0 * tM * u / float(STEPS), C = 1.0;
    vec3 p = uCam + d * t;
    float D = max(uCamDepth - d.y * t, 0.0);
    if (rays){
      vec2 q = (p.xz - D * r0 - uSunWin.xy) / uSunWin.z, qa = abs(q);
      float lod = log2(max(0.5 * dt * length(lat) / (2.0 * uSunWin.z * uSunWin.w), 1.0)), l = clamp(log(max(D, 1.5) / 1.5) / 1.0986, 0.0, 3.0);
      vec4 m = textureLod(uSunT, q * 0.5 + 0.5, lod) / mean, w = max(1.0 - abs(vec4(0.0, 1.0, 2.0, 3.0) - l), 0.0);
      float fade = min(D / 1.5, 1.0) * exp(-0.3 * b * D / mu) * (1.0 - smoothstep(0.8, 1.0, max(qa.x, qa.y))) * (1.0 - smoothstep(0.6, 1.0, t / SHAFT_FAR));
      C = max(1.0 + (dot(m, w) - 1.0) * fade * uRays, 0.0);
    }
    float w = dt * exp(-k * t);
    sC += w * C; sW += w;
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
}
