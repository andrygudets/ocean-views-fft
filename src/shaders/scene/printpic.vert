layout(location = 0) in vec4 aP;   /* a vertex of the thing in its own axes, m, its foot at 0; w — its colour, 8 bits each of the share of light it reflects */
uniform vec2 uPic;                 /* 1 / half the side of the picture; 1 / the height that counts as 1, m */
out float vHigh;
flat out vec3 vC;
void main(){
  uint c = uint(aP.w);
  vC = vec3(uvec3(c >> 16u, c >> 8u, c) & 255u) / 255.0;
  vHigh = aP.y * uPic.y;
  gl_Position = vec4(aP.xz * uPic.x, clamp(0.9 - 1.8 * vHigh, -1.0, 1.0), 1.0);
}
