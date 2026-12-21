uniform sampler2D uJac;
uniform float uJT;   /* foam birth Jacobian threshold (simulate.js, jFoam) */
out vec4 frag;
/* Breaking mask on the tile of the coarse cascade, once per frame: the soft foam birth threshold on the smoothed
   Jacobian (the same ramp as the white water). Its mip levels give the smooth field m of common/breakfield.glsl. */
void main(){
  vec3 c = texelFetch(uJac, ivec2(gl_FragCoord.xy), 0).xyz;
  frag = vec4(1.0 - smoothstep(uJT - 0.15, uJT + 0.02, (1.0 - c.x) * (1.0 - c.y) - c.z * c.z), 0.0, 0.0, 1.0);
}
