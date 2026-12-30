/* A thing of the floor from above, without light, for its print on the ground (js/scene/imprint.js) */
in float vHigh;
flat in vec3 vC;
layout(location = 0) out vec4 oC;   /* colour, twice, for the things are dark, still without its shade (printshade.frag); the share of the ground that it covers */
layout(location = 1) out vec4 oH;   /* its height */
void main(){
  if (vHigh <= 0.0) discard;   /* in the sand */
  oC = vec4(min(2.0 * vC, 1.0), 1.0);
  oH = vec4(vHigh);
}
