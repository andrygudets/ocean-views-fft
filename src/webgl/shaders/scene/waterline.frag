uniform vec3 uCam;          /* camera */
uniform vec3 uCamF;         /* view direction (unit) */
uniform vec3 uCamR, uCamU;  /* half-width and half-height of the frame at distance 1 along uCamF (right, up) */
uniform float uNear;        /* near projection plane, m */
uniform vec2 uWd;           /* wind direction: lip */
uniform vec2 uGridN;        /* sides of the grid, cells */
out vec4 frag;

/* The water line on the lens, once per frame: a grid of points of the near plane (cell i — the frame point
   ndc = (i + 0.5) / n · 2 − 1), in each — the height of the point above the water (m, < 0 — under water). Water, sky, floor and
   spray fog take one sample from here (common/waterline.glsl) instead of computing the water height in every pixel:
   the near plane is a patch tens of centimetres across, the surface on it is smooth, and 48 cells per side
   and more (webgl/scene/render.js, frameMaps) convey the line without steps. */
void main(){
  vec2 ndc = gl_FragCoord.xy / uGridN * 2.0 - 1.0;
  vec3 s0 = uCam + uNear * (uCamF + ndc.x * uCamR + ndc.y * uCamU);
  frag = vec4(s0.y - waterHeightAt(s0.xz, uWd), 0.0, 0.0, 1.0);
}
