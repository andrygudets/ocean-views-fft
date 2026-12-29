/* One working texture of the engine as a picture (js/scene/debug.js). A value that is not a number is magenta */
uniform highp sampler2D uT;
uniform highp sampler2DArray uTA;
uniform int uMode;            /* 0 — values as colours; 1 — what of the floor is seen from above, 0…2 (scene/nodes.frag); 2 — metres of a ray with objects; 3 — what is seen through the water: the objects that are in the picture for the refracted rays (scene/objpack.frag) are white */
uniform float uArr;           /* not 0 — a layer of uTA instead of uT: 1 — the first */
uniform vec4 uPart;           /* part of the texture: corner, size */
uniform vec4 uOnly;           /* what of the texture belongs to this frame: its corners; the rest is left from the frames before */
uniform vec2 uPx;             /* size of the rectangle, pixels */
uniform vec4 uR, uG, uB;      /* colour = these rows by the texel, plus uAdd */
uniform vec3 uAdd;
in vec2 vUV;
out vec4 frag;
void main(){
  if (any(greaterThan(abs(vUV), vec2(1.0)))) discard;
  vec2 e = (1.0 - abs(vUV)) * 0.5 * uPx;
  if (min(e.x, e.y) < 1.0){ frag = vec4(0.45, 0.55, 0.62, 1.0); return; }
  vec2 uv = uPart.xy + uPart.zw * (0.5 + 0.5 * vUV), n = uArr > 0.5 ? vec2(textureSize(uTA, 0).xy) : vec2(textureSize(uT, 0));
  if (any(lessThan(uv, uOnly.xy)) || any(greaterThan(uv, uOnly.zw))){ frag = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float lod = log2(max(max(n.x * uPart.z / uPx.x, n.y * uPart.w / uPx.y), 1.0));
  vec4 t = uArr > 0.5 ? textureLod(uTA, vec3(uv, uArr - 1.0), lod) : textureLod(uT, uv, lod);
  if (any(isnan(t)) || any(isinf(t))){ frag = vec4(1.0, 0.0, 1.0, 1.0); return; }
  vec3 c = vec3(dot(t, uR), dot(t, uG), dot(t, uB)) + uAdd;
  if (uMode == 1){   /* its pattern — green; only its even tone — yellow; nothing — red; the node is seen from the water, no floor is looked for there — dark */
    float v = c.r;
    c = v < 0.0 ? vec3(0.08) : v <= 0.0 ? vec3(0.35, 0.03, 0.03) : v <= 1.0 ? vec3(0.8, 0.8, 0.1) : vec3(0.1, 0.7, 0.2);
  } else if (uMode == 3){
    c = uPart.z >= 1.0 || texelFetch(uT, ivec2(uv * n), 0).a <= 0.0 ? vec3(0.08) : vec3(1.0);
  } else if (uMode == 2){
    c = c.r < c.g ? vec3(0.15, 0.9, 1.0) * (0.25 + 0.75 * 8.0 / (8.0 + c.r)) : vec3(0.08);
  }
  frag = vec4(clamp(c, 0.0, 1.0), 1.0);
}
