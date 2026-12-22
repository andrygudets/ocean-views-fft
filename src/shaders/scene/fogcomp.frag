uniform sampler2D uFog;         /* spray fog at half resolution, alpha premultiplied */
in vec2 vUV;
out vec4 frag;
/* Compositing spray fog onto the frame: bilinear sampling, blending ONE, ONE_MINUS_SRC_ALPHA. */
void main(){ frag = toneLay(texture(uFog, vUV * 0.5 + 0.5)); }
