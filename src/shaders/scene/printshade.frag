/* The colour of a thing from above with its own shade in it, once for a picture (js/scene/imprint.js): open tops keep their colour, sides and crevices get less light. By the heights of the picture: along 12 directions the highest rise of what
   stands around hides that part of the sky */
uniform sampler2DArray uPicC, uPicH;
uniform float uLayer;
uniform vec2 uSize;            /* side of the picture, m; the height that counts as 1, m */
out vec4 frag;
void main(){
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(uPicC, ivec3(at, int(uLayer)), 0);
  if (c.a <= 0.0){ frag = c; return; }
  vec2 uv = gl_FragCoord.xy / vec2(textureSize(uPicC, 0).xy);
  float h = texelFetch(uPicH, ivec3(at, int(uLayer)), 0).r * uSize.y, open = 0.0;
  for (int i = 0; i < 12; i++){
    float a = 0.5236 * float(i), most = 0.0;
    vec2 d = vec2(cos(a), sin(a));
    for (int j = 0; j < 5; j++){
      float l = 0.08 * exp2(float(j));   /* 8 cm … 1.3 m */
      float up = textureLod(uPicH, vec3(uv + d * l / uSize.x, uLayer), 0.0).r * uSize.y - h;
      most = max(most, up / length(vec2(up, l)));
    }
    open += 1.0 - most;
  }
  frag = vec4(c.rgb * open / 12.0, c.a);
}
