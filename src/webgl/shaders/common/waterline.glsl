uniform sampler2D uWaterline;       /* waterline at the near plane (scene/waterline.frag): height above water, m */
uniform vec3 uCamF;                 /* camera view direction (unit) */
uniform vec3 uCamR, uCamU;          /* half-width and half-height of the frame at distance 1 along uCamF */
uniform float uNearSurf;            /* 1 — the near plane may touch the water: each pixel decides the side */

/* Whether the view ray rd (unit, from the camera) starts under water. The ray starts at the near plane
   of the lens; whether it is under or above water is computed once per frame on a grid of points of that plane
   (scene/waterline.frag), here — bilinearly with weights in float over the frame point the ray goes to. One rule
   for water, sky, floor and spray fog: a lens crossing the water splits along one line in all passes.
   When the near plane certainly does not touch the water (uNearSurf = 0), the "camera under water" flag
   from the probe decides (uUnder). texelFetch only: can be called in a branch. */
bool rayStartsUnder(vec3 rd){
  if (uNearSurf < 0.5) return uUnder > 0.5;
  float f = max(dot(rd, uCamF), 1e-3);
  vec2 ndc = vec2(dot(rd, uCamR) / dot(uCamR, uCamR), dot(rd, uCamU) / dot(uCamU, uCamU)) / f;
  ivec2 n = textureSize(uWaterline, 0);
  vec2 x = clamp((ndc * 0.5 + 0.5) * vec2(n) - 0.5, vec2(0.0), vec2(n - 1));
  vec2 i = floor(x), fr = x - i;
  ivec2 a = ivec2(i), b = min(a + 1, n - 1);
  float t00 = texelFetch(uWaterline, a, 0).r, t10 = texelFetch(uWaterline, ivec2(b.x, a.y), 0).r;
  float t01 = texelFetch(uWaterline, ivec2(a.x, b.y), 0).r, t11 = texelFetch(uWaterline, b, 0).r;
  return mix(mix(t00, t10, fr.x), mix(t01, t11, fr.x), fr.y) < 0.0;
}
/* The same of the pixel itself. pxS — 2 / size of the frame in pixels. Two shaders that share the frame at the waterline ask in these very words: with a ray of their own each, a pixel of the line could be drawn twice or not at all */
bool pixelStartsUnder(vec2 pxS){ vec2 q = gl_FragCoord.xy * pxS - 1.0; return rayStartsUnder(uCamF + uCamR * q.x + uCamU * q.y); }