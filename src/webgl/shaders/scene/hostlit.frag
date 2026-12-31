/* The objects that the engine of a host has drawn itself into a picture for the water (webgl/three/adapter.js): its materials know nothing of the water, they count a lamp straight, power/d². This pass, multiplied over the picture, gives them the light of
   the lamps as the things of the sea have it there (scene/objects.frag): by the way through flat water, and as many times more as the water will take from it (scene/water.frag) */
uniform highp sampler2D uDepA;               /* depth of the picture */
uniform vec3 uF, uR, uU, uCam, uWhiteA, uKdT;
uniform vec2 uObjQ, uWide, uPanel;           /* as in scene/objpack.frag */
uniform float uBendH;                        /* 0 — the picture for the reflected rays */
/* The chunks common/bend.glsl and common/lamps.glsl stand right here (webgl/scene/programs.js) */
#define HOSTLIT_LAMPS
out vec4 frag;
void main(){
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec2 e = ((vec2(at) + 0.5) / uPanel * 2.0 - 1.0) * uWide;
  float z = texelFetch(uDepA, at, 0).r;
  if (z >= 1.0) discard;
  vec3 d = normalize(uF + normalize(uR) * (uBendH == 0.0 ? -e.x : e.x) + normalize(uU) * e.y), p;
  float s = uObjQ.y / (2.0 * z - 1.0 + uObjQ.x) * length(vec3(e, 1.0));
  if (uBendH == 0.0) p = vec3(1.0, -1.0, 1.0) * (uCam + d * s);
  else {
    float to = -uBendH / (abs(d.y) < 1e-5 ? 1e-5 : d.y);   /* to the flat water */
    p = uCam + d * s;
    if (to > 0.0 && s > to) p = uCam + d * to + refract(d, vec3(0.0, uBendH > 0.0 ? 1.0 : -1.0, 0.0), uBendH > 0.0 ? 0.75 : 1.0 / 0.75) * (s - to);
  }
  vec3 fade = exp(-min(uKdT * max(-p.y, 0.0), vec3(12.0)));
  frag = vec4(lampsReal(p, p.y < 0.0 ? max(-p.y, 1e-3) : min(-p.y, -1e-3), uWhiteA, fade) / fade, 1.0);
}
