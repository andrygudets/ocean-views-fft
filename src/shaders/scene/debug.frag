/* One working texture of the engine as a picture (js/scene/debug.js). A value that is not a number is magenta */
uniform highp sampler2D uT;
uniform highp sampler2DArray uTA;
uniform int uMode;            /* 0 — values as colours; 1 — times above the threshold of the eye; 2 — metres of a ray with objects; 3 — what is seen through the water: the objects that are in the picture for the refracted rays (scene/objpack.frag), those with a number by its colour, the others white */
uniform float uArr;           /* 1 — layer 0 of uTA instead of uT */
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
  vec4 t = uArr > 0.5 ? textureLod(uTA, vec3(uv, 0.0), lod) : textureLod(uT, uv, lod);
  if (any(isnan(t)) || any(isinf(t))){ frag = vec4(1.0, 0.0, 1.0, 1.0); return; }
  vec3 c = vec3(dot(t, uR), dot(t, uG), dot(t, uB)) + uAdd;
  if (uMode == 1){   /* nothing there — dark; not seen — red; above the threshold up to 2, up to 5 times — orange, yellow; more — green */
    float v = c.r;
    c = v <= 0.0 ? vec3(0.08) : v < 1.0 ? vec3(0.35, 0.03, 0.03) : v < 2.0 ? vec3(0.75, 0.4, 0.05) : v < 5.0 ? vec3(0.8, 0.8, 0.1) : vec3(0.1, 0.4 + 0.6 * v / (v + 30.0), 0.2);
  } else if (uMode == 3){
    bool buried = false;                 /* what goes on right under a marker is the part of the object in the sand: it is in the picture, but not seen */
    vec2 m = uPart.z < 1.0 ? texelFetch(uT, ivec2(vec2(uv.x + 3.0 * uPart.z, uv.y) * n), 0).rg : vec2(0.0);
    if (uPart.z < 1.0 && m.x < 0.5) for (int k = 1; k < 80; k++){
      ivec2 p = ivec2(uv * n) + ivec2(0, k);
      if (p.y >= int(n.y) || texelFetch(uT, p, 0).a <= 0.0) break;
      if (texelFetch(uT, p + ivec2(int(3.0 * uPart.z * n.x), 0), 0).r > 0.5){ buried = true; break; }
    }
    c = uPart.z >= 1.0 || buried || texelFetch(uT, ivec2(uv * n), 0).a <= 0.0 ? vec3(0.08)
      : m.x > 0.0 && m.y >= 1.0 ? 0.6 + 0.4 * cos(6.2832 * (floor(m.x + 0.5) * vec3(0.618034, 0.381966, 0.754878) + vec3(0.0, 0.33, 0.67))) : vec3(1.0);
  } else if (uMode == 2){
    c = c.r < c.g ? vec3(0.15, 0.9, 1.0) * (0.25 + 0.75 * 8.0 / (8.0 + c.r)) : vec3(0.08);
  }
  frag = vec4(clamp(c, 0.0, 1.0), 1.0);
}
