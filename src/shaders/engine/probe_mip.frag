uniform sampler2D uTex;
uniform vec2 uCenter, uSpan;
uniform int uMode;          /* 0 — неявный LOD через texture(), 1 — явный textureLod */
uniform float uLod;
out vec4 frag;
void main(){
  vec2 uv = uCenter + (gl_FragCoord.xy / 8.0 - 0.5) * uSpan;
  if (uMode == 0) frag = texture(uTex, uv);
  else frag = textureLod(uTex, uv, uLod);
}
