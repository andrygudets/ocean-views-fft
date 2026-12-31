/* The share of each pixel that is spread (common/soft.glsl), one byte: the frame cannot be read with its depth while the light is laid into it */
uniform highp sampler2D uDepthT;
in vec2 vUV;
out vec4 frag;
void main(){
  float top, way = softWay(vUV, texelFetch(uDepthT, ivec2(gl_FragCoord.xy), 0).r, top);
  frag = vec4(way > 0.0 && top < 1.0 ? softShare(softB(vUV, way, softMurk(vUV)), way) * (1.0 - top) : 0.0);   /* the surface of the sea is asked for no silt */
}
