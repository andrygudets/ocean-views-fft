/* A plain material: the colour of the vertices; aSkin.x — how much of the own light of the thing this part gives. A material has ownMove for the vertices and ownLook for the pixels; THING_VERTEX tells which of them is asked for (webgl/scene/things.js) */
#if THING_VERTEX
vec3 ownMove(vec3 w, vec4 sway, vec3 place, float size, vec3 base){ return w; }
#else
Own ownLook(vec3 to){ return Own(vPaint.rgb, vPaint.a, normalize(vNormal), vGlow * vSkin.x); }
#endif
