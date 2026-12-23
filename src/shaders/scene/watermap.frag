/* Map of the water in the frame, counted before the nodes: a texel stands where a node of the mesh would (azimuth × angle below the horizon, js/scene/radial.js), so it covers what the camera
   sees and is finer near it. The real water of the place: patches of particles with the silt that the waves raise, plankton, foam and bubbles; by the same functions as the water itself */
uniform float uYaw0, uPhi, uPsiLo, uPsiHi, uHm;
uniform vec2 uEyeXZ, uWmN;
uniform sampler2D uFoamTex;
uniform float uFoamAmt, uFoamN, uLow;        /* uLow — depth of the lower layer, m */
uniform vec4 uBub;
layout(location = 0) out vec4 oUpper;        /* attenuation of the image, 1/m: the upper layer; w — share of the surface hidden by foam and bubbles */
layout(location = 1) out vec4 oLower;        /* the same near the floor; w — 0 */
layout(location = 2) out vec4 oLight;        /* attenuation of the light with depth, 1/m */
layout(location = 3) out vec4 oBody;         /* brightness of the water seen from above */
void main(){
  vec2 q = floor(gl_FragCoord.xy) / (uWmN - 1.0);
  float az = uYaw0 + (q.x - 0.5) * 2.0 * uPhi, psi = mix(uPsiHi, uPsiLo, q.y), sp = max(sin(psi), 1e-4), r = uHm * cos(psi) / sp;
  vec2 x = uEyeXZ + r * vec2(cos(az), sin(az));
  float fp = max(r * 2.0 * uPhi / uWmN.x, min(uHm * (uPsiHi - uPsiLo) / uWmN.y / (sp * sp), 0.3 * r + 1.0)), t = waterMass(x - uDriftPos, fp);
  vec2 f = textureLod(uFoamTex, x / uL1, log2(max(fp * uFoamN / uL1, 1.0))).rg;
  float g1 = uPlkQ.z > 0.5 ? plkField(x, 1.0, fp) : 1.0, g2 = uPlkQ.z > 0.5 ? plkField(x, uLow, fp) : 1.0;
  gPlk = g2;
  oLower = vec4(waterCt(t), 0.0);
  gPlk = g1;
  /* what a cloud of bubbles scatters back is about a fiftieth of all it scatters: 1 m of it hides the image by 4·b_b */
  oUpper = vec4(waterCt(t), 1.0 - (1.0 - 0.9 * clamp(uFoamAmt * f.r, 0.0, 1.0)) * exp(-4.0 * uBub.x * f.g));
  oLight = vec4(uKdT, 0.0);   /* the mean of the frame, as the picture takes it (water.frag, underLit): by the plankton of the place the gaps between its clouds promised objects that are not seen */
  oBody = vec4(waterLinf(vec3(0.0, -1.0, 0.0), t), 0.0);
}
