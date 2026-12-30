/* Particles in the water near the camera: marine snow and plankton. A point has a fixed place in the water, in a cube of SNOW_BOX m that repeats:
   it is always the copy nearest to the camera, and it fades out before the edge of the cube, so nothing appears or jumps when the camera moves.
   Points after uSnowN are plankton that is seen only by its flashes at night. */
uniform mat4 uVP;
uniform vec3 uCam, uSnowO, uBioO;   /* uSnowO, uBioO — shift of the water minus the camera, in shares of the cube of the particles and of the flashes (webgl/scene/underwater.js) */
uniform vec4 uOrb1, uOrb2;        /* shift of the water at the surface by the long and by the short waves, xyz, m, over 1 − exp(−2kh); k (webgl/scene/underwater.js) */
uniform vec3 uOrbC;               /* shift at the camera: uSnowO and uBioO have it */
uniform float uOrbH;              /* twice the depth of the sea, m */
uniform float uPixAng, uSnowN, uBio;
uniform float uBioH;             /* depth over which the shear of the waves fades, m */
out vec3 vRel;
out vec3 vK;                     /* cover; flash; brightness of the particle */
/* 1 — with the light of the lamps of a host; the chunks common/bend.glsl and common/lamps.glsl then stand right here (webgl/scene/programs.js, webgl/scene/underwater.js) */
#define SNOW_LAMPS 0
#if SNOW_LAMPS
flat out vec3 vLamp;             /* light of the lamps at the particle, with its share scattered to the eye */
#endif
const float SNOW_BOX = 6.0, BIO_BOX = 26.0;   /* the flashes of large plankton are seen farther than the particles: to 8–12 m */
/* Shift of the water by one of them at the height y ≤ 0: a copy of orbitShare (common/ocean/spectrum.js) */
vec3 orbitAt(vec4 o, float y){
  float a = exp(o.w * y), b = exp(-o.w * max(uOrbH + y, 0.5 * uOrbH));
  return o.xyz * vec3(a + b, a - b, a + b);
}
void main(){
  uint id = uint(gl_VertexID);
  vec2 a = hash22Q(uvec2(id * HK1, id * HK2 + 77u)), b = hash22Q(uvec2(id * HK2 + 1234567u, id * HK1 + 991u));
  float fly = float(id) >= uSnowN ? 1.0 : 0.0, box = fly > 0.5 ? BIO_BOX : SNOW_BOX;
  /* the next flash of a point is another organism in another place */
  float T = 4.0 + 6.0 * a.y, cyc = uTime / T + b.y;
  if (fly > 0.5){
    uint n = uint(int(cyc)) * HK3;
    a = hash22Q(uvec2(id * HK1 + n, id * HK2 + 77u)); b = hash22Q(uvec2(id * HK2 + 1234567u, id * HK1 + n));
  }
  vec3 sw = 0.004 * sin(uTime * vec3(0.5, 0.37, 0.43) + 6.2832 * vec3(b.x, a.y, b.y) * 3.0);   /* slow wandering */
  vec3 rel = (fract(vec3(a, b.x) + (fly > 0.5 ? uBioO : uSnowO) + sw) - 0.5) * box;
  float far = length(rel) / box;   /* by the place before the shift: a point changes its copy of the cube where it is not seen */
  float y = min(uCam.y + rel.y, 0.0);
  rel += orbitAt(uOrb1, y) + orbitAt(uOrb2, y) - uOrbC;   /* every particle goes as the water at its own depth does */
  float dist = length(rel), z = uCamDepth - rel.y;
  float rad = 0.0004 + 0.0018 * b.y * b.y * b.y;                 /* radius 0.4–2.2 mm, most are small */
  float px = rad / (max(dist, 0.05) * uPixAng), size = max(px, 0.9);
  float fade = smoothstep(0.15, 0.4, dist) * (1.0 - smoothstep(0.32, 0.48, far)) * smoothstep(0.02, 0.2, z);
  float fl = 0.0;
  if (fly > 0.5){
    /* Dim organisms and bright ones, up to 12 times apart; the bright flash longer, 0.1–0.6 s, all rise in 44 ms at most */
    float s = fract(cyc) * T, big = pow(12.0, -b.y), tau = mix(0.05, 0.25, sqrt(big));
    /* the shear of the waves is under the surface; deeper only rare flashes, from contact with other particles */
    if (hashQ(id * HK3, uint(int(cyc)) + 5u) > 0.06 + 0.94 * exp(-max(z, 0.0) / uBioH)) s = 1.0;
    /* The light falls with the square of the distance, compressed by the power 0.45 as all the brightness of the night (common/scene/env.js): the brightest is full to 2.5 m and at 10 m 3.5 times weaker */
    fl = smoothstep(0.0, 0.2 * tau, s) * exp(-s / tau) * step(s, 0.6) * uBio * min(pow(6.0 * big / max(dist * dist, 0.01), 0.45), 1.0);
    size = 1.3 + 0.7 * big;
  }
  vRel = rel;
  vK = vec3(fade * (1.0 - fly) * min(px * px / (size * size), 1.0) * (0.35 + 0.5 * a.x), fade * min(fl, 1.0), 0.6 + 0.8 * a.y);
#if SNOW_LAMPS
  vLamp = vec3(0.0);
  if (fly < 0.5 && fade > 0.0){   /* a flash shines by itself */
    vec3 l;
    for (int i = 0; i < uLampN; i++){
      vec3 E = lampTo(i, uCam + rel, max(z, 1e-3), l);
      float f = 0.5 + 0.5 * max(dot(rel / dist, l), 0.0);   /* brighter against the lamp, by the law of the sun (snow.frag) */
      vLamp += E * (0.6 + 2.2 * f * f * f * f);
    }
  }
#endif
  gl_PointSize = min(2.0 * size + 1.0, 32.0);
  gl_Position = (fade <= 0.0 || (fly > 0.5 && fl < 0.01)) ? vec4(2.0, 2.0, 2.0, 1.0) : uVP * vec4(uCam + rel, 1.0);
}
