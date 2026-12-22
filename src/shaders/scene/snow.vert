/* Particles in the water near the camera: marine snow and plankton. A point has a fixed place in the water, in a cube of SNOW_BOX m that repeats:
   it is always the copy nearest to the camera, and it fades out before the edge of the cube, so nothing appears or jumps when the camera moves.
   Points after uSnowN are plankton that is seen only by its flashes at night. */
uniform mat4 uVP;
uniform vec3 uCam, uSnowO;       /* uSnowO — shift of the water minus the camera, in shares of the cube (js/scene/underwater.js) */
uniform float uPixAng, uSnowN, uBio;
uniform float uBioH;             /* depth over which the shear of the waves fades, m */
out vec3 vRel;
out vec3 vK;                     /* cover; flash; brightness of the particle */
const float SNOW_BOX = 6.0;
void main(){
  uint id = uint(gl_VertexID);
  vec2 a = hash22Q(uvec2(id * HK1, id * HK2 + 77u)), b = hash22Q(uvec2(id * HK2 + 1234567u, id * HK1 + 991u));
  float fly = float(id) >= uSnowN ? 1.0 : 0.0;
  vec3 sw = 0.004 * sin(uTime * vec3(0.5, 0.37, 0.43) + 6.2832 * vec3(b.x, a.y, b.y) * 3.0);   /* slow wandering */
  vec3 rel = (fract(vec3(a, b.x) + uSnowO + sw) - 0.5) * SNOW_BOX;
  float dist = length(rel), z = uCamDepth - rel.y;
  float rad = 0.0004 + 0.0018 * b.y * b.y * b.y;                 /* radius 0.4–2.2 mm, most are small */
  float px = rad / (max(dist, 0.05) * uPixAng), size = max(px, 0.9);
  float fade = smoothstep(0.15, 0.4, dist) * (1.0 - smoothstep(0.32, 0.48, dist / SNOW_BOX)) * smoothstep(0.02, 0.2, z);
  float fl = 0.0;
  if (fly > 0.5){
    /* a flash rises in 44 ms and lasts ~0.6 s (Noctiluca); each cell flashes rarely */
    float T = 5.0 + 9.0 * a.y, s = fract(uTime / T + b.y) * T;
    /* the shear is under the surface; deeper only rare flashes, from contact with other particles */
    if (hashQ(id * HK3, 5u) > 0.12 + 0.88 * exp(-max(z, 0.0) / uBioH)) s = 1.0;
    fl = smoothstep(0.0, 0.044, s) * exp(-s / 0.25) * step(s, 0.6) * uBio * 2.5;
    size = max(px, 1.8);
  }
  vRel = rel;
  vK = vec3(fade * (1.0 - fly) * min(px * px / (size * size), 1.0) * (0.35 + 0.5 * a.x), fade * min(fl, 1.0), 0.6 + 0.8 * a.y);
  gl_PointSize = min(2.0 * size + 1.0, 32.0);
  gl_Position = (fade <= 0.0 || (fly > 0.5 && fl < 0.01)) ? vec4(2.0, 2.0, 2.0, 1.0) : uVP * vec4(uCam + rel, 1.0);
}
