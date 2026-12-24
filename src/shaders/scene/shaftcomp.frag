/* The shafts of the lamps under water (scene/undershaft.frag, half the frame), laid over the frame of a host with an engine: it is linear brightness, so the light is added */
uniform sampler2D uRayT;         /* light; the way, m, on which half of it is gathered */
uniform highp sampler2D uObjD;   /* depth of the objects of the host alone (scene/objects.frag) */
uniform vec4 uObjR;              /* the part of the frame where it is drawn, x0, y0, x1, y1 from −1 to 1; empty — there are none */
uniform vec2 uObjQ;
uniform vec3 uF, uR, uU;
in vec2 vUV;
out vec4 frag;
void main(){
  vec3 q = uF + uR * vUV.x + uU * vUV.y;
  if (!rayStartsUnder(normalize(q))) discard;
  vec4 s = textureLod(uRayT, vUV * 0.5 + 0.5, 0.0);
  if (all(greaterThan(vUV, uObjR.xy)) && all(lessThan(vUV, uObjR.zw))){
    float z = texelFetch(uObjD, ivec2(gl_FragCoord.xy), 0).r;
    if (z < 1.0){   /* before an object only its share */
      float k = uObjQ.y / (2.0 * z - 1.0 + uObjQ.x) * length(q) / max(s.a, 1e-3);
      s.rgb *= 1.0 - exp2(-k * k);
    }
  }
  frag = vec4(toneSafe(s.rgb), 0.0);
}
