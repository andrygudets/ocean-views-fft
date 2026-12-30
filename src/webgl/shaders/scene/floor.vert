layout(location = 0) in vec3 aPos;          /* vertex of a piece of the floor (common/scene/floormesh.js), m: x, z — in the piece, y — above the smooth floor */
uniform mat4 uVP;
uniform vec2 uPiece;                         /* corner of the piece, local coordinates */
out vec3 vWorld;
/* 1 — for the picture that the water looks into (webgl/scene/ground.js): the vertices stand where they are seen through flat water. The chunk common/bend.glsl then stands right here */
#define FLOOR_PICTURE 0
#if FLOOR_PICTURE
uniform vec3 uCam;
uniform float uBendH;                        /* height of the eye above the water */
#endif
void main(){
  vec2 p = uPiece + aPos.xz;
  /* The smooth floor without its smallest hummocks (a pixel of 0.3 m): they are centimetres high and stay in the shading. The vertices stand still in the world */
  vWorld = vec3(p.x, floorGround(p + uOrg, 0.3).x - uFloorDepth - uFloorDrop + aPos.y, p.y);
#if FLOOR_PICTURE
  gl_Position = uVP * vec4(uCam + oceanBend(vWorld - uCam, uBendH), 1.0);
#else
  gl_Position = uVP * vec4(vWorld, 1.0);
#endif
}
