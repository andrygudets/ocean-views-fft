/* What the eye notices, one rule for what of the floor is seen (scene/nodes.frag) and for the things (scene/objsee.frag, which takes the rest of the rule from common/spots.glsl; how large a thing is drawn: scene/objects.vert). The twin of webgpu/shaders/common/noticed.wgsl. In short: a difference of 1 % of the luminance that changes the screen by 2/255, or another tint — 8 % of
   one colour and 2/255 of it on the screen. leastOver, stepOver and tintOver of common/scene/sight.js are copies: change them together. Needs common/tone.glsl */
const float SEE_MIN = ${SIGHT_LEAST}, SEE_TINT = ${SIGHT_TINT}, SEE_STEP = ${SIGHT_STEP};   /* shares of the luminance and of a colour; the colour of the screen (common/noticed.js) */
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
float stepOver(float L){ float d = SEE_MIN * max(L, 1e-7); return d * SEE_STEP / max(toneCurve(vec3(L + d)).r - toneCurve(vec3(L)).r, 1e-9); }   /* what changes the screen by 2/255 over the brightness L */
float leastOver(float L){ return max(SEE_MIN * L, stepOver(L)); }    /* the least that is noticed over the luminance L */
float tintOver(float L){ return max(SEE_TINT * L, stepOver(L)); }    /* the least change of one colour, L of it, that is noticed as another tint */
/* The path of the sun or the moon hides what is under the water where it is dense. While a pixel, px metres of the water, is small against the ripples, 1.5–40 cm, they break the path into single sparkles, and one sees between them; as
   the pixel grows to the longest ones, the sparkles merge into an even light: 0 — sparkles, 1 — even light */
float pathDense(float px){ return smoothstep(0.05, 0.4, px); }
/* Metres of a ray with the vertical part y to which something is seen, by its limit l; q — logarithm of what the surface leaves of the contrast; k — loss of the image here to that of the mean water */
float seenTo(vec3 l, float q, float k, float y){ return max((l.x + q) / (l.y * k + l.z * abs(y)), 0.0); }
/* What of it is left at way metres: all up to 0.8 of the limit far, nothing from the limit on */
float seenAt(float way, float far){ return smoothstep(0.0, 1.0, (far - way) / max(0.2 * far, 1e-3)); }
float schlick(float c){ float f = 1.0 - clamp(c, 0.0, 1.0); return 0.02 + 0.98 * f * f * f * f * f; }
