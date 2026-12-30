/* One pixel: the highest point of the floor under the camera and up to 0.9 m around it, with ridges and coral heads, m above the depth of the sea
   (uFloorDepth and uFloorDrop are passed as 0). The camera is kept above it (floorUnder, webgl/scene/floortex.js). */
uniform vec2 uCamP;
out vec4 frag;
void main(){
  float h = floorHc(uCamP, 0.0);
  for (int i = 0; i < 16; i++){
    float a = 0.785398 * float(i), r = i < 8 ? 0.45 : 0.9;
    h = max(h, floorHc(uCamP + r * vec2(cos(a), sin(a)), 0.0));
  }
  frag = vec4(h, 0.0, 0.0, 1.0);
}
