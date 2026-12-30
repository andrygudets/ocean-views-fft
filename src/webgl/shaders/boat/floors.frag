const int HEIGHTS_N = 64;       /* same as in webgl/ocean/heights.js */
uniform vec2 uPts[HEIGHTS_N];   /* points in the xz plane, local coordinates */
out vec4 frag;
/* One pixel per point: height of the drawn floor there, m, at the detail of its mesh (scene/floor.vert) */
void main(){ frag = vec4(floorHc(uPts[int(gl_FragCoord.x)], 0.3), 0.0, 0.0, 1.0); }
