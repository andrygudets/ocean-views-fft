/* Objects of the host in the frame: drawn by the host into a target of their own, laid here over the frame with their depth. So the haze and the water
   between them and the camera are the same as for the floor and the water, and their materials know nothing of it */
uniform sampler2D uObjC;         /* the objects alone: colour */
uniform highp sampler2D uObjD;   /* and depth. highp: a sampler is lowp by default, some drivers then read 16 bits, and far objects came out in front of the water */
uniform vec2 uObjQ;
uniform vec3 uF, uR, uU, uCam;
in vec2 vUV;
out vec4 frag;
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy);
  float z = texelFetch(uObjD, px, 0).r;
  vec3 q = uF + uR * vUV.x + uU * vUV.y, d = normalize(q);
  if (z >= 1.0) discard;
  gl_FragDepth = z;
  float dist = uObjQ.y / (2.0 * z - 1.0 + uObjQ.x) * length(q);
  vec3 p = uCam + d * dist, col = texelFetch(uObjC, px, 0).rgb;
  if (rayStartsUnder(d)){
    underInit();
    col = underFog(underLit(col, p, max(uCamDepth - d.y * dist, 0.0), FLOOR_BLUR_K * dist), d, dist);
  } else col = airFog(col, uCam, p, d, dist);
  frag = vec4(tone(col), 1.0);
}
