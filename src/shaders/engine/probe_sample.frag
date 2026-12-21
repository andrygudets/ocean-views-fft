uniform sampler2D uTex;
uniform vec2 uUV;
uniform float uLod;
uniform int uGrad;          /* 1 — sampling with explicit derivatives (for the anisotropy check) */
uniform vec2 uDx, uDy;
out vec4 frag;
void main(){
  if (uGrad == 1) frag = textureGrad(uTex, uUV, uDx, uDy);
  else frag = textureLod(uTex, uUV, uLod);
}
