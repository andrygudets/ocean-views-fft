/* Cloud texture: fbm on the cloud plane in a ±3.6 window around the wind shift uCloudT (the shift is time × cloud
   speed, computed by JS). skySun (common/lighting.glsl) samples it instead of three octaves of value noise in each
   call: when overcast that is four sky reflection samples, sky and foam light in every pixel. R8 over [0; 0.875]
   (the fbm range): sky error no more than 1 level (checked in numpy). Updated once per frame, only when cloudy. */
uniform vec2 uCloudT;
uniform float uCloudN;
out vec4 frag;
void main(){
  vec2 uv = (gl_FragCoord.xy / uCloudN) * 7.2 - 3.6 + uCloudT;
  frag = vec4(fbm(uv) / 0.875, 0.0, 0.0, 1.0);
}
