/* A point for every thing that is asked about: its place in the target is that of its number (scene/objsee.frag) */
layout(location = 5) in vec4 aCopy;          /* number of the thing; 1 — it was not asked about in the last frames; 1 — its smallest details are looked for */
uniform vec2 uSeenN;                         /* size of the target */
flat out ivec3 vAsk;
void main(){
  vAsk = ivec3(aCopy.xyz);
  gl_Position = vec4((vec2(vAsk.x & 127, vAsk.x >> 7) + 0.5) / uSeenN * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = 1.0;
}
