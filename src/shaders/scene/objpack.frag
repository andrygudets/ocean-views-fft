/* Objects of the host under water, for the water shader, which has no free sampler: one picture of half the frame in place of uShaft.
   Where the ray starts in air — colour of the object and 1 / distance to it, 0 — no object; where it starts under water — the two numbers of uShaft and −1.
   The colours are premultiplied by the presence of an object, so the filtered edge is soft */
uniform sampler2D uObjC;         /* the objects alone: colour */
uniform highp sampler2D uObjD;   /* and depth. highp: a sampler is lowp by default, some drivers then read 16 bits, and far objects came out in front of the water */
uniform vec2 uObjQ;               /* elements 10 and 14 of the projection: depth to distance */
uniform vec3 uF, uR, uU;
in vec2 vUV;
out vec4 frag;
void main(){
  vec3 q = uF + uR * vUV.x + uU * vUV.y;
  if (rayStartsUnder(normalize(q))){ frag = vec4(textureLod(uShaft, vUV * 0.5 + 0.5, 0.0).rg, 0.0, -1.0); return; }
  ivec2 p = ivec2(gl_FragCoord.xy);
  float z = texelFetch(uObjD, p, 0).r;
  frag = z >= 1.0 ? vec4(0.0) : vec4(texelFetch(uObjC, p, 0).rgb, (2.0 * z - 1.0 + uObjQ.x) / (uObjQ.y * length(q)));
}
