/* The share of each pixel that is spread (common/soft.glsl), one byte: the frame cannot be read with its depth while the light is laid into it */
uniform highp sampler2D uDepthT;
in vec2 vUV;
out vec4 frag;
void main(){ vec3 body; float top, w = softShare(vUV, texelFetch(uDepthT, ivec2(gl_FragCoord.xy), 0).r, top, body); frag = vec4(w * (1.0 - top)); }
