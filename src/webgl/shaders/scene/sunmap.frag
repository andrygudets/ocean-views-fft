/* Focusing of the light by the waves for the shafts under water, once per frame while the camera is there: 256² around the beams that reach the camera.
   A texel is a beam by the point x where it enters flat water; channels — its brightness to the mean at depths of 1.5, 4.5, 13.5 and 40.5 m:
   1/|det| of the map «entry point → point at depth» (as waveCaustic of the floor), less where foam covers the entry. Stored in 0…5. */
uniform vec4 uSunWin;        /* centre of the window, m; half of its side, m; 1/texels */
uniform sampler2D uFoamTex;
uniform float uFoamAmt;
out vec4 frag;
vec2 slopeF(vec2 x, vec2 lod){ return textureLod(uWaves, vec3(tile2(x), 1.0), lod.x).xy + textureLod(uWaves, vec3(tile3(x), 2.0), lod.y).xy; }
float focusAt(vec2 x0, float D){
  float foot = max(0.05 * D, 0.35), kd = 0.25 * D;
  vec2 lod = max(log2(foot * 256.0 / vec2(TILE2_M, TILE3_M)), 0.0), x = x0 - kd * slopeF(x0, lod), e = vec2(foot, 0.0);
  vec2 dx = (slopeF(x + e.xy, lod) - slopeF(x - e.xy, lod)) / (2.0 * foot), dz = (slopeF(x + e.yx, lod) - slopeF(x - e.yx, lod)) / (2.0 * foot);
  float hxz = 0.5 * (dx.y + dz.x);
  return min(1.05 / (abs((1.0 + kd * dx.x) * (1.0 + kd * dz.y) - kd * kd * hxz * hxz) + 0.2), 5.0);
}
void main(){
  vec2 x = uSunWin.xy + (gl_FragCoord.xy * uSunWin.w * 2.0 - 1.0) * uSunWin.z;
  float shade = 1.0 - 0.6 * clamp(uFoamAmt * textureLod(uFoamTex, x / uL1, 0.0).r, 0.0, 1.0);
  frag = vec4(focusAt(x, 1.5), focusAt(x, 4.5), focusAt(x, 13.5), focusAt(x, 40.5)) * (shade / 5.0);
}
