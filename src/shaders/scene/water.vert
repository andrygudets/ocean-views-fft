layout(location = 0) in vec2 aPos;          /* (u, v) in [0,1]: azimuth and angle below the horizon in camera coordinates */
uniform mat4 uVP;
uniform vec2 uGrid;                          /* (RAD_COLS, RAD_ROWS) */
uniform highp sampler2D uNodeP, uNodeR, uNodeT;   /* the map of the nodes (scene/nodes.frag): place, rest point, refracted ray */
uniform sampler2D uBreakM;                   /* breaking mask */
uniform float uL1, uBreak;
out vec3 vWorld;
out vec2 vRest;
out vec2 vLip;                               /* horizontal shift of the lip, m */
out float vBreak;
out float vFloorY;                           /* height of the floor under the vertex, m (if the floor is on) */
/* What is worth looking for under the water is known here, at the vertices, and not anew in every pixel: a cell is ~23 × 4 pixels, and depth, angle and light change
   slowly over it. vSee — how noticeable the floor is, from above (scene/nodes.frag) */
out float vSee;
out vec4 vLook;                              /* objects near the reflected (xy) and the refracted (zw) ray (scene/mirror.frag): from and to, m; from > to — none */
out vec3 vHaze;                              /* colour of the clear-air haze: the sky at the horizon in the direction of the view, at the nadir — aside of the sun; it changes only with the azimuth */
uniform float uObjOn;
uniform highp sampler2D uNodeO;
uniform vec3 uCam;

void main(){
  ivec2 at = ivec2(aPos * uGrid + 0.5);
  vec4 place = texelFetch(uNodeP, at, 0), rest = texelFetch(uNodeR, at, 0), ray = texelFetch(uNodeT, at, 0);
  vWorld = place.xyz; vFloorY = place.w;
  vRest = rest.xy; vLip = rest.zw;
  vBreak = uBreak * breakAmp(uBreakM, vRest / uL1);
  gl_Position = uVP * vec4(vWorld, 1.0);
  vec2 hz = (vWorld.xz - uCam.xz) / distance(vWorld, uCam), sAz = normalize(uSun.xz + 1e-4);
  float lh = length(hz);
  vHaze = skyAt(vec3(-sAz.y, 0.0, sAz.x)).rgb;
  if (lh > 1e-5) vHaze = mix(vHaze, skyAt(vec3(hz.x / lh, 0.0, hz.y / lh)).rgb, smoothstep(0.05, 0.25, lh));

  vSee = uBottom > 0.5 && uCam.y > vWorld.y ? ray.z : 0.0;
  /* The ranges are taken over the neighbours too: then every triangle with an object by one of its nodes has it by all three, and inside it the range is whole */
  vLook = vec4(1e4, 0.0, 1e4, 0.0);
  if (uObjOn > 0.5) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    vec4 q = texelFetch(uNodeO, clamp(at + ivec2(i, j), ivec2(0), ivec2(uGrid)), 0);
    vLook = vec4(min(vLook.x, q.x), max(vLook.y, q.y), min(vLook.z, q.z), max(vLook.w, q.w));
  }
}
