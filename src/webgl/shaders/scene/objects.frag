/* The light of the things in the sea and what the air and the water do to them. One light for all, the same as for the sea: the sun or the moon, the sky above, the water below, the lamps; a matte body with a dull shine (GGX, 4 % straight on).
   What a material has of its own stands in the chunk before this one (ownLook): scene/objplain.glsl, or a file of the module (src/objects/<name>/). The twin of webgpu/shaders/scene/objects.wgsl: change them together */
/* 0 — into the frame; 1 — into the pictures that the water looks into, refracted and reflected; 2 — the lines of the wire mode */
#define OBJECT_KIND 0
/* 1 — with the light of the lamps; the chunks common/bend.glsl and common/lamps.glsl then stand right here (webgl/scene/things.js) */
#define OBJECT_LAMPS 0
uniform vec3 uCam, uLitSky, uLitWater;       /* uCam — of the picture that is drawn; irradiance from above and from below (lightOf, common/scene/frame.js) */
uniform highp vec3 uSunB;
uniform vec4 uSide;                          /* only of the pictures: 1 — of what is under the water, 0 — over it; xyz — the eye itself, local */
out vec4 frag;
/* One level gives way to another by the points of the picture: share > 0 — the points below it are drawn, < 0 — those that −share has left */
void shareSeen(){
  float point = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), s = vShare.x;
  if (s < 0.0 ? point < -s : point >= s) discard;
}
#if OBJECT_KIND == 2
void main(){
  shareSeen();
  vec3 c = vPaint.rgb + vGlow * vSkin.x;
  c /= max(c.r, max(c.g, max(c.b, 0.02)));   /* its own tint, all as light as each other */
  frag = vec4(toneOf(0.9 * mix(vec3(0.85), pow(c, vec3(0.45)), 0.75)), 1.0);
}
#else
float shine(float rough, vec3 n, vec3 l, vec3 v){
  float nl = max(dot(n, l), 0.0), nv = max(dot(n, v), 1e-3);
  vec3 h = normalize(l + v);
  float nh = max(dot(n, h), 0.0), a = max(rough * rough, 2e-3), a2 = a * a, k = nh * nh * (a2 - 1.0) + 1.0, f = 1.0 - max(dot(v, h), 0.0);
  return (0.04 + 0.96 * f * f * f * f * f) * a2 / (3.1416 * k * k) * 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2) + 1e-6);
}
vec3 dayOn(Own o, vec3 v){
  vec3 E = uSunB * max(dot(o.normal, uSun), 0.0);
  return o.colour * 0.31831 * (E + mix(uLitWater, uLitSky, 0.5 + 0.5 * o.normal.y)) + E * shine(o.rough, o.normal, uSun, v);
}
#if OBJECT_LAMPS
vec3 lampsOnThing(Own o, vec3 p, vec3 v, float z){
  vec3 c = vec3(0.0), l;
  for (int i = 0; i < uLampN; i++){
    float near = distance(uLampP[i].xyz, p);
    vec3 E = lampTo(i, p, z, l) * min(near * near / 0.01, 1.0) * max(dot(o.normal, l), 0.0);
    c += E * (o.colour * 0.31831 + shine(o.rough, o.normal, l, v));
  }
  return c;
}
#endif
void main(){
  float dist = max(length(vTo), 1e-3);
  vec3 d = vTo / dist;
#if OBJECT_KIND == 0
  bool wet = rayStartsUnder(d);
  if (wet) underInit(dist);
  Own o = ownLook(-vTo);
  shareSeen();
  float deep = max(uCamDepth - d.y * dist, 0.0);
  vec3 col = dayOn(o, -d);
  if (wet) col = underLit(col, vWorld, deep, FLOOR_BLUR_K * dist, 1.0);
  col += o.glow;
#if OBJECT_LAMPS
  col += lampsOnThing(o, vWorld, -d, wet ? max(deep, 1e-3) : min(-vWorld.y, -1e-3));
#endif
  col = wet ? underFog(col, d, dist) : airFog(col, uCam, vWorld, d, dist);
  frag = vec4(frameStep(tone(col), gl_FragCoord.xy), 1.0);
#else
  /* The colour in the light of the air: the water takes from it, by one law for all that lies in it, what is lost down there (scene/water.frag). The light of the lamps and the own light do not come from above: they are given as many times more */
  bool below = uSide.w > 0.5;
  float z = vShare.y - vWorld.y;
  Own o = ownLook(-vTo);
  shareSeen();
  if (below ? z < -0.25 : z > 0.25) discard;   /* only what stands on that side of the water */
  vec3 more = o.glow;
#if OBJECT_LAMPS
  more += lampsOnThing(o, vWorld, normalize(uSide.xyz - vWorld), below ? max(z, 1e-3) : min(z, -1e-3));
#endif
  frag = vec4(dayOn(o, -d) + (below ? more * exp(min(uKdT * max(z, 0.0), vec3(12.0))) : more), 1.0);
#endif
}
#endif
