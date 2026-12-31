layout(location = 0) in vec4 aPos;           /* corner of a triangle of the floor (webgl/scene/floormesh.js): xyz — local, m, w — the height under which nothing of the triangle is noticed through the water, m */
uniform mat4 uVP;
out vec3 vWorld;
/* 1 — for the picture that the water looks into (webgl/scene/ground.js): the corners stand where they are seen through flat water. The chunk common/bend.glsl then stands right here */
#define FLOOR_PICTURE 0
#if FLOOR_PICTURE
uniform vec3 uCam;
uniform float uBendH;                        /* height of the eye above the water */
flat out float vDeep;
#endif
void main(){
  vWorld = aPos.xyz;
#if FLOOR_PICTURE
  vDeep = aPos.w;
  gl_Position = uVP * vec4(uCam + oceanBend(vWorld - uCam, uBendH), 1.0);
#else
  gl_Position = uVP * vec4(vWorld, 1.0);
#endif
}
