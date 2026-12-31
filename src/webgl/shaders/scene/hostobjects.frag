/* Objects that the engine of a host has drawn itself (webgl/three/adapter.js) in the frame: they stand in a target of their own, laid here over the frame with their depth. So the haze and the water
   between them and the camera are the same as for the floor and the water, and their materials know nothing of it */
uniform sampler2D uObjC;         /* the objects alone: colour */
uniform highp sampler2D uObjD;   /* and depth. highp: a sampler is lowp by default, some drivers then read 16 bits, and far objects came out in front of the water */
uniform vec2 uObjQ;
uniform vec3 uF, uR, uU, uCam;
in vec2 vUV;
out vec4 frag;
/* 1 — with the light of the lamps of a host; the chunks common/bend.glsl and common/lamps.glsl then stand right here (webgl/scene/programs.js) */
#define OBJECT_LAMPS 0
#if OBJECT_LAMPS
uniform vec3 uWhiteA;            /* brightness of a white matte object in the air */
#endif
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy);
  float z = texelFetch(uObjD, px, 0).r;
  vec3 q = uF + uR * vUV.x + uU * vUV.y, d = normalize(q);
  if (z >= 1.0) discard;
  gl_FragDepth = z;
  float dist = uObjQ.y / (2.0 * z - 1.0 + uObjQ.x) * length(q);
  vec3 p = uCam + d * dist, col = texelFetch(uObjC, px, 0).rgb;
  if (rayStartsUnder(d)){
    float deep = max(uCamDepth - d.y * dist, 0.0);
    underInit(dist);
#if OBJECT_LAMPS
    col *= lampsReal(p, max(deep, 1e-3), uWhiteA, underLit(vec3(1.0), p, deep, FLOOR_BLUR_K * dist, 1.0));
#else
    col = underLit(col, p, deep, FLOOR_BLUR_K * dist, 1.0);
#endif
    col = underFog(col, d, dist);
  } else col = airFog(col, uCam, p, d, dist);   /* in the air as three.js has lit it: a lamp in the water lights an object from below, and from here its other sides are seen, on which lampsReal would dim the light of the sky */
  frag = vec4(frameStep(tone(col), gl_FragCoord.xy), 1.0);
}
