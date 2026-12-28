/* Ripples of the frame: four layers of an array texture with mip levels, two bands of length (40–10 cm, 6–1.5 cm) × two directions of travel (±35° to the
   wind). A layer is the sum of the four levels of scene/ripfield.frag, each shifted by the drift and its own phase speed. The water reads the layers
   with the anisotropic filter (rippleG, scene/watersurface.glsl) instead of 16 noise fields per pixel. RG — slope, frame of the travel; B — weighted height for
   the rocking of foam. */
uniform sampler2DArray uRipT;
uniform vec2 uRipS[16];      /* shift of level j in layer l, in shares of the tile */
uniform float uRipSide;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2;
layout(location = 3) out vec4 o3;
vec4 layerSum(int l){
  vec2 u = gl_FragCoord.xy / uRipSide;
  vec3 a = textureLod(uRipT, vec3(u + uRipS[4 * l], 0.0), 0.0).rgb - 0.5, b = textureLod(uRipT, vec3(u + uRipS[4 * l + 1], 1.0), 0.0).rgb - 0.5;
  vec3 c = textureLod(uRipT, vec3(u + uRipS[4 * l + 2], 2.0), 0.0).rgb - 0.5, d = textureLod(uRipT, vec3(u + uRipS[4 * l + 3], 3.0), 0.0).rgb - 0.5;
  /* slopes: ±4 per level, 1/√2 per field, stored in ±6; heights with the weights 0.9143^j, stored in ±1 */
  return vec4((a.xy + b.xy + c.xy + d.xy) * (8.0 * 0.70710678 / 12.0) + 0.5, 0.5 * (2.0 * (a.z + 0.9143 * b.z + 0.8359 * c.z + 0.7643 * d.z)) + 0.5, 1.0);
}
void main(){ o0 = layerSum(0); o1 = layerSum(1); o2 = layerSum(2); o3 = layerSum(3); }
