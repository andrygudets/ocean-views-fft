/* The glow of the water around the lamps (scene/undershaft.frag, a third of the width and height of the frame), laid over the frame of a host with an engine: it is linear brightness, so the light is added */
uniform sampler2D uRayT;         /* light; the way, m, on which half of it is gathered */
uniform highp sampler2D uObjD;   /* depth of the objects of the host alone (scene/objects.frag) */
uniform vec4 uObjR;              /* the part of the frame where it is drawn, x0, y0, x1, y1 from −1 to 1; empty — there are none */
uniform vec2 uObjQ;
uniform vec3 uF, uR, uU, uCam;
uniform int uLampN;              /* the lamps of the glow, as in common/lamps.glsl: place, colour · power */
uniform vec4 uLampP[8], uLampC[8];
in vec2 vUV;
out vec4 frag;
/* Share of the glow that stays before a solid thing at the point p of the view ray d. Where the lamp is behind the thing, the water before it lies in its shadow and does not glow: else the lamp would shine through it.
   Before a side that the lamp lights all of it stays, and before the lantern itself: the lamp is inside it. Of several lamps — the mean by their light at the ray */
float lampBefore(vec3 p, vec3 d){
  float sum = 0.0, all = 0.0;
  for (int j = 0; j < uLampN; j++){
    vec3 v = uLampP[j].xyz - p, q = uLampP[j].xyz - uCam;
    float w = dot(uLampC[j].rgb, vec3(1.0)) / max(length(q - d * dot(q, d)), 0.15);
    sum += w * (1.0 - smoothstep(-0.1, 0.35, dot(v, d) / max(length(v), 1e-3)) * smoothstep(0.2, 0.45, length(v))); all += w;
  }
  return sum / max(all, 1e-20);
}
void main(){
  vec3 q = uF + uR * vUV.x + uU * vUV.y;
  if (!rayStartsUnder(normalize(q))) discard;
  vec4 s = textureLod(uRayT, vUV * 0.5 + 0.5, 0.0);
  if (all(greaterThan(vUV, uObjR.xy)) && all(lessThan(vUV, uObjR.zw))){
    float z = texelFetch(uObjD, ivec2(gl_FragCoord.xy), 0).r;
    if (z < 1.0){   /* before an object only its share */
      float way = uObjQ.y / (2.0 * z - 1.0 + uObjQ.x) * length(q), k = way / max(s.a, 1e-3);
      vec3 d = normalize(q), p = uCam + d * way;
      if (uBottom < 0.5 || p.y > floorHc(p.xz, 0.3) - 0.03) s.rgb *= (1.0 - exp2(-k * k)) * lampBefore(p, d);   /* what is buried in the ground is in that depth too, but the ground hides it. 0.3 — the footprint of scene/floor.vert */
    }
  }
  frag = vec4(toneNoise(s.rgb, (hash21(gl_FragCoord.xy) - 0.5) / 255.0), 0.0);   /* noise against rings in the dark, as that of the body of the water (scene/sky.frag) */
}
