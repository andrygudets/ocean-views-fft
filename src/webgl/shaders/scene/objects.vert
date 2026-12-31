/* The things in the sea (webgl/scene/things.js): a corner of a form, moved by what its material has of its own (ownMove, in the chunk before this one: scene/objplain.glsl, or a file of the module). The twin of cornerAt in webgpu/shaders/scene/objects.wgsl */
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aNorm;
layout(location = 2) in vec4 aPaint;         /* colour, linear; roughness */
layout(location = 3) in vec4 aSway;          /* four numbers for the motion */
layout(location = 4) in vec4 aSkin;          /* four for the skin */
layout(location = 5) in vec4 aCopy;          /* of the copy: number of the thing; share of its points (shareSeen, scene/objects.frag) */
uniform highp sampler2D uThings;             /* 8 texels a thing, 128 things in a row (thingBox): three rows of its matrix; lo of its box, its base; hi, its form; its extents; its own light, thickness; size */
uniform highp sampler2D uSeenA, uSeenB, uSeenC;   /* what the eye notices of it in this very frame (scene/objsee.frag): JavaScript, which has made the list, knows only the frames before. So the last word is said here */
uniform int uWay;                            /* 0 — into the frame, 1 — for the refracted rays, 2 — for the reflected ones, 3 — the wire mode: seen in any way */
uniform vec4 uBases[16];                     /* where the places of the things are counted from, local, m */
uniform mat4 uVP;
uniform vec3 uCam;
uniform float uBendH;                        /* only of the picture for the refracted rays: height of the eye over the flat water that breaks them (common/bend.glsl), else 0 */
out vec3 vWorld, vNormal, vOwn, vTo;
out vec4 vPaint, vSkin;
flat out vec3 vGlow;
flat out vec2 vShare;
const float SPOT_WHOLE = float(${SPOT_WHOLE}), SPOT_LEAST = float(${SPOT_LEAST});
/* How large a thing is drawn that is so many times above the threshold: it comes and goes without a jump; 0 — not at all */
float drawnAs(float times){ return times < 1.0 ? 0.0 : mix(SPOT_LEAST, 1.0, smoothstep(1.0, SPOT_WHOLE, times)); }
void main(){
  int i = int(aCopy.x);
  ivec2 at = ivec2(8 * (i & 127), i >> 7), me = ivec2(i & 127, i >> 7);
  vec4 a = texelFetch(uSeenA, me, 0), c = texelFetch(uSeenC, me, 0);
  float straight = c.y > 0.5 ? 1.0 : drawnAs(texelFetch(uSeenB, me, 0).x), down = drawnAs(a.x), up = drawnAs(a.z), small = uWay == 0 ? straight : uWay == 1 ? down : uWay == 2 ? up : max(straight, max(down, up));
  vWorld = vNormal = vOwn = vTo = vec3(0.0); vPaint = vSkin = vec4(0.0); vGlow = vec3(0.0); vShare = vec2(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (small <= 0.0) return;
  if (c.y > 0.5) small = 1.0;
  vec4 m0 = texelFetch(uThings, at, 0), m1 = texelFetch(uThings, at + ivec2(1, 0), 0), m2 = texelFetch(uThings, at + ivec2(2, 0), 0), lo = texelFetch(uThings, at + ivec2(3, 0), 0), hi = texelFetch(uThings, at + ivec2(4, 0), 0);
  vec3 base = uBases[int(lo.w)].xyz, n = aNorm.xyz, w = vec3(dot(m0, vec4(aPos, 1.0)), dot(m1, vec4(aPos, 1.0)), dot(m2, vec4(aPos, 1.0)));
  w = ownMove(w, aSway, vec3(m0.w, m1.w, m2.w), length(vec3(m0.x, m1.x, m2.x)), base);
  vec3 foot = vec3(0.5 * (lo.x + hi.x), lo.y, 0.5 * (lo.z + hi.z));   /* it shrinks to the middle of its foot */
  vWorld = foot + small * (w - foot) + base;
  vNormal = vec3(dot(m0.xyz, n), dot(m1.xyz, n), dot(m2.xyz, n)); vOwn = n;
  vPaint = aPaint; vSkin = aSkin;
  vGlow = texelFetch(uThings, at + ivec2(6, 0), 0).rgb; vShare = vec2(aCopy.y, c.x);
  vTo = uBendH == 0.0 ? vWorld - uCam : oceanBend(vWorld - uCam, uBendH);
  gl_Position = uVP * vec4(uCam + vTo, 1.0);
}
