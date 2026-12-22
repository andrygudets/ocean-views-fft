layout(location = 0) in vec3 aPos;          /* vertex of a piece of the floor (js/scene/floormesh.js), m: x, z — in the piece, y — above the smooth floor */
uniform mat4 uVP;
uniform vec2 uPiece;                         /* corner of the piece, local coordinates */
out vec3 vWorld;
void main(){
  vec2 p = uPiece + aPos.xz;
  /* The smooth floor without its smallest hummocks (a pixel of 0.3 m): they are centimetres high and stay in the shading. The vertices stand still in the world */
  vWorld = vec3(p.x, floorRelief(p + uOrg, 0.3).x - uFloorDepth - uFloorDrop + aPos.y, p.y);
  gl_Position = uVP * vec4(vWorld, 1.0);
}
