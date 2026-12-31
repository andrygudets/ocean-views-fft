/* What a pixel of a thing knows of it (scene/objects.vert) and what its material answers (ownLook) */
in vec3 vWorld, vNormal, vOwn, vTo;          /* place, local, m; normal; the same in the axes of the thing; from the eye to where it is seen, m */
in vec4 vPaint, vSkin;
flat in vec3 vGlow;
flat in vec2 vShare;                         /* share of the points; level of the water at the thing, m */
struct Own { vec3 colour; float rough; vec3 normal, glow; };
