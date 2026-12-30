layout(location = 0) in vec2 aP;
uniform vec4 uAt;     /* middle of the thing in the block, −1…1; m to the units of the block; half the side of the patch, m */
uniform float uTexel;  /* side of a texel of the map, m */
uniform vec4 uTurn;   /* cosine and sine of its turn, its scale, half the side of its picture, m */
out vec2 vP, vUv;
void main(){
  vP = aP * (uAt.w + uTexel);
  vec2 own = vec2(uTurn.x * vP.x - uTurn.y * vP.y, uTurn.y * vP.x + uTurn.x * vP.y) / uTurn.z;   /* from the world into the axes of the thing */
  vUv = 0.5 + 0.5 * own / uTurn.w;
  gl_Position = vec4(uAt.xy + vP * uAt.z, 0.0, 1.0);
}
