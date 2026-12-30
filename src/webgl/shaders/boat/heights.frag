const int HEIGHTS_N = 64;       /* same as in webgl/ocean/heights.js */
uniform vec2 uPts[HEIGHTS_N];   /* points in the xz plane, local coordinates */
uniform vec2 uWd;               /* wind direction */
out vec4 frag;
/* One pixel per point: height of the drawn water there, m, and its slope along x and z over 0.5 m; the same height as the waterline and the camera probe. */
void main(){
  vec2 p = uPts[int(gl_FragCoord.x)];
  float h = waterHeightAt(p, uWd);
  frag = vec4(h, waterHeightAt(p + vec2(0.25, 0.0), uWd) - waterHeightAt(p - vec2(0.25, 0.0), uWd),
                 waterHeightAt(p + vec2(0.0, 0.25), uWd) - waterHeightAt(p - vec2(0.0, 0.25), uWd), 1.0);
  frag.yz /= 0.5;
}
